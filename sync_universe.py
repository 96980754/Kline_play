"""按 universe.py 的池子扩充数据。
crypto: Binance 公开现货，10 页分页（约 1 万根/组合）
stocks: 东方财富前复权日线
"""
import json, time, urllib.request, urllib.parse
from datetime import datetime, timezone
from pathlib import Path
import pandas as pd
from drill_server import init_db, upsert_bars
import universe

BINANCE = 'https://data-api.binance.vision/api/v3/klines'
EM = 'https://push2his.eastmoney.com/api/qt/stock/kline/get'
TFS = [('15m', '15m'), ('1H', '1h'), ('4H', '4h'), ('1D', '1d')]


def get(url, timeout=20):
    req = urllib.request.Request(url, headers={'User-Agent': 'KlineDrill/1.0'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def sync_crypto(symbol, pages=10):
    total = 0
    for tf, interval in TFS:
        candles = {}
        end = None
        for _ in range(pages):
            params = {'symbol': symbol, 'interval': interval, 'limit': 1000}
            if end:
                params['endTime'] = end
            try:
                data = get(BINANCE + '?' + urllib.parse.urlencode(params))
            except Exception as e:
                print(f'  {symbol} {tf} page err {e}', flush=True)
                break
            if not isinstance(data, list) or not data:
                break
            for b in data:
                candles[int(b[0])] = b
            end = int(data[0][0]) - 1
            if len(data) < 1000:
                break
            time.sleep(0.1)
        if not candles:
            continue
        now = int(time.time() * 1000)
        rows = []
        for ts, b in sorted(candles.items()):
            if int(b[6]) >= now:
                continue
            rows.append(dict(ts=datetime.fromtimestamp(ts/1000, timezone.utc).strftime('%Y-%m-%d %H:%M'),
                             open=float(b[1]), high=float(b[2]), low=float(b[3]),
                             close=float(b[4]), volume=float(b[5])))
        df = pd.DataFrame(rows).drop_duplicates('ts').sort_values('ts')
        n = upsert_bars('CRYPTO', symbol, f'{symbol} 现货（Binance）', tf, df)
        total += len(df)
        print(f'{symbol:10s} {tf:4s} {len(df):6d}  {df.ts.iloc[0]} ~ {df.ts.iloc[-1]}', flush=True)
    return total


def sync_stock(market, code, name, tf='1D'):
    if market == 'CN':
        secids = [('1.' if code.startswith('6') else '0.') + code]
    else:
        secids = ['105.' + code, '106.' + code, '107.' + code]
    klt = {'1D': 101, '4H': 60, '1H': 60}[tf]
    for sid in secids:
        q = urllib.parse.urlencode(dict(
            secid=sid, fields1='f1,f2,f3,f4,f5,f6',
            fields2='f51,f52,f53,f54,f55,f56', klt=klt, fqt=1,
            beg='20100101', end='20500101', lmt=5000))
        try:
            payload = get(EM + '?' + q)
        except Exception as e:
            print(f'  {code} {sid} err {e}', flush=True); continue
        data = (payload.get('data') or {})
        if str(data.get('code', '')).upper() != code.upper():
            continue
        rows = []
        for line in data.get('klines', []):
            p = line.split(',')
            try:
                o, c, h, l, v = map(float, (p[1], p[2], p[3], p[4], p[5]))
            except Exception:
                continue
            if not (0 < l <= min(o, c) <= max(o, c) <= h) or v < 0:
                continue
            rows.append(dict(ts=p[0], open=o, high=h, low=l, close=c, volume=v))
        if len(rows) < 200:
            continue
        df = pd.DataFrame(rows).drop_duplicates('ts').sort_values('ts')
        n = upsert_bars(market, code, f'{name} ({code}) · 前复权', tf, df)
        print(f'{market} {code:8s} {tf} {len(df):6d}  {df.ts.iloc[0]} ~ {df.ts.iloc[-1]}', flush=True)
        return len(df)
    print(f'{market} {code}: no data', flush=True)
    return 0


def main():
    init_db()
    total = 0
    print('=== CRYPTO ===', flush=True)
    for sym in universe.crypto_symbols():
        try:
            total += sync_crypto(sym, pages=10)
        except Exception as e:
            print(f'{sym} failed: {e}', flush=True)
    print('=== CN ===', flush=True)
    for sec, items in universe.CN_SECTORS.items():
        for code, name in items:
            try:
                total += sync_stock('CN', code, name or code)
            except Exception as e:
                print(f'CN {code} failed: {e}', flush=True)
    print('=== US ===', flush=True)
    for sec, syms in universe.US_SECTORS.items():
        for code in syms:
            try:
                total += sync_stock('US', code, code)
            except Exception as e:
                print(f'US {code} failed: {e}', flush=True)
    print(f'DONE total_rows={total}', flush=True)


if __name__ == '__main__':
    main()
