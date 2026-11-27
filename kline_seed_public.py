"""Initialize an honest, explicitly spot-market Binance public historical dataset.
Run with PYTHONPATH including the application and its isolated runtime.
No synthetic candles and no substitution of spot for futures labels.
"""
import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
import pandas as pd
from drill_server import init_db, upsert_bars

BASE = 'https://data-api.binance.vision/api/v3/klines'

def main():
    init_db()
    results=[]
    for symbol in ('BTCUSDT','ETHUSDT','SOLUSDT'):
        for timeframe,interval in [('15m','15m'),('1H','1h'),('4H','4h'),('1D','1d')]:
            url=f'{BASE}?symbol={symbol}&interval={interval}&limit=1000'
            try:
                with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'KlineDrill/1.0'}),timeout=15) as response:
                    data=json.load(response)
                assert isinstance(data,list) and len(data)>130
                now_ms=datetime.now(timezone.utc).timestamp()*1000
                data=[r for r in data if r[6]<now_ms]
                rows=[dict(ts=datetime.fromtimestamp(r[0]/1000,timezone.utc).strftime('%Y-%m-%d %H:%M'),open=float(r[1]),high=float(r[2]),low=float(r[3]),close=float(r[4]),volume=float(r[5])) for r in data]
                for row in rows:
                    assert row['low']>0 and row['low']<=min(row['open'],row['close'])<=max(row['open'],row['close'])<=row['high'] and row['volume']>=0
                count=upsert_bars('CRYPTO',symbol,symbol+' 现货（Binance）',timeframe,pd.DataFrame(rows))
                result=dict(symbol=symbol,timeframe=timeframe,inserted=count,bars=len(rows),start=rows[0]['ts'],end=rows[-1]['ts'],source=url,market_type='spot')
                results.append(result)
                print(json.dumps(result,ensure_ascii=False),flush=True)
            except Exception as exc:
                print(json.dumps(dict(symbol=symbol,timeframe=timeframe,error=str(exc)),ensure_ascii=False),flush=True)
    Path('data_sources.json').write_text(json.dumps(dict(synced_at=datetime.now(timezone.utc).isoformat(),datasets=results),ensure_ascii=False,indent=2))
    if not results: raise SystemExit('No historical data downloaded')

if __name__=='__main__': main()
