"""Anonymous practice records. Token authentication is not score anti-cheating."""
import hashlib
import json
import math
import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from fastapi import APIRouter, HTTPException, Request, Query
from fastapi.responses import JSONResponse

router=APIRouter()
DB_PATH=os.environ.get('DRILL_VISITOR_DB_PATH', str(Path(os.environ.get('DRILL_DB_PATH','kline_spacetime.db')).with_name('visitors.db')))

def now(): return datetime.now(timezone.utc).isoformat(timespec='microseconds').replace('+00:00','Z')
def connect():
    c=sqlite3.connect(DB_PATH,timeout=10);c.row_factory=sqlite3.Row
    c.execute('PRAGMA journal_mode=WAL');c.execute('PRAGMA synchronous=NORMAL')
    return c

def init_db():
    with closing(connect()) as c:
        c.executescript('''CREATE TABLE IF NOT EXISTS visitors(id TEXT PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE,created_at TEXT NOT NULL,created_ip TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS visitor_records(id INTEGER PRIMARY KEY AUTOINCREMENT,visitor_id TEXT NOT NULL,round_id TEXT NOT NULL,mode TEXT NOT NULL,market TEXT NOT NULL,timeframe TEXT NOT NULL,pnl_pct REAL NOT NULL,max_drawdown_pct REAL NOT NULL,trade_count INTEGER NOT NULL,net_worth_pct REAL,completed_questions INTEGER,challenge_id TEXT,created_at TEXT NOT NULL,UNIQUE(visitor_id,round_id));
        CREATE INDEX IF NOT EXISTS records_user ON visitor_records(visitor_id,id);
        CREATE INDEX IF NOT EXISTS records_mode ON visitor_records(mode,visitor_id,id);
        CREATE INDEX IF NOT EXISTS visitor_ip_date ON visitors(created_ip,created_at);''')
        try:c.execute('ALTER TABLE visitors ADD COLUMN nickname TEXT DEFAULT \'\'')
        except sqlite3.OperationalError:pass
        try:c.execute('ALTER TABLE visitor_records ADD COLUMN challenge_len INTEGER')
        except sqlite3.OperationalError:pass
        try:c.execute('ALTER TABLE visitor_records ADD COLUMN bankrupt INTEGER DEFAULT 0')
        except sqlite3.OperationalError:pass
        c.execute('CREATE INDEX IF NOT EXISTS records_challenge ON visitor_records(mode,challenge_len,visitor_id,id)')
        c.commit()

def safe_json(data):return JSONResponse(data,headers={'Cache-Control':'no-store'})
def origin(request):
    incoming=request.headers.get('origin')
    if not incoming:return
    proto=request.headers.get('x-forwarded-proto',str(request.url.scheme)).split(',')[0].strip()
    host=request.headers.get('x-forwarded-host',request.headers.get('host',request.url.netloc)).split(',')[0].strip()
    allowed={f'{proto}://{host}', f'{request.url.scheme}://{host}'}
    if incoming.rstrip('/') not in allowed:
        raise HTTPException(403,'Cross-site request rejected')

def user(request):
    auth=request.headers.get('authorization','')
    if not re.fullmatch(r'Bearer [A-Za-z0-9_-]{64}',auth):raise HTTPException(401,'Anonymous token required')
    digest=hashlib.sha256(auth[7:].encode()).hexdigest()
    with closing(connect()) as c:r=c.execute('SELECT id FROM visitors WHERE token_hash=?',(digest,)).fetchone()
    if not r:raise HTTPException(401,'Invalid token')
    return r['id']

async def body(request):
    if request.headers.get('content-type','').split(';')[0]!='application/json':raise HTTPException(415,'JSON required')
    result=bytearray()
    async for part in request.stream():
        result.extend(part)
        if len(result)>8192:raise HTTPException(413,'Body too large')
    try:d=json.loads(result)
    except Exception:raise HTTPException(400,'Invalid JSON')
    if not isinstance(d,dict):raise HTTPException(422,'JSON object required')
    return d

@router.post('/api/visitors')
async def create(request:Request):
    origin(request);d=await body(request)
    if d:raise HTTPException(422,'No fields accepted')
    stamp=now();ip=request.client.host if request.client else 'unknown'
    digest=hashlib.sha256((stamp[:10]+ip).encode()).hexdigest()
    token=secrets.token_urlsafe(48);uid='KL-'+secrets.token_urlsafe(9)
    with closing(connect()) as c:
        c.execute('BEGIN IMMEDIATE')
        if c.execute('SELECT COUNT(*) FROM visitors WHERE created_ip=?',(digest,)).fetchone()[0]>=50:raise HTTPException(429,'Too many visitors today')
        c.execute("INSERT INTO visitors(id,token_hash,created_at,created_ip,nickname) VALUES(?,?,?,?,'')",(uid,hashlib.sha256(token.encode()).hexdigest(),stamp,digest));c.commit()
    return safe_json({'visitorId':uid,'token':token})

NICK_MAX=16
def clean_nickname(v):
    if not isinstance(v,str):raise HTTPException(422,'nickname invalid')
    name=' '.join(v.split())
    if not 1<=len(name)<=NICK_MAX:raise HTTPException(422,'nickname length 1-16')
    if any(ch in name for ch in '<>&"'):raise HTTPException(422,'nickname has illegal characters')
    if any(ord(ch)<32 for ch in name):raise HTTPException(422,'nickname has control characters')
    return name

@router.post('/api/profile')
async def set_profile(request:Request):
    origin(request);uid=user(request);d=await body(request)
    if set(d)-{'nickname'}:raise HTTPException(422,'Unknown fields')
    name=clean_nickname(d.get('nickname'))
    with closing(connect()) as c:
        c.execute('UPDATE visitors SET nickname=? WHERE id=?',(name,uid));c.commit()
        row=c.execute('SELECT id,nickname FROM visitors WHERE id=?',(uid,)).fetchone()
    return safe_json({'visitorId':row['id'],'nickname':row['nickname']})

@router.get('/api/records')
def records(request:Request,limit:int=Query(50,ge=1,le=50)):
    uid=user(request)
    with closing(connect()) as c:
        rows=[dict(r) for r in c.execute('SELECT round_id roundId,mode,market,timeframe,pnl_pct pnlPct,max_drawdown_pct maxDrawdownPct,trade_count tradeCount,net_worth_pct netWorthPct,completed_questions completedQuestions,challenge_id challengeId,created_at createdAt FROM visitor_records WHERE visitor_id=? ORDER BY id DESC LIMIT ?',(uid,limit))]
    return safe_json({'visitorId':uid,'records':rows})

@router.post('/api/records')
async def submit(request:Request):
    origin(request);uid=user(request);d=await body(request)
    fields={'roundId','mode','market','timeframe','pnlPct','maxDrawdownPct','tradeCount','netWorthPct','completedQuestions','challengeId','challengeLen','bankrupt'}
    if set(d)-fields:raise HTTPException(422,'Unknown fields')
    def number(k,lo,hi,integer=False):
        v=d.get(k)
        if type(v) not in ((int,) if integer else (int,float)) or not math.isfinite(v) or not lo<=v<=hi:raise HTTPException(422,k+' invalid')
        return v
    rid=d.get('roundId');mode=d.get('mode');market=d.get('market');tf=d.get('timeframe')
    if not isinstance(rid,str) or not re.fullmatch(r'[A-Za-z0-9_-]{8,100}',rid):raise HTTPException(422,'roundId invalid')
    if mode not in ('normal','survival') or market not in ('CN','US','CRYPTO') or tf not in ('15m','1H','4H','1D'):raise HTTPException(422,'Invalid mode/market/timeframe')
    if mode=='normal' and ('challengeLen' in d or 'bankrupt' in d):raise HTTPException(422,'challenge fields only for survival')
    pnl=number('pnlPct',-100,10000);dd=number('maxDrawdownPct',0,100);trades=number('tradeCount',0,10000,True)
    nw=cq=challenge=None
    clen=d.get('challengeLen')
    if mode=='survival':
        nw=number('netWorthPct',0,1000000);cq=number('completedQuestions',1,100000,True);challenge=d.get('challengeId')
        if not isinstance(challenge,str) or not re.fullmatch(r'[A-Za-z0-9_-]{8,100}',challenge):raise HTTPException(422,'challengeId invalid')
        if type(clen) is not int or clen not in (10,20,50,100):raise HTTPException(422,'challengeLen must be 10/20/50/100')
        if cq>clen:raise HTTPException(422,'completedQuestions exceeds challengeLen')
        bk=d.get('bankrupt')
        if bk is not None and not isinstance(bk,bool):raise HTTPException(422,'bankrupt invalid')
    stamp=now();cutoff=(datetime.now(timezone.utc)-timedelta(days=1)).isoformat().replace('+00:00','Z')
    with closing(connect()) as c:
        c.execute('BEGIN IMMEDIATE')
        old=c.execute('SELECT id FROM visitor_records WHERE visitor_id=? AND round_id=?',(uid,rid)).fetchone()
        if old:return safe_json({'accepted':True,'duplicate':True,'recordId':old['id']})
        if c.execute('SELECT COUNT(*) FROM visitor_records WHERE visitor_id=? AND created_at>=?',(uid,cutoff)).fetchone()[0]>=400:raise HTTPException(429,'Daily record limit')
        cur=c.execute('INSERT INTO visitor_records(visitor_id,round_id,mode,market,timeframe,pnl_pct,max_drawdown_pct,trade_count,net_worth_pct,completed_questions,challenge_id,challenge_len,bankrupt,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(uid,rid,mode,market,tf,pnl,dd,trades,nw,cq,challenge,clen if mode=='survival' else None,bk if mode=='survival' else 0,stamp));c.commit();record_id=cur.lastrowid
    return safe_json({'accepted':True,'duplicate':False,'recordId':record_id})

def _sharpe(vals):
    """每局收益率的夏普近似：均值/标准差。样本不足或零波动时退化处理。"""
    import statistics
    n = len(vals)
    if n == 0:
        return 0.0
    mu = statistics.fmean(vals)
    if n < 2:
        return 0.0
    sd = statistics.pstdev(vals)
    if sd <= 1e-9:
        return 99.0 if mu > 0 else -99.0
    return mu / sd


# 各 (market, timeframe) 的基准中位振幅（%），用于跨市场/跨周期公平折算
BASE_AMP_PCT = {
    ('CN', '15m'): 4.1, ('CN', '1H'): 8.0, ('CN', '4H'): 14.0, ('CN', '1D'): 26.4,
    ('US', '15m'): 6.3, ('US', '1H'): 9.0, ('US', '4H'): 12.0, ('US', '1D'): 15.6,
    ('CRYPTO', '15m'): 3.6, ('CRYPTO', '1H'): 7.1, ('CRYPTO', '4H'): 15.9, ('CRYPTO', '1D'): 42.4,
}


def _norm_round_score(pnl_pct: float, market: str, tf: str) -> float:
    """将单局收益按该市场与周期的基准振幅标准化为波动捕获分，单局封顶 [-300, 300] 防高杠杆赌博刷榜。"""
    base = BASE_AMP_PCT.get((market, tf), 15.0)
    raw = (pnl_pct / max(base, 1.0)) * 100.0
    return max(-300.0, min(300.0, raw))


@router.get('/api/leaderboard')
def leaderboard(
    mode:str=Query('normal',pattern='^(normal|survival)$'),
    market:str=Query('ALL',pattern='^(ALL|CN|US|CRYPTO)$'),
    length:int=Query(10,ge=10,le=100),
    limit:int=Query(20,ge=1,le=50),
):
    if mode=='survival' and length not in (10,20,50,100):raise HTTPException(422,'length must be 10/20/50/100')
    with closing(connect()) as c:
        if mode=='normal':
            sql="""
                SELECT r.visitor_id visitorId,
                       COALESCE(NULLIF(v.nickname,''),r.visitor_id) name,
                       r.market, r.timeframe,
                       r.pnl_pct pnlPct, COALESCE(r.max_drawdown_pct,0) dd
                FROM visitor_records r LEFT JOIN visitors v ON v.id=r.visitor_id
                WHERE r.mode='normal'
            """
            args=[]
            if market!='ALL':
                sql+=" AND r.market=?"
                args.append(market)
            rows_raw=c.execute(sql,args).fetchall()
            grouped={}
            for r in rows_raw:
                g=grouped.setdefault(r['visitorId'],{'name':r['name'],'pnls':[],'norms':[],'dds':[]})
                pnl=float(r['pnlPct'] or 0)
                g['pnls'].append(pnl)
                g['norms'].append(_norm_round_score(pnl, r['market'], r['timeframe']))
                g['dds'].append(float(r['dd'] or 0))
            items=[]
            for vid,g in grouped.items():
                pnls=g['pnls'];norms=g['norms'];n=len(pnls)
                mu=sum(pnls)/n
                norm_mu=sum(norms)/n
                wins=sum(1 for x in pnls if x>0)
                score=norm_mu*(n/(n+3.0))
                items.append({
                    'visitorId':vid,'name':g['name'],'rounds':n,
                    'wins':wins,'winRate':round(wins/n*100,1),
                    'averagePnlPct':round(mu,2),
                    'normScore':round(score,1),
                    'totalPnlPct':round(sum(pnls),2),
                    'maxDrawdownPct':round(max(g['dds']) if g['dds'] else 0,2),
                    'score':round(score,3),
                })
            items.sort(key=lambda x:(-x['score'],-x['rounds'],-x['winRate']))
            rows=items[:limit]
            m_label={'ALL':'全市场','CN':'A股','US':'美股','CRYPTO':'加密'}[market]
            note=f'{m_label}按「波动捕获分」排名：按各市场/周期的真实中位振幅折算，消除周期与波动差异（单局封顶防高杠杆赌博）。'
        else:
            raw=c.execute("""
                SELECT agg.visitor_id visitorId,
                       COALESCE(NULLIF(v.nickname,''), agg.visitor_id) name,
                       agg.q, agg.bk,
                       last_rec.net_worth_pct netWorthPct,
                       COALESCE(last_rec.bankrupt, 0) lastBk
                FROM (
                    SELECT visitor_id, challenge_id, MAX(completed_questions) q,
                           COALESCE(MAX(bankrupt),0) bk, MAX(id) lastId
                    FROM visitor_records
                    WHERE mode='survival' AND challenge_len=? AND challenge_id IS NOT NULL
                    GROUP BY visitor_id, challenge_id
                ) agg
                JOIN visitor_records last_rec ON last_rec.id = agg.lastId
                LEFT JOIN visitors v ON v.id = agg.visitor_id
            """,(length,)).fetchall()
            per={}
            for r in raw:
                vid=r['visitorId']
                score=0.0 if r['lastBk'] else float(r['netWorthPct'] or 0)
                q=int(r['q'] or 0)
                finished=1 if (q>=length and not r['lastBk']) else 0
                g=per.setdefault(vid,{'name':r['name'],'scores':[],'rounds':[],'bk':1,'finished':0})
                g['scores'].append(score)
                g['rounds'].append(q)
                if not r['lastBk']:g['bk']=0
                if finished:g['finished']=1
            items=[]
            for vid,g in per.items():
                items.append({
                    'visitorId':vid,
                    'name':g['name'],
                    'attempts':len(g['scores']),
                    'rounds':max(g['rounds']) if g['rounds'] else 0,
                    'finished':g['finished'],
                    'bankrupt':g['bk'],
                    'bestScore':round(max(g['scores']),2),
                    'averagePnlPct':round(sum(g['scores'])/len(g['scores']),2),
                })
            items.sort(key=lambda x:(-x['finished'],x['bankrupt'],-x['bestScore'],-x['rounds']))
            rows=items[:limit]
            note=f'{length}局连战榜：已通关优先，其次按最高净值排名。'
    return safe_json({'mode':mode,'length':length if mode=='survival' else None,
                      'items':rows,'note':note})
