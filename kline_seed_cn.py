import json, urllib.request
from datetime import datetime,timezone
import pandas as pd
from drill_server import init_db,upsert_bars

def main():
 init_db();out=[]
 for code,name in [('600519','贵州茅台'),('600036','招商银行'),('300750','宁德时代'),('002594','比亚迪')]:
  secid=('1.' if code.startswith('6') else '0.')+code
  url='https://push2his.eastmoney.com/api/qt/stock/kline/get?secid='+secid+'&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56&klt=101&fqt=1&beg=20200101&end=20500101&lmt=1500'
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=15) as r: payload=json.load(r)
   raw=payload['data']['klines'];assert len(raw)>130
   rows=[]
   for line in raw:
    ts,o,c,h,l,v,*_=line.split(',');row=dict(ts=ts,open=float(o),close=float(c),high=float(h),low=float(l),volume=float(v))
    assert 0<row['low']<=min(row['open'],row['close'])<=max(row['open'],row['close'])<=row['high']
    rows.append(row)
   n=upsert_bars('CN',code,name+' ('+code+') · 前复权', '1D',pd.DataFrame(rows))
   d=dict(symbol=code,timeframe='1D',inserted=n,bars=len(rows),start=rows[0]['ts'],end=rows[-1]['ts'],source=url,adjustment='qfq');out.append(d);print(json.dumps(d,ensure_ascii=False),flush=True)
  except Exception as e:print(code,str(e),flush=True)
 from pathlib import Path
 Path('cn_data_sources.json').write_text(json.dumps({'synced_at':datetime.now(timezone.utc).isoformat(),'datasets':out},ensure_ascii=False,indent=2))
 if not out:raise SystemExit('No CN data imported')
if __name__=='__main__':main()
