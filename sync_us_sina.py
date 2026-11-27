"""美股日线抓取（Sina，未复权）+ 自行后向复权。

Sina 的 US_MinKService.getDailyK 返回未复权数据，拆股日会出现 -75%/-85% 的假暴跌，
必须检测并回补，否则盲测题会出现“凭空崩盘”的假样本。
"""
import json, re, time, urllib.request
from statistics import median
import pandas as pd
from drill_server import init_db, upsert_bars
import universe
from split_adjust import detect_and_adjust

SINA = ('https://stock.finance.sina.com.cn/usstock/api/jsonp.php/x/'
        'US_MinKService.getDailyK?symbol=%s&___qn=3')
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      'Referer': 'https://finance.sina.com.cn/'}
def fetch(symbol, tries=4):
    for attempt in range(1, tries + 1):
        try:
            req = urllib.request.Request(SINA % symbol, headers=UA)
            raw = urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace')
            m = re.search(r'x\((\[.*\])\)', raw, re.S)
            if not m:
                time.sleep(1.5 * attempt); continue
            return json.loads(m.group(1))
        except Exception:
            time.sleep(1.5 * attempt)
    return []


def main():
    init_db()
    ok = fail = 0
    total_splits = 0
    for sec, syms in universe.US_SECTORS.items():
        for code in syms:
            raw = fetch(code)
            if len(raw) < 200:
                print(f'US {code}: FAIL ({len(raw)})', flush=True); fail += 1; continue
            bars = []
            for d in raw:
                try:
                    o, h, l, c = float(d['o']), float(d['h']), float(d['l']), float(d['c'])
                    v = float(d['v'])
                except Exception:
                    continue
                if not (0 < l <= min(o, c) <= max(o, c) <= h) or v < 0:
                    continue
                bars.append(dict(ts=d['d'], open=o, high=h, low=l, close=c, volume=v))
            if len(bars) < 200:
                print(f'US {code}: FAIL (clean {len(bars)})', flush=True); fail += 1; continue
            bars.sort(key=lambda x: x['ts'])
            bars, splits = detect_and_adjust(bars)
            total_splits += len(splits)
            df = pd.DataFrame(bars).drop_duplicates('ts').sort_values('ts')
            upsert_bars('US', code, f'{code} ({code}) · 后复权', '1D', df)
            ok += 1
            flag = f' splits={splits}' if splits else ''
            print(f'US {code:6s} {len(df):6d}  {df.ts.iloc[0]} ~ {df.ts.iloc[-1]}{flag}', flush=True)
            time.sleep(0.8)
    print(f'DONE ok={ok} fail={fail} splits_detected={total_splits}', flush=True)


if __name__ == '__main__':
    main()
