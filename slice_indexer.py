"""四象限行情桶 + 离线切片索引。

设计要点（相对原方案的两处修正）：
1. 表结构对齐本项目 kline_bars / ts；
2. 不用固定百分比阈值，改用「按 (market, timeframe) 自适应的中位振幅」分类，
   避免 15 分钟与日线共用 ±5% 阈值导致某个周期几乎只剩一类。
"""
import sqlite3
import json
import random
import universe
from typing import Optional, Dict, Any, List, Tuple

REGIME_WEIGHTS = {'bull': 0.30, 'bear': 0.30, 'chop': 0.25, 'flat': 0.15}
REGIME_LABELS = {'bull': '趋势上涨', 'bear': '趋势下跌', 'chop': '宽幅震荡', 'flat': '低波横盘'}

IDX_TABLE = 'slice_index'
STAT_TABLE = 'slice_regime_stats'


def _classify(net: float, amp: float, med_amp: float) -> str:
    """尺度无关分类：
    flat: 振幅显著低于该周期中位数（低波）
    chop: 振幅大但净变动小（来回震荡）
    bull/bear: 净变动相对振幅有明确方向
    """
    if med_amp <= 0:
        return 'bull' if net >= 0 else 'bear'
    if amp < 0.60 * med_amp:
        return 'flat'
    # 净变动占振幅的比例，衡量"方向纯度"
    purity = abs(net) / amp if amp > 0 else 0.0
    if purity <= 0.28:
        return 'chop'
    return 'bull' if net > 0 else 'bear'


def classify_live(net: float, amp: float, med: float) -> str:
    """运行时用同一规则复核行情桶（用于自定义窗口）。"""
    return _classify(net, amp, med)


def ensure_tables(conn: sqlite3.Connection):
    cur = conn.cursor()
    cur.execute(f"""
        CREATE TABLE IF NOT EXISTS {IDX_TABLE} (
            market TEXT NOT NULL, symbol TEXT NOT NULL, timeframe TEXT NOT NULL,
            start_idx INTEGER NOT NULL, ts TEXT NOT NULL, year_month TEXT NOT NULL,
            net_return REAL NOT NULL, amplitude REAL NOT NULL, regime TEXT NOT NULL,
            sector TEXT NOT NULL DEFAULT 'other',
            PRIMARY KEY(market, symbol, timeframe, start_idx)
        )
    """)
    try:
        cur.execute(f"ALTER TABLE {IDX_TABLE} ADD COLUMN sector TEXT NOT NULL DEFAULT 'other'")
    except sqlite3.OperationalError:
        pass
    cur.execute(f"CREATE INDEX IF NOT EXISTS idx_slice_pick ON {IDX_TABLE}(market, timeframe, regime)")
    cur.execute(f"CREATE INDEX IF NOT EXISTS idx_slice_sector ON {IDX_TABLE}(market, timeframe, sector)")
    cur.execute(f"CREATE INDEX IF NOT EXISTS idx_slice_ym ON {IDX_TABLE}(timeframe, year_month)")
    cur.execute(f"""
        CREATE TABLE IF NOT EXISTS {STAT_TABLE} (
            market TEXT NOT NULL, timeframe TEXT NOT NULL, med_amp REAL NOT NULL,
            n INTEGER NOT NULL, built_at TEXT NOT NULL,
            PRIMARY KEY(market, timeframe)
        )
    """)
    conn.commit()


def build_index(conn: sqlite3.Connection, stride: int = 5,
                warmup: int = 60, context: int = 60, future: int = 40) -> Dict[str, Any]:
    """离线扫描全库，预生成切片索引。stride 控制相邻切片重叠程度。"""
    ensure_tables(conn)
    cur = conn.cursor()
    need = warmup + context + future

    series = cur.execute(f"""
        SELECT market, symbol, timeframe, COUNT(*) c
        FROM kline_bars GROUP BY market, symbol, timeframe
        HAVING c >= ?
    """, (need,)).fetchall()

    cur.execute(f"DELETE FROM {IDX_TABLE}")
    cur.execute(f"DELETE FROM {STAT_TABLE}")

    raw: List[Tuple] = []          # (market,symbol,tf,start_idx,ts,ym,net,amp,sector)
    amps_by_group: Dict[Tuple[str, str], List[float]] = {}

    sectors_cache = {}
    for market, symbol, tf, _cnt in series:
        rows = cur.execute("""
            SELECT ts, open, high, low, close FROM kline_bars
            WHERE market=? AND symbol=? AND timeframe=? ORDER BY ts ASC
        """, (market, symbol, tf)).fetchall()
        n = len(rows)
        if n < need:
            continue
        if market not in sectors_cache:
            sectors_cache[market] = universe.sector_map(market)
        sector = sectors_cache[market].get(symbol)
        # 无板块归属或命中排除名单：不进入题库（避免污染的 other 切片）
        if not sector or symbol in universe.excluded(market):
            continue
        extreme = universe.EXTREME_BAR.get(tf, 0.35)
        tmp = []
        grp_amps = amps_by_group.setdefault((market, tf), [])
        for start in range(0, n - need + 1, stride):
            t0 = start + warmup + context
            entry = rows[t0][1]
            if not entry or entry <= 0:
                continue
            fut = rows[t0:t0 + future]
            if len(fut) < future:
                continue
            hi = max(r[2] for r in fut)
            lo = min(r[3] for r in fut)
            close_last = fut[-1][4]
            net = (close_last - entry) / entry
            amp = (hi - lo) / entry
            if not (amp == amp) or amp <= 0:
                continue
            # 单根极值熔断：窗口内出现异常单根直接丢弃（流动性枯竭/插针）
            window = rows[start:start + need]
            if any((r[2] - r[3]) / max(r[3], 1e-8) > extreme for r in window):
                continue
            tmp.append((market, symbol, tf, start, rows[t0][0], rows[t0][0][:7], net, amp, sector))
            grp_amps.append(amp)
        if not tmp:
            continue
        raw.extend(tmp)

    med_by_group: Dict[Tuple[str, str], float] = {}
    for key, grp_amps in amps_by_group.items():
        if not grp_amps:
            continue
        grp_amps.sort()
        med_by_group[key] = grp_amps[len(grp_amps) // 2]

    cur.executemany(f"""
        INSERT OR REPLACE INTO {IDX_TABLE}
        (market,symbol,timeframe,start_idx,ts,year_month,net_return,amplitude,regime,sector)
        VALUES (?,?,?,?,?,?,?,?,?,?)
    """, [(m, s, tf, si, ts, ym, net, amp, _classify(net, amp, med_by_group[(m, tf)]), sec)
          for (m, s, tf, si, ts, ym, net, amp, sec) in raw])

    from datetime import datetime, timezone
    stamp = datetime.now(timezone.utc).isoformat(timespec='seconds')
    cur.executemany(f"INSERT OR REPLACE INTO {STAT_TABLE}(market,timeframe,med_amp,n,built_at) VALUES(?,?,?,?,?)",
                    [(m, tf, med, sum(1 for r in raw if r[0] == m and r[2] == tf), stamp)
                     for (m, tf), med in med_by_group.items()])
    conn.commit()

    dist = {}
    for (m, s, tf, si, ts, ym, net, amp, sec) in raw:
        dist.setdefault(f'{m}/{tf}', {}).setdefault(_classify(net, amp, med_by_group[(m, tf)]), 0)
        dist[f'{m}/{tf}'][_classify(net, amp, med_by_group[(m, tf)])] += 1
    return {'total': len(raw), 'series': len(series), 'distribution': dist, 'stride': stride}


def has_index(conn: sqlite3.Connection) -> bool:
    try:
        return conn.execute(f"SELECT 1 FROM {IDX_TABLE} LIMIT 1").fetchone() is not None
    except sqlite3.Error:
        return False


def stats(conn: sqlite3.Connection) -> Dict[str, Any]:
    cur = conn.cursor()
    try:
        total = cur.execute(f"SELECT COUNT(*) FROM {IDX_TABLE}").fetchone()[0]
        rows = cur.execute(f"SELECT market,timeframe,regime,COUNT(*) FROM {IDX_TABLE} GROUP BY 1,2,3").fetchall()
    except sqlite3.Error:
        return {'total': 0, 'byGroup': {}}
    out: Dict[str, Dict[str, int]] = {}
    for m, tf, rg, c in rows:
        out.setdefault(f'{m}/{tf}', {})[rg] = c
    return {'total': total, 'byGroup': out}


def med_amp(conn: sqlite3.Connection, market: str, timeframe: str) -> float:
    try:
        row = conn.execute(f"SELECT med_amp FROM {STAT_TABLE} WHERE market=? AND timeframe=?",
                           (market, timeframe)).fetchone()
        return float(row[0]) if row else 0.0
    except sqlite3.Error:
        return 0.0


def pick_candidate(conn: sqlite3.Connection, market: Optional[str], timeframe: Optional[str],
                   date_sql: str, date_args: List, recent_ym: Optional[List[str]] = None,
                   target_regime: Optional[str] = None,
                   sector: Optional[str] = None,
                   avoid_sectors: Optional[List[str]] = None) -> Optional[Dict[str, Any]]:
    """按目标桶 + 可选板块偏好随机取一条候选，逐级放宽条件。"""
    target = target_regime or random.choices(list(REGIME_WEIGHTS), weights=list(REGIME_WEIGHTS.values()))[0]

    base: List[str] = []
    bargs: List = []
    if market and market != 'ALL':
        base.append('market = ?'); bargs.append(market)
    if timeframe and timeframe != 'ALL':
        base.append('timeframe = ?'); bargs.append(timeframe)

    def run_plan(extra: List[str], extra_args: List):
        cond = base + extra + ["sector <> 'other'"]
        args = bargs + extra_args
        if not cond:
            cond = ['1=1']
        where = " AND ".join(cond)
        try:
            cnt = conn.execute(f"SELECT COUNT(*) FROM {IDX_TABLE} WHERE {where}", args).fetchone()[0]
            if not cnt:
                return None
            off = random.randrange(cnt)
            sql = (f"SELECT market,symbol,timeframe,start_idx,year_month,net_return,amplitude,regime,sector "
                   f"FROM {IDX_TABLE} WHERE {where} LIMIT 1 OFFSET ?")
            rows = conn.execute(sql, args + [off]).fetchall()
        except sqlite3.Error:
            return None
        if not rows:
            return None
        m, sy, tf, si, ym, net, amp, rg, sec = rows[0]
        return {'market': m, 'symbol': sy, 'timeframe': tf, 'start_idx': si,
                'year_month': ym, 'net_return': net, 'amplitude': amp,
                'regime': rg, 'sector': sec}

    def ym_clause(use: bool):
        if not use or not recent_ym:
            return [], []
        ph = ','.join('?' for _ in recent_ym)
        return [f'year_month NOT IN ({ph})'], list(recent_ym)

    def sec_clause(use_avoid: bool):
        if not use_avoid or not avoid_sectors:
            return [], []
        ph = ','.join('?' for _ in avoid_sectors)
        return [f'sector NOT IN ({ph})'], list(avoid_sectors)

    def with_sector(sector_ok: bool):
        if sector_ok and sector:
            return ['sector = ?'], [sector]
        return [], []

    # 优先级：板块+避重+桶 → 板块+桶 → 避重+桶 → 桶 → 任意
    plans = []
    for sec_ok in (True, False):
        for avoid in (True, False):
            for use_ym in (True, False):
                sc, sa = with_sector(sec_ok)
                ac, aa = sec_clause(avoid)
                yc, ya = ym_clause(use_ym)
                plans.append((sc + ac + yc + ['regime = ?'], sa + aa + ya + [target]))
    # 最后兜底：完全不加限制
    plans.append(([], []))

    seen = set()
    for cond, args in plans:
        key = (tuple(cond), tuple(map(str, args)))
        if key in seen:
            continue
        seen.add(key)
        row = run_plan(cond, args)
        if row:
            return row
    return None


def sector_stats(conn: sqlite3.Connection) -> Dict[str, Dict[str, int]]:
    ensure_tables(conn)
    rows = conn.execute(f"SELECT market,sector,COUNT(*) FROM {IDX_TABLE} GROUP BY 1,2").fetchall()
    out: Dict[str, Dict[str, int]] = {}
    for m, sec, c in rows:
        out.setdefault(m, {})[sec] = c
    return out
