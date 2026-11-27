import json,urllib.request
from datetime import datetime,timezone
import pandas as pd
from drill_server import init_db,upsert_bars
ASSETS=[('105.AAPL','AAPL','苹果'),('105.MSFT','MSFT','微软'),('105.NVDA','NVDA','英伟达'),('105.GOOGL','GOOGL','谷歌'),('105.AMZN','AMZN','亚马逊'),('105.META','META','Meta'),('105.TSLA','TSLA','特斯拉'),('105.AMD','AMD','AMD')]
def main():
 init_db();out=[]
 for secid,code,name in ASSETS:
  url=f'https://push2his.eastmoney.com/api/qt/stock/kline/get?secid={secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56&klt=101&fqt=1&beg=20100101&end=20500101&lmt=3000'
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=15) as r: payload=json.load(r)
   data=(payload.get('data') or {}).get('klines',[]); assert len(data)>=160
   rows=[]
   for line in data:
    ts,o,c,h,l,v,*_=line.split(',');row=dict(ts=ts,open=float(o),close=float(c),high=float(h),low=float(l),volume=float(v));assert row['low']>0 and row['low']<=min(row['open'],row['close'])<=max(row['open'],row['close'])<=row['high'];rows.append(row)
   n=upsert_bars('US',code,name+' ('+code+') · 前复权','1D',pd.DataFrame(rows));d={'symbol':code,'name':name,'timeframe':'1D','inserted':n,'bars':len(rows),'start':rows[0]['ts'],'end':rows[-1]['ts'],'source':url,'adjustment':'qfq'};out.append(d);print(json.dumps(d,ensure_ascii=False),flush=True)
  except Exception as e:print(json.dumps({'symbol':code,'error':str(e)},ensure_ascii=False),flush=True)
 open('us_data_sources.json','w',encoding='utf8').write(json.dumps({'synced_at':datetime.now(timezone.utc).isoformat(),'datasets':out},ensure_ascii=False,indent=2))
 if len(out)<3: raise SystemExit('Fewer than 3 US datasets imported')
if __name__=='__main__':main()
