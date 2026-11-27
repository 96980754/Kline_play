"""美股补齐：东方财富前复权日线，带重试与退避。"""
import json, time, urllib.request, urllib.parse
import pandas as pd
from drill_server import init_db, upsert_bars
import universe

EM = 'https://push2his.eastmoney.com/api/qt/stock/kline/get'


def get(url, timeout=25):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def fetch(code, tries=4):
    for attempt in range(1, tries + 1):
        for sid in ('105.' + code, '106.' + code, '107.' + code):
            q = urllib.parse.urlencode(dict(
                secid=sid, fields1='f1,f2,f3,f4,f5,f6',
                fields2='f51,f52,f53,f54,f55,f56', klt=101, fqt=1,
                beg='20100101', end='20500101', lmt=5000))
            try:
                payload = get(EM + '?' + q)
            except Exception:
                time.sleep(1.2 * attempt); continue
            data = payload.get('data') or {}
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
            if len(rows) >= 200:
                return rows
        time.sleep(2.0 * attempt)
    return []


def main():
    init_db()
    ok = fail = 0
    for sec, syms in universe.US_SECTORS.items():
        for code in syms:
            rows = fetch(code)
            if not rows:
                print(f'US {code}: FAIL', flush=True); fail += 1; continue
            df = pd.DataFrame(rows).drop_duplicates('ts').sort_values('ts')
            upsert_bars('US', code, f'{code} ({code}) · 前复权', '1D', df)
            ok += 1
            print(f'US {code:6s} {len(df):6d}  {df.ts.iloc[0]} ~ {df.ts.iloc[-1]}', flush=True)
            time.sleep(0.6)
    print(f'DONE ok={ok} fail={fail}', flush=True)


if __name__ == '__main__':
    main()
