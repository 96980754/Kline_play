/* Anonymous visitor identity, durable records, and the leaderboard float.
 * Load after drill_extensions.js. No password/login is used.
 */
(function(){
'use strict';
if(globalThis.__KlineVisitorLoaded)return;globalThis.__KlineVisitorLoaded=true;
const STORE='kline_visitor_v2',QUEUE='kline_record_outbox_v1',MAX_QUEUE=50;
const API=new URL('./api/',location.href).toString();
const BOARDS=['normal','10','20','50','100'];
const BOARD_NAMES={normal:'常规榜','10':'10局','20':'20局','50':'50局','100':'100局'};
let identity=null,currentRound=null,sending=false,optedOut=false,currentBoard='normal',currentMarket='ALL';
let bodyEl=null,collapseBtn=null,floatEl=null,pillEl=null,tabEls=[],nameEl=null;

function uid(p){return p+'-'+(globalThis.crypto&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2))}
function load(k,f){try{const v=JSON.parse(localStorage.getItem(k));return v==null?f:v}catch(_){return f}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(_){return false}}
function make(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n}
function status(){/* 静默：不展示状态提示 */}
function paintId(){/* 静默身份，无需展示 */}
function headers(json){const h={Accept:'application/json'};if(json)h['Content-Type']='application/json';if(identity&&identity.token)h.Authorization='Bearer '+identity.token;return h}
async function request(path,options={}){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000);
 try{
  const r=await fetch(API+path,Object.assign({credentials:'same-origin',headers:headers(false)},options,{signal:ctl.signal}));
  if(r.status===401){const e=new Error('unauthorized');e.unauthorized=true;throw e}
  if(!r.ok)throw new Error('HTTP '+r.status);
  return await r.json();
 }finally{clearTimeout(timer)}
}
let provisioning=null;
async function ensureIdentity(force){
 if(optedOut)return false;
 if(!force&&identity&&identity.token)return true;
 const old=load(STORE,null);
 if(!force&&old&&old.visitorId&&old.token){identity=old;paintId();return true;}
 if(provisioning)return provisioning;            // 复用进行中的请求
 provisioning=(async()=>{
 try{
  const d=await request('visitors',{method:'POST',headers:headers(true),body:'{}'});
  if(!/^KL-[A-Za-z0-9_-]{4,80}$/.test(String(d.visitorId||''))||typeof d.token!=='string')throw new Error('bad payload');
  identity={visitorId:String(d.visitorId),token:d.token,createdAt:new Date().toISOString()};
  if(!save(STORE,identity))status('浏览器禁止持久保存，关闭页面后编号会变');
  paintId();
  return true;
 }catch(e){
  identity=null;paintId();
  status(e.unauthorized?'编号已失效，可点“重建”':'离线中，本地训练照常');
  return false;
 }
 })();
 try{return await provisioning}finally{provisioning=null}
}

/* ---------------- UI ---------------- */
function mount(){
 if(document.getElementById('kv-float'))return;
 const css=document.createElement('style');
 css.textContent=`
 #kv-float{position:fixed;right:14px;top:104px;z-index:41;width:min(320px,calc(100vw - 28px));max-height:min(62vh,540px);display:flex;flex-direction:column;border:1px solid #2b3a50;border-radius:14px;background:#101827f2;color:#c9d6e6;font:12px/1.55 system-ui,"Microsoft YaHei",sans-serif;box-shadow:0 16px 44px #0007;overflow:hidden}
 #kv-float[hidden],#kvf-pill[hidden]{display:none!important}
 #kvf-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;background:#142033;border-bottom:1px solid #2b3a50}
 #kvf-head b{color:#f1f7ff;font-size:12.5px;letter-spacing:.02em}
 #kvf-head button{background:transparent;border:1px solid #3c506b;border-radius:8px;color:#a9bdd4;padding:2px 8px;font:11px inherit;cursor:pointer}
 #kvf-head button:hover{background:#1d2c44;color:#e8f0fa}
 #kvf-tabs{display:flex;gap:5px;padding:7px 8px;border-bottom:1px solid #22304a;overflow-x:auto;scrollbar-width:none}
 #kvf-tabs::-webkit-scrollbar{display:none}
 #kvf-tabs button{flex:0 0 auto;background:#172438;border:1px solid #33456080;border-radius:999px;color:#a9bdd4;padding:3px 9px;font:11px inherit;cursor:pointer}
 #kvf-tabs button:hover{border-color:#5b7ba6;color:#dfeaf8}
 #kvf-tabs button.active{background:#1d4ed840;border-color:#3b82f6;color:#dbeafe;font-weight:600}
 #kvf-body{flex:1;min-height:0;overflow:auto;padding:8px 12px 12px}
 #kvf-name{display:flex;gap:6px;padding:7px 10px;border-bottom:1px solid #22304a}
 #kvf-name input{flex:1;min-width:0;background:#0d1626;border:1px solid #334560;border-radius:7px;color:#e8f0fa;padding:4px 8px;font:11px inherit}
 #kvf-name input::placeholder{color:#6f8299}
 #kvf-name button{flex:0 0 auto;background:#1d4ed840;border:1px solid #3b82f6;border-radius:7px;color:#dbeafe;padding:4px 10px;font:11px inherit;cursor:pointer}
 #kvf-name button:hover{background:#1d4ed870}
 #kvf-body h6{margin:8px 0 4px;font:600 11px system-ui;color:#8fa5bf;text-transform:uppercase;letter-spacing:.06em}
 #kvf-body ol{margin:0;padding:0;list-style:none;counter-reset:kvf}
 #kvf-body li{display:flex;gap:8px;align-items:center;padding:7px 2px;border-bottom:1px solid #22304a80;font-variant-numeric:tabular-nums}
 #kvf-body li:last-child{border-bottom:0}
 #kvf-body li .rk{flex:0 0 24px;text-align:center;color:#6f8299;font:600 12px ui-monospace,monospace}
 #kvf-body li .who-col{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
 #kvf-body li .who{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e2ecf8;font:600 12.5px system-ui,"Microsoft YaHei",sans-serif}
 #kvf-body li .sub{color:#7f93ab;font:11px ui-monospace,monospace}
 #kvf-body li .val{flex:0 0 auto;text-align:right;color:#f1f7ff;font:700 13px ui-monospace,monospace}
 #kvf-body li .val.pos{color:#54d6a0}
 #kvf-body li .val.neg{color:#ff8095}
 #kvf-body li .val.zero{color:#93a5bb;font-weight:400}
 #kvf-body li.me{background:#1d4ed81f;border-radius:6px;margin:0 -6px;padding:5px 6px}
 #kvf-body .kvf-empty{padding:14px 0;text-align:center;color:#7f8ea3;font-size:11.5px}
 #kvf-body .kvf-note{margin:8px 0 0;color:#6f8299;font-size:10.5px;line-height:1.6}
 #kvf-pill{position:fixed;right:14px;top:104px;z-index:41;display:flex;align-items:center;gap:6px;background:#1c2b44;border:1px solid #3c506b;border-radius:999px;color:#ffd9a0;padding:8px 14px;font:11.5px system-ui;cursor:pointer;box-shadow:0 8px 24px #0005}
 #kvf-pill:hover{background:#24365a}
 /* 手机端遮罩 */
 #kvf-scrim{position:fixed;inset:0;z-index:40;background:#0a0f1acc;display:none}
 #kvf-scrim.on{display:block}
 @media(max-width:767px){
  body.board-open{overflow:hidden!important}
  /* 手机端：固定高度底部抽屉，切标签绝不跳动 */
  #kv-float{
   left:0;right:0;top:auto;
   bottom:0;
   width:auto;height:68dvh;max-height:68dvh;
   border-radius:16px 16px 0 0;
   border-left:0;border-right:0;border-bottom:0;
   padding-bottom:calc(6px + env(safe-area-inset-bottom,0px));
  }
  #kvf-body{overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
  #kvf-head{position:relative}
  #kvf-head:before{content:"";position:absolute;left:50%;top:5px;width:40px;height:4px;
   margin-left:-20px;border-radius:99px;background:#5a6b85;opacity:.6}
  /* 头部与标签更大更好点 */
  #kvf-head{padding:12px 14px}
  #kvf-head b{font-size:15px}
  #kvf-head button{font-size:13px;padding:6px 12px;min-height:34px}
  #kvf-tabs{gap:7px;padding:9px 12px;
   scroll-snap-type:x proximity;
  }
  #kvf-tabs button{font-size:13px;padding:7px 13px;min-height:34px;scroll-snap-align:start}
  /* 记录行：字号放大、行高加大，便于拇指识别 */
  #kvf-body{padding:6px 14px 16px}
  #kvf-body h6{font-size:12.5px;margin:10px 0 6px}
  #kvf-body li{gap:10px;padding:10px 0;align-items:center}
  #kvf-body li .rk{flex:0 0 26px;font-size:12.5px}
  #kvf-body li .who{font-size:13.5px;white-space:normal;overflow-wrap:anywhere;line-height:1.35}
  #kvf-body li .val{font-size:14px;font-weight:700;white-space:nowrap}
  #kvf-body li.me{padding:10px 8px;margin:0 -8px;border-radius:8px}
  #kvf-body .kvf-empty{font-size:13px;padding:20px 0}
  #kvf-body .kvf-note{font-size:11.5px}
  /* 昵称输入：触控友好 */
  #kvf-name{padding:10px 12px;gap:8px}
  #kvf-name input{font-size:14px;padding:9px 11px;min-height:42px}
  #kvf-name button{font-size:13px;padding:0 16px;min-height:42px}
  /* 收起后的胶囊贴底 */
  #kvf-pill{right:10px;top:auto;bottom:calc(10px + env(safe-area-inset-bottom,0px));
   font-size:13px;padding:10px 16px}
 }
 @media(prefers-reduced-motion:reduce){#kv-float,#kvf-pill{transition:none}}
 `;
 document.head.appendChild(css);

 const host=document.getElementById('view-lobby')||document.body;

 // 身份静默生成：不展示编号、不提供重建或上传开关（上传始终开启）。

 // 排行榜浮窗
 floatEl=make('section');floatEl.id='kv-float';floatEl.setAttribute('aria-label','排行榜');
 const head=make('div');head.id='kvf-head';
 head.append(make('b','排行榜'));
 const headActs=make('div');headActs.style.cssText='display:flex;gap:6px;align-items:center';
 const refreshBtn=make('button','刷新');refreshBtn.type='button';refreshBtn.onclick=()=>show(currentBoard);
 collapseBtn=make('button','收起');collapseBtn.type='button';collapseBtn.setAttribute('aria-label','收起排行榜');
 headActs.append(refreshBtn,collapseBtn);
 head.append(headActs);floatEl.append(head);
 const nameRow=make('div');nameRow.id='kvf-name';
 const nameInput=document.createElement('input');
 nameInput.type='text';nameInput.maxLength=16;nameInput.placeholder='设置你的名称';
 nameInput.value=String(load('kline_nickname_v1','')||'');
 nameInput.setAttribute('aria-label','排行榜显示名称');
 const nameSave=make('button','保存');nameSave.type='button';
 nameSave.onclick=()=>saveNickname(nameInput.value);
 nameInput.addEventListener('keydown',e=>{if(e.key==='Enter')saveNickname(nameInput.value)});
 nameRow.append(nameInput,nameSave);floatEl.append(nameRow);
 nameEl=nameInput;
 const tabs=make('div');tabs.id='kvf-tabs';
 BOARDS.forEach(k=>{const b=make('button',BOARD_NAMES[k]);b.type='button';b.dataset.board=k;b.onclick=()=>show(k);tabs.append(b);tabEls.push(b)});
 floatEl.append(tabs);
 bodyEl=make('div');bodyEl.id='kvf-body';floatEl.append(bodyEl);
 const scrim=make('div');scrim.id='kvf-scrim';scrim.onclick=()=>setCollapsed(true);
 host.append(scrim);
 pillEl=make('button','🏆 榜单');pillEl.id='kvf-pill';pillEl.type='button';pillEl.setAttribute('aria-label','展开排行榜');
 pillEl.onclick=()=>setCollapsed(false);
 host.append(floatEl,pillEl);
 collapseBtn.onclick=()=>setCollapsed(true);
 setCollapsed(load('kline_board_collapsed_v1',window.innerWidth<1440),true);
 markTabs();
 show(currentBoard);   // 立即拉取公开榜单，不等身份
}

async function saveNickname(raw){
 const name=String(raw||'').trim();
 if(name.length<1||name.length>16){alert('名称需为 1-16 个字符');if(nameEl)nameEl.value=String(load('kline_nickname_v1','')||'');return}
 if(nameEl)nameEl.value=name;
 save('kline_nickname_v1',name);
 try{
  if(!await ensureIdentity(false))throw new Error('offline');
  await request('profile',{method:'POST',headers:headers(true),body:JSON.stringify({nickname:name})});
  show(currentBoard);
 }catch(e){/* 本地已保存，联网后自动补传 */}
}
async function pushNickname(){
 const name=String(load('kline_nickname_v1','')||'').trim();
 if(!name||!identity||!identity.token)return;
 try{await request('profile',{method:'POST',headers:headers(true),body:JSON.stringify({nickname:name})})}catch(_){}
}
function markTabs(){tabEls.forEach(b=>{const on=b.dataset.board===currentBoard;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))})}
function setCollapsed(c,skipLoad){
 if(!floatEl)return;
 const mobile=isPhone();
 floatEl.hidden=!!c;pillEl.hidden=!c;
 save('kline_board_collapsed_v1',!!c);
 const scrim=document.getElementById('kvf-scrim');
 if(scrim)scrim.classList.toggle('on',mobile&&!c);
 if(collapseBtn)collapseBtn.textContent=mobile?'关闭':'收起';
 try{document.body.classList.toggle('board-open',mobile&&!c)}catch(_){}
 syncVisibility();
 if(!c&&!skipLoad)show(currentBoard);
}
function isPhone(){return window.innerWidth<=767;}
function syncVisibility(){
 // 训练页右侧是下单栏，浮窗只在首页显示，避免遮挡。
 const inLobby=!STATE||STATE.activeView==='lobby';
 if(!floatEl||!pillEl)return;
 const showFloat=inLobby&&!floatEl.hidden;
 const showPill=inLobby&&floatEl.hidden;
 floatEl.style.display=showFloat?'flex':'none';
 pillEl.style.display=showPill?'flex':'none';
 const scrim=document.getElementById('kvf-scrim');
 if(scrim)scrim.classList.toggle('on',isPhone()&&showFloat);
 if(!inLobby)try{document.body.classList.remove('board-open')}catch(_){}
}
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&floatEl&&!floatEl.hidden)setCollapsed(true);});

function row(x,i,mode){
 const li=make('li');
 const rawId=String(x.visitorId||x.visitor_id||'');
 const rawName=String(x.name||'');
 const who=(rawName&&rawName!==rawId)?rawName:(rawId?'玩家·'+rawId.slice(-4):'匿名');
 const mine=identity&&rawId===identity.visitorId;
 if(mine)li.className='me';
 const medal=i===0?'🥇':i===1?'🥈':i===2?'🥉':String(i+1);
 li.append(make('span',medal,'rk'));
 const col=make('div',null,'who-col');
 col.append(make('span',who+(mine?' (我)':''),'who'));
 let mainTxt='',subTxt='',cls='val';
 if(mode==='normal'){
  const sc=Number(x.normScore!=null?x.normScore:x.score||0);
  const v=Number(x.averagePnlPct||0);
  mainTxt=(sc>=0?'+':'')+sc.toFixed(1)+' 分';
  cls+=sc>0?' pos':sc<0?' neg':' zero';
  subTxt=`${Number(x.rounds||0)}局 · 胜率 ${Number(x.winRate||0).toFixed(0)}% · 均 ${(v>=0?'+':'')+v.toFixed(1)}%`;
 }else{
  const score=Number(x.bestScore||0),q=Number(x.rounds||0),n=Number(x.attempts||1);
  if(x.bankrupt||score<=1){
   mainTxt='破产';cls+=' neg';
   subTxt=`止步 ${q}/${mode}局 · ${n}次`;
  }else{
   mainTxt=score.toFixed(1)+'%';
   cls+=score>=100?' pos':' neg';
   subTxt=`${q}/${mode}局 · ${n}次`;
  }
 }
 col.append(make('span',subTxt,'sub'));
 li.append(col,make('span',mainTxt,cls));
 return li;
}

async function show(mode){
 if(!bodyEl)return;
 currentBoard=BOARDS.indexOf(mode)>=0?mode:'normal';markTabs();
 if(!bodyEl.children.length)bodyEl.replaceChildren(make('div','读取中…','kvf-empty'));
 else bodyEl.style.opacity='0.5';
 try{
   if(!identity){ensureIdentity(false).catch(()=>{});}
  const url=currentBoard==='normal'?('leaderboard?mode=normal&market='+currentMarket):'leaderboard?mode=survival&length='+currentBoard;
  const lb=await request(url);
  bodyEl.style.opacity='1';
  bodyEl.replaceChildren();
  if(currentBoard==='normal'){
   const mf=make('div');mf.style.cssText='display:flex;gap:5px;margin:4px 0 8px';
   [['ALL','全部'],['CN','A股'],['US','美股'],['CRYPTO','加密']].forEach(([k,label])=>{
    const b=make('button',label);b.type='button';
    const on=currentMarket===k;
    b.style.cssText=`flex:1;padding:3px 6px;border-radius:7px;font-size:11px;cursor:pointer;border:1px solid ${on?'var(--kl-accent,#3b82f6)':'var(--kl-border,#2b3a50)'};background:${on?'color-mix(in srgb,var(--kl-accent,#3b82f6) 18%,transparent)':'var(--kl-card,#172438)'};color:${on?'var(--kl-accent,#60a5fa)':'var(--kl-muted,#9db0c8)'}`;
    b.onclick=()=>{currentMarket=k;show('normal');};
    mf.append(b);
   });
   bodyEl.append(mf);
  }
  const items=Array.isArray(lb.items)?lb.items:[];
  bodyEl.append(make('h6',BOARD_NAMES[currentBoard]));
  if(!items.length){bodyEl.append(make('div','还没有人上榜，打完一局即可占位。','kvf-empty'));}
  else{const ol=make('ol');items.slice(0,20).forEach((x,i)=>ol.append(row(x,i,currentBoard)));bodyEl.append(ol);}
  if(lb.note)bodyEl.append(make('p',lb.note,'kvf-note'));
 }catch(e){
  bodyEl.style.opacity='1';
  bodyEl.replaceChildren(make('div','排行榜读取失败，请稍后重试。','kvf-empty'));
 }
}

/* ---------------- 上报 ---------------- */
function queueRead(){const q=load(QUEUE,[]);return Array.isArray(q)?q.slice(-MAX_QUEUE):[]}
function queueWrite(q){save(QUEUE,q.slice(-MAX_QUEUE))}
function enqueue(p){
 if(optedOut)return;
 // 只拦截超出档位的重复结算；打满档位的那一轮必须上报，否则挑战永远进不了榜。
 if(p.mode==='survival'&&p.completedQuestions>p.challengeLen)return;
 if(p.mode==='survival'&&p.completedQuestions===p.challengeLen){
  const done=load('kline_challenge_reported_v1',null);
  if(done&&done.challengeId===p.challengeId&&done.roundId===p.roundId)return; // 同一轮已上报
  save('kline_challenge_reported_v1',{challengeId:p.challengeId,roundId:p.roundId});
 }
 const q=queueRead();
 if(q.some(x=>x.roundId===p.roundId))return;
 q.push(p);queueWrite(q);flush();
}
function challengeId(run){
 let saved=load('kline_survival_identity_v1',null);
 const marker=Array.isArray(run.settled)&&run.settled.length?String(run.settled[0]):null;
 if(!saved||!marker||saved.marker!==marker){saved={marker,id:uid('challenge')};save('kline_survival_identity_v1',saved)}
 return saved.id;
}
function currentPayload(){
 const s=STATE;
 const mode=globalThis.DrillExtensions&&DrillExtensions.mode?'survival':'normal';
 const initial=Number(s.initialCapital)||1,cash=Number(s.cash)||0,run=load('kline_survival_v1',{});
 const p={roundId:String(currentRound||uid('round')).slice(0,100),mode,
  market:String((s.scenario||{}).market||'US'),timeframe:String((s.scenario||{}).timeframe||'1D'),
  pnlPct:Number(((cash/initial-1)*100).toFixed(4)),
  maxDrawdownPct:Number(Math.min(100,Math.max(0,Number(s.maxDrawdownPct)||0)).toFixed(4)),
  tradeCount:Math.min(10000,Array.isArray(s.trades)?s.trades.length:0)};
 if(mode==='survival'){
  const len=Number(globalThis.DrillExtensions&&DrillExtensions.challengeLen)||10;
  p.completedQuestions=Math.min(len,Math.max(0,Number(run.questions)||0));
  p.challengeLen=len;
  p.netWorthPct=Number((cash*100).toFixed(4));
  p.challengeId=String(challengeId(run)).slice(0,100);
  if(run.bankrupt)p.bankrupt=true;
 }
 return p;
}
async function flush(){
 if(sending||optedOut)return;
 sending=true;
 try{
  if(!await ensureIdentity(false))return;
  while(!optedOut){
   const q=queueRead();
   if(!q.length)break;
   const first=q[0];
   try{
    await request('records',{method:'POST',headers:headers(true),body:JSON.stringify(first)});
    queueWrite(queueRead().filter(x=>x.roundId!==first.roundId));
    status('');
   }catch(e){status(e.unauthorized?'编号失效，暂存 '+queueRead().length+' 条待提交':'暂存 '+queueRead().length+' 条，稍后重试');break}
  }
 }finally{sending=false}
}

/* ---------------- 挂钩 ---------------- */
const rawLoad=loadDrillIntoSimulator;
loadDrillIntoSimulator=function(){const before=STATE.scenario;const r=rawLoad.apply(this,arguments);if(STATE.scenario!==before)currentRound=uid('round');return r};
const rawComplete=completeDrill;
completeDrill=function(){
 const was=STATE.isDrillFinished;
 const r=rawComplete.apply(this,arguments);
 if(!was&&STATE.isDrillFinished&&STATE.scenario){enqueue(currentPayload());currentRound=uid('round')}
 return r;
};
const rawSwitch=typeof switchView==='function'?switchView:null;
if(rawSwitch){switchView=function(){const r=rawSwitch.apply(this,arguments);syncVisibility();return r}}

mount();
optedOut=false;try{localStorage.removeItem('kline_visitor_optout_v1');}catch(_){}
paintId();
if(!optedOut)ensureIdentity(false).then(()=>{if(identity){pushNickname();flush();}});
syncVisibility();
window.addEventListener('online',flush);
globalThis.KlineVisitor={get id(){return identity&&identity.visitorId},show,refresh:()=>ensureIdentity(false),flush,get body(){return bodyEl}};
})();
