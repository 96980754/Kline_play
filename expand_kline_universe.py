#!/usr/bin/env python3
"""Expand genuine public OHLCV datasets. No synthetic fallback.
CLI: --markets crypto,cn,us --symbols BTCUSDT,AAPL,600519 --max-pages 3
Run under the existing isolated runtime. Metadata is JSONL beside the DB.
"""
import argparse,json,math,os,sqlite3,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request,urlopen
DB_PATH=os.environ.get('DRILL_DB_PATH','/opt/kline-drill/data/kline_spacetime.db')
TIMEOUT=int(os.environ.get('DRILL_FETCH_TIMEOUT','15'))
CRYPTO=dict.fromkeys('BTCUSDT ETHUSDT SOLUSDT BNBUSDT XRPUSDT ADAUSDT DOGEUSDT AVAXUSDT LINKUSDT SUIUSDT'.split())
CN=dict(zip('600519 600036 300750 002594 000001 601318 600276 000858 600030 601888 300059 002415 600900 601012 300760 603259 601398 601166 600031 002475'.split(),'贵州茅台 招商银行 宁德时代 比亚迪 平安银行 中国平安 恒瑞医药 五粮液 中信证券 中国中免 东方财富 海康威视 长江电力 隆基绿能 迈瑞医疗 药明康德 工商银行 兴业银行 三一重工 立讯精密'.split()))
US=dict.fromkeys('AAPL MSFT NVDA AMZN GOOGL META TSLA AMD NFLX INTC COIN MSTR'.split())
TF={'15m':'15m','1H':'1h','4H':'4h','1D':'1d'}
def request(url):
    last=None
    for attempt in range(3):
        try:
            with urlopen(Request(url,headers={'User-Agent':'Mozilla/5.0'}),timeout=TIMEOUT) as response:return json.load(response)
        except Exception as exc:
            last=exc
            if attempt<2:time.sleep(.5*(attempt+1))
    raise last
def init_db(conn):
    conn.execute('''CREATE TABLE IF NOT EXISTS kline_bars(id INTEGER PRIMARY KEY AUTOINCREMENT,market TEXT NOT NULL,symbol TEXT NOT NULL,name TEXT NOT NULL,timeframe TEXT NOT NULL,ts TEXT NOT NULL,open REAL NOT NULL,high REAL NOT NULL,low REAL NOT NULL,close REAL NOT NULL,volume REAL NOT NULL,UNIQUE(market,symbol,timeframe,ts))''')
    conn.execute('CREATE INDEX IF NOT EXISTS idx_market_tf_sym ON kline_bars(market,timeframe,symbol,ts)')
    conn.commit()
def validate(rows):
    if len(rows)<170:raise ValueError('Fewer than 170 closed bars; not enough for a 160-bar slice')
    for row in rows:
        o,h,l,c,v=row[5:]
        if not all(math.isfinite(x) for x in (o,h,l,c,v)) or not (0<l<=min(o,c)<=max(o,c)<=h and v>=0):raise ValueError('Invalid OHLCV')
    if len({r[4] for r in rows})!=len(rows):raise ValueError('Duplicate timestamp')
def put(conn,rows,replace_series=False):
    validate(rows);before=conn.total_changes
    if replace_series:
        conn.execute('DELETE FROM kline_bars WHERE market=? AND symbol=? AND timeframe=?',(rows[0][0],rows[0][1],rows[0][3]))
    # Re-importing a qfq series must refresh its full returned history: adjustments
    # can change after corporate actions. A series is committed atomically.
    conn.executemany('''INSERT INTO kline_bars(market,symbol,name,timeframe,ts,open,high,low,close,volume) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(market,symbol,timeframe,ts) DO UPDATE SET name=excluded.name,open=excluded.open,high=excluded.high,low=excluded.low,close=excluded.close,volume=excluded.volume''',rows)
    conn.commit();return conn.total_changes-before
def emit(meta,record):
    record={'fetchedAt':datetime.now(timezone.utc).isoformat(),**record}
    print(json.dumps(record,ensure_ascii=False),flush=True)
    with meta.open('a',encoding='utf-8') as f:f.write(json.dumps(record,ensure_ascii=False)+'\n')
def save_series(conn,meta,rows,urls,kind):
    n=put(conn,rows);emit(meta,dict(market=rows[0][0],symbol=rows[0][1],timeframe=rows[0][3],bars=len(rows),written=n,start=rows[0][4],end=rows[-1][4],source=urls,kind=kind))
def crypto(conn,meta,symbol,tf,pages):
    candles={};end=None;urls=[];now=int(time.time()*1000)
    for _ in range(pages):
        params={'symbol':symbol,'interval':TF[tf],'limit':1000}
        if end is not None:params['endTime']=end
        url='https://data-api.binance.vision/api/v3/klines?'+urlencode(params);payload=request(url);urls.append(url)
        if not isinstance(payload,list):raise ValueError('Unexpected Binance response')
        if not payload:break
        for bar in payload:
            if int(bar[6])<now:candles[int(bar[0])]=bar
        new_end=int(payload[0][0])-1
        if end is not None and new_end>=end:raise ValueError('Pagination did not advance')
        end=new_end
        if len(payload)<1000:break
        time.sleep(.12)
    rows=[('CRYPTO',symbol,symbol+' 现货（Binance）',tf,datetime.fromtimestamp(ts/1000,timezone.utc).strftime('%Y-%m-%d %H:%M'),*map(float,(b[1],b[2],b[3],b[4],b[5]))) for ts,b in sorted(candles.items())]
    save_series(conn,meta,rows,urls,'spot')
def em_url(secid,klt):
    return 'https://push2his.eastmoney.com/api/qt/stock/kline/get?'+urlencode(dict(secid=secid,fields1='f1,f2,f3,f4,f5,f6',fields2='f51,f52,f53,f54,f55,f56',klt=klt,fqt=1,beg='20100101',end='20500101',lmt=5000))
def eastmoney(conn,meta,symbol,market,tf):
    klt={'1D':101,'1H':60,'15m':15}[tf]
    ids=[('1.' if symbol.startswith('6') else '0.')+symbol] if market=='CN' else ['105.'+symbol,'106.'+symbol,'107.'+symbol]
    errors=[]
    for sid in ids:
        url=em_url(sid,klt)
        try:
            data=request(url).get('data')
            if not data or str(data.get('code','')).upper()!=symbol:raise ValueError('Missing or mismatched returned symbol')
            returned_name=str(data.get('name','')).strip()
            if not returned_name:raise ValueError('No returned security name')
            valid=[];excluded=0;closed=0;last_invalid=None
            # The returned records are chronological; keep only the valid suffix
            # after the last malformed/nonpositive candle, never stitch holes.
            for raw in sorted(data.get('klines',[])):
                ts,o,c,h,l,v,*_=raw.split(',')
                if ts[:10]>=datetime.now(timezone.utc).strftime('%Y-%m-%d'):
                    closed+=1;continue
                try:
                    values=tuple(float(x) for x in (o,h,l,c,v))
                    if not all(math.isfinite(x) for x in values): raise ValueError
                    oo,hh,ll,cc,vv=values
                    if not (ll>0 and ll<=min(oo,cc)<=max(oo,cc)<=hh and vv>=0): raise ValueError
                    valid.append((market,symbol,returned_name+' ('+symbol+') · 东方财富前复权',tf,ts,oo,hh,ll,cc,vv))
                except (ValueError,TypeError):
                    excluded+=len(valid)+1;valid=[];last_invalid=ts
            valid.sort(key=lambda r:r[4]); validate(valid); n=put(conn,valid,replace_series=True)
            emit(meta,dict(market=market,symbol=symbol,timeframe=tf,bars=len(valid),written=n,start=valid[0][4],end=valid[-1][4],source=[url],kind='qfq',provider_name=returned_name,excluded_prefix_rows=excluded,excluded_unclosed=closed,last_invalid_ts=last_invalid))
            return
        except Exception as e: errors.append(sid+': '+str(e))
    raise ValueError('; '.join(errors))
def main():
    p=argparse.ArgumentParser();p.add_argument('--markets',default='crypto,cn,us');p.add_argument('--symbols',default='');p.add_argument('--max-pages',type=int,default=3);p.add_argument('--db',default=DB_PATH);p.add_argument('--stock-intraday',action='store_true',help='Also attempt 15m/1H stock data; provider depth may be insufficient')
    args=p.parse_args();markets={s.strip().lower() for s in args.markets.split(',') if s.strip()}
    if not markets or markets-{'crypto','cn','us'}:p.error('--markets must contain crypto,cn,us')
    if not 1<=args.max_pages<=10:p.error('--max-pages must be 1..10')
    symbols={s.strip().upper() for s in args.symbols.split(',') if s.strip()}
    unknown=symbols-set(CRYPTO)-set(CN)-set(US)
    if unknown:p.error('Unknown symbols: '+','.join(sorted(unknown)))
    meta=Path(args.db).with_name('expanded_data_sources.jsonl');conn=sqlite3.connect(args.db,timeout=30);conn.execute('PRAGMA busy_timeout=30000');init_db(conn);failed=0;ok=0
    try:
        for market,pool in [('crypto',CRYPTO),('cn',CN),('us',US)]:
            if market not in markets:continue
            for symbol in pool:
                if symbols and symbol not in symbols:continue
                intervals=list(TF) if market=='crypto' else (['1D','15m','1H'] if args.stock_intraday else ['1D'])
                for tf in intervals:
                    try:
                        if market=='crypto':crypto(conn,meta,symbol,tf,args.max_pages)
                        else:eastmoney(conn,meta,symbol,market.upper(),tf)
                        ok+=1
                    except Exception as e:
                        conn.rollback();failed+=1;emit(meta,dict(market=market.upper(),symbol=symbol,timeframe=tf,status='failed',error=str(e)))
        emit(meta,dict(status='summary',successful=ok,failed=failed))
    finally:conn.close()
    return 0 if ok else 1
if __name__=='__main__':raise SystemExit(main())
