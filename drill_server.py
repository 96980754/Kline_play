"""
K-LINE BLIND DRILL - 随机时空切片机后端服务 (Random Spacetime Slicer)
====================================================================
依赖安装:
    pip install fastapi uvicorn akshare yfinance ccxt pandas numpy

运行方式:
    1. 初始化拉取样本历史数据并入库 (服务启动不联网；手动执行):
       python drill_server.py --sync
    2. 启动 API 服务 (默认端口 8000):
       uvicorn drill_server:app --host 127.0.0.1 --port 8000
"""

import os
import sys
import json
import random
import sqlite3
import logging
import argparse
import re
import multiprocessing
from pathlib import Path
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

import slice_indexer
import universe
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from visitor_api import router as visitor_router, init_db as init_visitor_db

# 可选数据采集依赖 (按需导入，防止缺少单个库导致服务无法启动)
try:
    import akshare as ak
except ImportError:
    ak = None

try:
    import yfinance as yf
except ImportError:
    yf = None

try:
    import ccxt
except ImportError:
    ccxt = None

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("SpacetimeSlicer")

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = os.environ.get("DRILL_DB_PATH", str(BASE_DIR / "kline_spacetime.db"))
FETCH_TIMEOUT = int(os.environ.get("DRILL_FETCH_TIMEOUT", "25"))

# ---------------------------------------------------------------------------
# 1. 市场标的核心池配置 (可扩展至全量沪深300 / 纳指100 / 币安前50合约)
# ---------------------------------------------------------------------------
UNIVERSE_POOLS = {
    "CN": [
        {"symbol": "300750", "name": "宁德时代 (300750)"},
        {"symbol": "600519", "name": "贵州茅台 (600519)"},
        {"symbol": "002594", "name": "比亚迪 (002594)"},
        {"symbol": "300308", "name": "中际旭创 (300308)"},
        {"symbol": "601127", "name": "赛力斯 (601127)"},
        {"symbol": "300059", "name": "东方财富 (300059)"},
        {"symbol": "600036", "name": "招商银行 (600036)"},
        {"symbol": "002475", "name": "立讯精密 (002475)"},
    ],
    "US": [
        {"symbol": "NVDA", "name": "NVIDIA (NVDA)"},
        {"symbol": "AAPL", "name": "Apple (AAPL)"},
        {"symbol": "MSFT", "name": "Microsoft (MSFT)"},
        {"symbol": "TSLA", "name": "Tesla (TSLA)"},
        {"symbol": "META", "name": "Meta Platforms (META)"},
        {"symbol": "AMZN", "name": "Amazon (AMZN)"},
        {"symbol": "AMD", "name": "AMD (AMD)"},
        {"symbol": "GOOGL", "name": "Alphabet (GOOGL)"},
    ],
    "CRYPTO": [
        {"symbol": "BTC/USDT", "name": "BTCUSDT 现货"},
        {"symbol": "ETH/USDT", "name": "ETHUSDT 现货"},
        {"symbol": "SOL/USDT", "name": "SOLUSDT 现货"},
        {"symbol": "BNB/USDT", "name": "BNBUSDT 现货"},
        {"symbol": "DOGE/USDT", "name": "DOGEUSDT 现货"},
        {"symbol": "AVAX/USDT", "name": "AVAXUSDT 现货"},
        {"symbol": "LINK/USDT", "name": "LINKUSDT 现货"},
        {"symbol": "SUI/USDT", "name": "SUIUSDT 现货"},
    ],
}

# 各周期对应的有效波动率阈值 (后 40 根 K 线最高/最低振幅门槛，过滤横盘垃圾时间)
MIN_AMPLITUDE_THRESHOLD = {
    "15m": 0.025,  # 15分钟线40根(10小时)至少 2.5% 振幅
    "1H":  0.045,  # 1小时线40根(约2~6天)至少 4.5% 振幅
    "4H":  0.075,  # 4小时线40根(约1~2周)至少 7.5% 振幅
    "1D":  0.100,  # 日线40根(约2个月)至少 10.0% 振幅
}


# ---------------------------------------------------------------------------
# 2. SQLite 历史行情存储引擎 (支持高并发毫秒级随机时空切片读取)
# ---------------------------------------------------------------------------
def get_db_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA cache_size=-32000")
    conn.execute("PRAGMA temp_store=MEMORY")
    return conn


def init_db():
    conn = get_db_conn()
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS kline_bars (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            market TEXT NOT NULL,
            symbol TEXT NOT NULL,
            name TEXT NOT NULL,
            timeframe TEXT NOT NULL,
            ts TEXT NOT NULL,
            open REAL NOT NULL,
            high REAL NOT NULL,
            low REAL NOT NULL,
            close REAL NOT NULL,
            volume REAL NOT NULL,
            UNIQUE(market, symbol, timeframe, ts)
        )
    """)
    cur.execute("""
        CREATE INDEX IF NOT EXISTS idx_market_tf_sym
        ON kline_bars (market, timeframe, symbol, ts)
    """)
    conn.commit()
    conn.close()


def upsert_bars(market: str, symbol: str, name: str, timeframe: str, df: pd.DataFrame):
    """将标准化的 OHLCV DataFrame 批量写入 SQLite"""
    if df is None or df.empty:
        return 0
    df = df.copy()
    fields = ['open','high','low','close','volume']
    df[fields] = df[fields].apply(pd.to_numeric, errors='coerce')
    valid = np.isfinite(df[fields]).all(axis=1) & (df[['open','high','low','close']] > 0).all(axis=1) & (df['volume'] >= 0)
    valid &= (df['high'] >= df[['open','close']].max(axis=1)) & (df['low'] <= df[['open','close']].min(axis=1)) & (df['high'] >= df['low'])
    df = df[valid].dropna(subset=['ts']).drop_duplicates('ts').sort_values('ts')
    if df.empty: return 0
    conn = get_db_conn()
    cur = conn.cursor()
    rows = [
        (
            market,
            symbol,
            name,
            timeframe,
            str(row["ts"]),
            float(row["open"]),
            float(row["high"]),
            float(row["low"]),
            float(row["close"]),
            float(row["volume"]),
        )
        for _, row in df.iterrows()
    ]
    cur.executemany("""
        INSERT INTO kline_bars
        (market, symbol, name, timeframe, ts, open, high, low, close, volume)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(market,symbol,timeframe,ts) DO UPDATE SET
        name=excluded.name,open=excluded.open,high=excluded.high,low=excluded.low,close=excluded.close,volume=excluded.volume
    """, rows)
    inserted = cur.rowcount
    conn.commit()
    conn.close()
    return inserted


# ---------------------------------------------------------------------------
# 3. 三大市场历史数据采集器 (AKShare / yfinance / CCXT)
# ---------------------------------------------------------------------------
def fetch_cn_history(symbol: str, name: str, timeframe: str = "1D", years: int = 5):
    """使用 AKShare 拉取 A 股前复权历史数据"""
    if ak is None:
        logger.warning("未安装 akshare，跳过 A股 %s 同步", symbol)
        return
    try:
        end_dt = datetime.now().strftime("%Y%m%d")
        start_dt = (datetime.now() - timedelta(days=365 * years)).strftime("%Y%m%d")

        if timeframe == "1D":
            raw = ak.stock_zh_a_hist(
                symbol=symbol, period="daily", start_date=start_dt, end_date=end_dt, adjust="qfq"
            )
            df = pd.DataFrame({
                "ts": pd.to_datetime(raw["日期"]).dt.strftime("%Y-%m-%d"),
                "open": raw["开盘"],
                "high": raw["最高"],
                "low": raw["最低"],
                "close": raw["收盘"],
                "volume": raw["成交量"],
            })
        else:
            # AKShare 分钟线映射: 15m -> '15', 1H -> '60'
            period_map = {"15m": "15", "1H": "60"}
            if timeframe not in period_map:
                return
            raw = ak.stock_zh_a_hist_min_em(symbol=symbol, period=period_map[timeframe], adjust="qfq")
            df = pd.DataFrame({
                "ts": pd.to_datetime(raw["时间"]).dt.strftime("%Y-%m-%d %H:%M"),
                "open": raw["开盘"],
                "high": raw["最高"],
                "low": raw["最低"],
                "close": raw["收盘"],
                "volume": raw["成交量"],
            })

        count = upsert_bars("CN", symbol, name, timeframe, df.dropna())
        logger.info("[CN] %s (%s) %s 入库 %d 条", name, symbol, timeframe, count)
    except Exception as exc:
        logger.error("[CN] 拉取 %s 失败: %s", symbol, exc)


def fetch_us_history(symbol: str, name: str, timeframe: str = "1D", years: int = 5):
    """使用 yfinance 拉取美股历史数据 (自动复权)"""
    if yf is None:
        logger.warning("未安装 yfinance，跳过美股 %s 同步", symbol)
        return
    try:
        tf_map = {
            "1D": ("5y", "1d"),
            "1H": ("730d", "1h"),
            "15m": ("60d", "15m"),
        }
        if timeframe not in tf_map:
            return
        period, interval = tf_map[timeframe]
        ticker = yf.Ticker(symbol)
        raw = ticker.history(period=period, interval=interval, auto_adjust=True, timeout=FETCH_TIMEOUT)
        if raw.empty:
            return
        raw = raw.reset_index()
        ts_col = "Datetime" if "Datetime" in raw.columns else "Date"
        df = pd.DataFrame({
            "ts": pd.to_datetime(raw[ts_col]).dt.strftime("%Y-%m-%d %H:%M" if timeframe != "1D" else "%Y-%m-%d"),
            "open": raw["Open"],
            "high": raw["High"],
            "low": raw["Low"],
            "close": raw["Close"],
            "volume": raw["Volume"],
        })
        count = upsert_bars("US", symbol, name, timeframe, df.dropna())
        logger.info("[US] %s %s 入库 %d 条", symbol, timeframe, count)
    except Exception as exc:
        logger.error("[US] 拉取 %s 失败: %s", symbol, exc)


def fetch_crypto_history(symbol: str, name: str, timeframe: str = "4H", limit_bars: int = 3000):
    """使用 CCXT 分页拉取 Binance 现货历史 K 线"""
    if ccxt is None:
        logger.warning("未安装 ccxt，跳过加密货币 %s 同步", symbol)
        return
    try:
        exchange = ccxt.binance({"options": {"defaultType": "spot"}, "timeout": FETCH_TIMEOUT * 1000, "enableRateLimit": True})
        tf_map = {"15m": "15m", "1H": "1h", "4H": "4h", "1D": "1d"}
        ccxt_tf = tf_map.get(timeframe)
        if not ccxt_tf:
            return

        tf_ms = exchange.parse_timeframe(ccxt_tf) * 1000
        since = exchange.milliseconds() - limit_bars * tf_ms
        all_ohlcv = []

        while len(all_ohlcv) < limit_bars:
            batch = exchange.fetch_ohlcv(symbol, timeframe=ccxt_tf, since=since, limit=1000)
            if not batch:
                break
            next_since = batch[-1][0] + tf_ms
            if next_since <= since: break
            all_ohlcv.extend(batch)
            since = next_since
            if len(batch) < 1000:
                break

        if not all_ohlcv:
            return

        df = pd.DataFrame(all_ohlcv, columns=["ts_ms", "open", "high", "low", "close", "volume"])
        df["ts"] = pd.to_datetime(df["ts_ms"], unit="ms").dt.strftime("%Y-%m-%d %H:%M")
        count = upsert_bars("CRYPTO", symbol, name, timeframe, df[["ts", "open", "high", "low", "close", "volume"]].dropna())
        logger.info("[CRYPTO] %s %s 入库 %d 条", symbol, timeframe, count)
    except Exception as exc:
        logger.error("[CRYPTO] 拉取 %s 失败: %s", symbol, exc)


def fetch_with_deadline(fetcher, *args, **kwargs):
    """Bound even AKShare calls without timeout support using an isolated worker."""
    process = multiprocessing.Process(target=fetcher, args=args, kwargs=kwargs)
    process.start()
    process.join(FETCH_TIMEOUT + 5)
    if process.is_alive():
        process.terminate()
        process.join(5)
        if process.is_alive(): process.kill(); process.join()
        logger.error("行情拉取超时，已终止: %s %s", fetcher.__name__, args)
        return False
    return process.exitcode == 0


def sync_all_markets():
    """批量同步三大市场核心池数据"""
    init_db()
    for item in UNIVERSE_POOLS["CN"]:
        fetch_with_deadline(fetch_cn_history, item["symbol"], item["name"], "1D", years=5)
        fetch_with_deadline(fetch_cn_history, item["symbol"], item["name"], "1H", years=1)
    for item in UNIVERSE_POOLS["US"]:
        fetch_with_deadline(fetch_us_history, item["symbol"], item["name"], "1D", years=5)
        fetch_with_deadline(fetch_us_history, item["symbol"], item["name"], "1H", years=2)
    for item in UNIVERSE_POOLS["CRYPTO"]:
        fetch_with_deadline(fetch_crypto_history, item["symbol"], item["name"], "4H", limit_bars=3000)
        fetch_with_deadline(fetch_crypto_history, item["symbol"], item["name"], "1H", limit_bars=3000)
        fetch_with_deadline(fetch_crypto_history, item["symbol"], item["name"], "15m", limit_bars=3000)


# ---------------------------------------------------------------------------
# 4. 核心算法：随机时空切片机 (Random Spacetime Slicer)
# ---------------------------------------------------------------------------
def compute_indicators(df: pd.DataFrame) -> List[Dict[str, Any]]:
    """计算 MA5/10/20/60 与成交量均线，并序列化为前端所需结构"""
    df = df.copy()
    df["ma5"] = df["close"].rolling(5).mean()
    df["ma10"] = df["close"].rolling(10).mean()
    df["ma20"] = df["close"].rolling(20).mean()
    df["ma60"] = df["close"].rolling(60).mean()
    df["volMa5"] = df["volume"].rolling(5).mean()
    df["volMa10"] = df["volume"].rolling(10).mean()

    candles = []
    for _, row in df.iterrows():
        candles.append({
            "open": float(row["open"]),
            "high": float(row["high"]),
            "low": float(row["low"]),
            "close": float(row["close"]),
            "volume": float(row["volume"]),
            "ma5": None if pd.isna(row["ma5"]) else float(row["ma5"]),
            "ma10": None if pd.isna(row["ma10"]) else float(row["ma10"]),
            "ma20": None if pd.isna(row["ma20"]) else float(row["ma20"]),
            "ma60": None if pd.isna(row["ma60"]) else float(row["ma60"]),
            "volMa5": None if pd.isna(row["volMa5"]) else float(row["volMa5"]),
            "volMa10": None if pd.isna(row["volMa10"]) else float(row["volMa10"]),
        })
    return candles


def generate_technical_summary(future_df: pd.DataFrame, amp_pct: float) -> str:
    """交卷后生成该段真实历史的简明行情复盘"""
    start_close = float(future_df.iloc[0]["open"])
    end_close = float(future_df.iloc[-1]["close"])
    net_ret = ((end_close - start_close) / start_close) * 100
    max_up = ((float(future_df["high"].max()) - start_close) / start_close) * 100
    max_dn = ((float(future_df["low"].min()) - start_close) / start_close) * 100
    trend_desc = "偏多走强" if net_ret > 3 else ("偏空走弱" if net_ret < -3 else "区间震荡")
    return (
        f"本段 {len(future_df)} 根 K 线整体{trend_desc}，总振幅 {amp_pct:.2f}%，"
        f"最高冲至 {max_up:+.2f}%，最低探至 {max_dn:+.2f}%，最终收 {net_ret:+.2f}%。"
    )


def date_filter_bounds(start: Optional[str] = None, end: Optional[str] = None):
    """Inclusive calendar dates; SQL upper bound is exclusive next day."""
    parsed = []
    for label, value in (('start', start), ('end', end)):
        if value is None:
            parsed.append(None)
            continue
        if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
            raise HTTPException(status_code=422, detail=f"{label} 必须为 yyyy-mm-dd 日期")
        try:
            parsed.append(datetime.strptime(value, '%Y-%m-%d'))
        except ValueError:
            raise HTTPException(status_code=422, detail=f"{label} 不是有效日期")
    first, last = parsed
    if first and last and first > last:
        raise HTTPException(status_code=422, detail="开始日期不能晚于结束日期")
    try:
        upper = (last + timedelta(days=1)).date().isoformat() if last else None
    except OverflowError:
        raise HTTPException(status_code=422, detail="结束日期超出支持范围")
    return start, upper


def date_where(start=None, end=None):
    lower, upper = date_filter_bounds(start, end)
    sql, args = '', []
    if lower:
        sql += ' AND ts >= ?'
        args.append(lower)
    if upper:
        sql += ' AND ts < ?'
        args.append(upper)
    return sql, args


def validate_window(warmup_bars, context_bars, future_bars):
    limits = ((warmup_bars, 60, 200), (context_bars, 20, 300), (future_bars, 10, 200))
    if any(type(v) is not int or not lo <= v <= hi for v, lo, hi in limits):
        raise HTTPException(status_code=422, detail="窗口参数无效：预热60–200，背景20–300，考核10–200")


REGIME_RECENT = {}          # timeframe -> 最近抽到的年月（防时间扎堆）
REGIME_RECENT_MAX = 10
SECTOR_RECENT = {}          # market -> 最近抽到的板块（防板块连撞）
SECTOR_RECENT_MAX = 5


def _recent_sectors(market):
    dq = SECTOR_RECENT.get(market)
    return list(dq) if dq else []


def _remember_sector(market, sector):
    if not market or not sector:
        return
    import collections
    dq = SECTOR_RECENT.setdefault(market, collections.deque(maxlen=SECTOR_RECENT_MAX))
    if sector not in dq:
        dq.append(sector)


def _pick_regime() -> str:
    return random.choices(list(slice_indexer.REGIME_WEIGHTS),
                          weights=list(slice_indexer.REGIME_WEIGHTS.values()))[0]


def _recent_months(tf):
    dq = REGIME_RECENT.get(tf or 'ALL')
    return list(dq) if dq else []


def _remember_month(tf, ym):
    import collections
    dq = REGIME_RECENT.setdefault(tf or 'ALL', collections.deque(maxlen=REGIME_RECENT_MAX))
    if ym not in dq:
        dq.append(ym)


def _name_of(cur, market, tf, symbol):
    row = cur.execute("SELECT name FROM kline_bars WHERE market=? AND timeframe=? AND symbol=? LIMIT 1",
                      (market, tf, symbol)).fetchone()
    return row[0] if row else symbol


def _build_df(cur, market, tf, symbol, offset, total_needed, dates_sql='', dates_args=()):
    rows = cur.execute("""
        SELECT ts, open, high, low, close, volume FROM kline_bars
        WHERE market=? AND timeframe=? AND symbol=?
        """ + dates_sql + """
        ORDER BY ts ASC LIMIT ? OFFSET ?
    """, (market, tf, symbol, *dates_args, total_needed, offset)).fetchall()
    if len(rows) < total_needed:
        return None
    return pd.DataFrame([dict(r) for r in rows])


def slice_random_spacetime(
    market: str = "ALL",
    timeframe: str = "ALL",
    warmup_bars: int = 60,
    context_bars: int = 60,
    future_bars: int = 40,
    max_retries: int = 40,
    start: Optional[str] = None,
    end: Optional[str] = None,
) -> Dict[str, Any]:
    """出题：优先用四象限索引分层抽样；无索引或带日期筛选时退回随机抽样。"""
    if market not in ('ALL', 'CN', 'US', 'CRYPTO') or timeframe not in ('ALL', '15m', '1H', '4H', '1D'):
        raise HTTPException(status_code=422, detail="无效市场或周期")
    validate_window(warmup_bars, context_bars, future_bars)
    if type(max_retries) is not int or not 1 <= max_retries <= 100:
        raise HTTPException(status_code=422, detail="抽样重试参数无效")

    total_needed = warmup_bars + context_bars + future_bars
    min_t0 = warmup_bars + context_bars
    dates_sql, dates_args = date_where(start, end)
    conn = get_db_conn()
    cur = conn.cursor()

    use_index = (not dates_sql) and slice_indexer.has_index(conn)
    best = None
    attempts_used = 0

    if use_index:
        prefer = _pick_regime()
        for attempt in range(1, max_retries + 1):
            attempts_used = attempt
            # 加密货币：BTC/ETH 核心池与山寨池各 50%
            sec_filter = None
            avoid_sec = None
            if market == 'CRYPTO':
                sec_filter = 'core' if random.random() < 0.5 else 'alt'
            elif market in ('CN', 'US'):
                recent = _recent_sectors(market)
                avoid_sec = recent[-3:] if len(recent) >= 3 else None
            cand = slice_indexer.pick_candidate(
                conn,
                market if market != 'ALL' else None,
                timeframe if timeframe != 'ALL' else None,
                '', [], _recent_months(timeframe), prefer,
                sector=sec_filter, avoid_sectors=avoid_sec)
            if not cand:
                break
            df = _build_df(cur, cand['market'], cand['timeframe'], cand['symbol'],
                           cand['start_idx'], total_needed)
            if df is None:
                continue
            fut = df.iloc[min_t0:]
            f_high = float(fut['high'].max())
            f_low = float(fut['low'].min())
            amplitude = (f_high - f_low) / max(f_low, 1e-8)
            entry = float(fut['open'].iloc[0])
            net = (float(fut['close'].iloc[-1]) - entry) / max(entry, 1e-8)
            live = slice_indexer.classify_live(net, amplitude,
                                               slice_indexer.med_amp(conn, cand['market'], cand['timeframe']))
            name = _name_of(cur, cand['market'], cand['timeframe'], cand['symbol'])
            if future_bars == 40 or live == cand['regime']:
                best = (cand['market'], cand['timeframe'], cand['symbol'], name, df,
                        amplitude, attempt, cand['regime'])
                _remember_month(cand['timeframe'], cand['year_month'])
                _remember_sector(cand['market'], cand.get('sector'))
                break
            if best is None:
                best = (cand['market'], cand['timeframe'], cand['symbol'], name, df,
                        amplitude, attempt, live)
                _remember_sector(cand['market'], cand.get('sector'))
    else:
        query = "SELECT market, timeframe, symbol, name, COUNT(*) cnt FROM kline_bars WHERE 1=1"
        params: List[Any] = []
        if market != "ALL":
            query += " AND market = ?"; params.append(market)
        if timeframe != "ALL":
            query += " AND timeframe = ?"; params.append(timeframe)
        query += dates_sql
        params.extend(dates_args)
        query += " GROUP BY market, timeframe, symbol HAVING cnt >= ?"
        params.append(total_needed)
        pools = cur.execute(query, params).fetchall()
        if not pools:
            conn.close()
            raise HTTPException(status_code=404,
                detail=f"所选范围行情不足：每题需{total_needed}根（预热{warmup_bars}+背景{context_bars}+考核{future_bars}）。请减少窗口或扩大日期范围。")
        best_amp = -1.0
        for attempt in range(1, max_retries + 1):
            attempts_used = attempt
            picked = random.choice(pools)
            m, tf, sym, name = picked["market"], picked["timeframe"], picked["symbol"], picked["name"]
            t0 = random.randint(min_t0, picked["cnt"] - future_bars)
            df = _build_df(cur, m, tf, sym, t0 - min_t0, total_needed, dates_sql, dates_args)
            if df is None:
                continue
            fut = df.iloc[min_t0:]
            f_high = float(fut["high"].max())
            f_low = float(fut["low"].min())
            amplitude = (f_high - f_low) / max(f_low, 1e-8)
            entry = float(fut["open"].iloc[0])
            net = (float(fut["close"].iloc[-1]) - entry) / max(entry, 1e-8)
            rg = slice_indexer.classify_live(net, amplitude, slice_indexer.med_amp(conn, m, tf))
            if amplitude > best_amp:
                best_amp = amplitude
                best = (m, tf, sym, name, df, amplitude, attempt, rg)
            if amplitude >= MIN_AMPLITUDE_THRESHOLD.get(tf, 0.06):
                break

    conn.close()
    if best is None:
        raise HTTPException(status_code=404, detail="暂无可用切片，请检查题库数据或扩大筛选范围")

    p_market, p_tf, p_sym, p_name, df, amplitude, attempts_used, regime = best
    candles = compute_indicators(df)

    scale_factor = random.uniform(0.65, 1.45)
    for c in candles:
        for k in ("open", "high", "low", "close", "ma5", "ma10", "ma20", "ma60"):
            if c[k] is not None:
                c[k] = round(c[k] * scale_factor, 6)

    start_ts = df.iloc[warmup_bars]["ts"]
    end_ts = df.iloc[-1]["ts"]
    blind_code = f"{random.randint(1000, 9999)}"

    return {
        "id": f"REAL-{p_market}-{p_tf}-{blind_code}",
        "blindCode": blind_code,
        "market": p_market,
        "timeframe": p_tf,
        "candles": candles,
        "warmupCount": warmup_bars,
        "initialVisible": context_bars,
        "dataKind": "real_history_scaled",
        "futureTotal": future_bars,
        "sliceMeta": {
            "attempts": attempts_used,
            "regime": regime,
            "regimeLabel": slice_indexer.REGIME_LABELS.get(regime, regime),
            "sector": universe.sector_map(p_market).get(p_sym, 'other'),
            "source": "index" if use_index else "sampling",
            "futureAmplitudePct": round(amplitude * 100, 2),
            "amplitudeThresholdMet": amplitude >= MIN_AMPLITUDE_THRESHOLD.get(p_tf, 0.06),
        },
        "revealAsset": f"{p_name} · {start_ts} ~ {end_ts} ({p_tf})",
        "analysis": f"【{slice_indexer.REGIME_LABELS.get(regime, regime)}】"
                    + generate_technical_summary(df.iloc[min_t0:], amplitude * 100),
    }


app = FastAPI(title="K-Line Random Spacetime Slicer API", version="1.0.0")

app.include_router(visitor_router)

# Same-origin only; no wildcard credentialed CORS.

@app.on_event("startup")
def on_startup():
    init_db()
    init_visitor_db()
    try:
        conn = get_db_conn()
        if slice_indexer.stats(conn).get('total', 0) == 0:
            info = slice_indexer.build_index(conn)
            logger.info("切片索引已构建: %s 条 / %s 序列", info.get('total'), info.get('series'))
        conn.close()
    except Exception as exc:
        logger.warning("切片索引构建失败，退回在线抽样: %s", exc)


@app.get("/api/health")
def health_check():
    conn = get_db_conn()
    total_bars = conn.execute("SELECT COUNT(*) FROM kline_bars").fetchone()[0]
    symbols_cnt = conn.execute("SELECT COUNT(DISTINCT symbol) FROM kline_bars").fetchone()[0]
    idx = slice_indexer.stats(conn)
    sec_stats = slice_indexer.sector_stats(conn)
    conn.close()
    return {"status": "ok", "totalBars": total_bars, "symbolsCount": symbols_cnt,
            "sliceIndex": idx.get('total', 0), "regimeStats": idx.get('byGroup', {}),
            "sectorStats": sec_stats,
            "dataReady": total_bars > 0,
            "message": "真实历史数据已入库" if total_bars else "暂无真实行情，请离线初始化；服务不会生成行情"}


_CATALOG_BASE_CACHE: Dict[str, Any] = {"ts": 0.0, "rows": None}
_CATALOG_FILTER_CACHE: Dict[tuple, tuple] = {}
_CATALOG_TTL = 300.0


def _get_catalog_rows(start: Optional[str], end: Optional[str]):
    import time
    now = time.monotonic()
    if not start and not end:
        if _CATALOG_BASE_CACHE["rows"] is not None and (now - _CATALOG_BASE_CACHE["ts"]) < _CATALOG_TTL:
            return _CATALOG_BASE_CACHE["rows"]
        conn = get_db_conn()
        try:
            rows = [dict(r) for r in conn.execute(
                "SELECT market, timeframe, symbol, COUNT(*) AS cnt, MIN(ts) AS first, MAX(ts) AS last "
                "FROM kline_bars GROUP BY market, timeframe, symbol"
            ).fetchall()]
        finally:
            conn.close()
        _CATALOG_BASE_CACHE["rows"] = rows
        _CATALOG_BASE_CACHE["ts"] = now
        return rows
    key = (start, end)
    cached = _CATALOG_FILTER_CACHE.get(key)
    if cached and (now - cached[0]) < _CATALOG_TTL:
        return cached[1]
    dates_sql, dates_args = date_where(start, end)
    conn = get_db_conn()
    try:
        rows = [dict(r) for r in conn.execute(
            "SELECT market, timeframe, symbol, COUNT(*) AS cnt, MIN(ts) AS first, MAX(ts) AS last "
            "FROM kline_bars WHERE 1=1" + dates_sql + " GROUP BY market, timeframe, symbol", dates_args
        ).fetchall()]
    finally:
        conn.close()
    if len(_CATALOG_FILTER_CACHE) > 64:
        _CATALOG_FILTER_CACHE.clear()
    _CATALOG_FILTER_CACHE[key] = (now, rows)
    return rows


@app.get('/api/catalog')
def catalog(start: Optional[str] = Query(None), end: Optional[str] = Query(None), warmup_bars: int = Query(60, ge=60, le=200), context_bars: int = Query(60, ge=20, le=300), future_bars: int = Query(40, ge=10, le=200)):
    validate_window(warmup_bars, context_bars, future_bars)
    minimum_bars = warmup_bars + context_bars + future_bars
    if start or end:
        date_filter_bounds(start, end)
    rows = _get_catalog_rows(start, end)
    groups = {}
    for row in rows:
        key = (row['market'], row['timeframe'])
        if key not in groups:
            groups[key] = dict(market=key[0], timeframe=key[1], symbolsCount=0, barsCount=0,
                               start=row['first'], end=row['last'], availableWindows=0, availableSymbolsCount=0)
        item = groups[key]
        item['symbolsCount'] += 1
        item['barsCount'] += row['cnt']
        item['start'] = min(item['start'], row['first'])
        item['end'] = max(item['end'], row['last'])
        item['availableWindows'] += max(0, row['cnt'] - minimum_bars + 1)
        item['availableSymbolsCount'] += int(row['cnt'] >= minimum_bars)
    items = sorted(groups.values(), key=lambda x: (x['market'], x['timeframe']))
    for item in items:
        item['available'] = item['availableWindows'] > 0
    return dict(items=items, minimumBars=minimum_bars, start=start, end=end,
                totalBars=sum(x['barsCount'] for x in items),
                availableWindows=sum(x['availableWindows'] for x in items),
                note='窗口数为长度满足条件的候选窗口，可能重叠；不保证达到振幅阈值。日期覆盖含预热、背景和考核区间。')


@app.get("/api/drill/random-slice")
def get_random_slice(
    market: str = Query("ALL", pattern="^(ALL|CN|US|CRYPTO)$"),
    timeframe: str = Query("ALL", pattern="^(ALL|15m|1H|4H|1D)$"),
    start: Optional[str] = Query(None),
    end: Optional[str] = Query(None),
    warmup_bars: int = Query(60, ge=60, le=200),
    context_bars: int = Query(60, ge=20, le=300),
    future_bars: int = Query(40, ge=10, le=200),
):
    """前端点击「开始盲测刷题」时调用此接口获取真实历史随机时空切片"""
    return slice_random_spacetime(market=market, timeframe=timeframe, start=start, end=end, warmup_bars=warmup_bars, context_bars=context_bars, future_bars=future_bars)


@app.get("/")
def serve_frontend():
    """直接托管同目录下的黑盒盲测前端网页，实现单端口前后端一体部署"""
    html_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kline_site", "index.html")
    if os.path.exists(html_path):
        return FileResponse(html_path, media_type="text/html")
    raise HTTPException(status_code=503, detail="前端 index.html 未安装")


@app.get('/{asset}')
def serve_extension(asset: str):
    if asset not in ('drill_engine.js', 'drill_extensions.js', 'drill_visitors.js', 'ui_polish.js', 'theme.js', 'mobile.js', 'ui_layout.js', 'drill_review.js'):
        raise HTTPException(status_code=404, detail='资源不存在')
    path = BASE_DIR / 'kline_site' / asset
    if not path.is_file():
        raise HTTPException(status_code=404, detail='扩展脚本尚未安装')
    return FileResponse(str(path), media_type='text/javascript',
                        headers={'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400'})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="真实历史行情盲测服务（默认仅监听本机）")
    parser.add_argument('--sync', action='store_true', help='离线同步真实行情，不启动服务器')
    parser.add_argument('--build-index', action='store_true', help='重建四象限切片索引后退出')
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8000)
    args = parser.parse_args()
    if args.build_index:
        conn = get_db_conn()
        info = slice_indexer.build_index(conn)
        print(json.dumps(info, ensure_ascii=False, indent=2))
        conn.close()
    elif args.sync:
        sync_all_markets()
    else:
        import uvicorn
        uvicorn.run(app, host=args.host, port=args.port, reload=False)
