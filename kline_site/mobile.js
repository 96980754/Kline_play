/* 手机端沉浸式一屏交易驾驶舱（重做版）
 * - 训练页锁定 100dvh 一屏布局：顶栏 + OHLC条 + 弹性全高K线 + 拇指操作区，无需上下滚动
 * - 指标(VOL/MACD/RSI/ATR/BOLL)与止盈止损收纳进滑出式底部抽屉
 * - 推进大按钮支持长按连刷 + 一键快进5根
 * - 首页改为单列紧凑卡片，触控友好
 * 急救开关：?nomobile=1 关闭，?nomobile=0 恢复
 */
(function(){
'use strict';
if(window.__KlineMobile)return;window.__KlineMobile=true;

const MQ='(max-width: 1023px)';
const mq=window.matchMedia?window.matchMedia(MQ):null;
let dock=null,topBar=null,sheet=null,scrim=null,holdTimer=null;

try{
 const q=new URLSearchParams(location.search);
 const flag=q.get('nomobile');
 if(flag==='1')localStorage.setItem('kline_mobile_off','1');
 if(flag==='0')localStorage.removeItem('kline_mobile_off');
 if(localStorage.getItem('kline_mobile_off')==='1'){
  window.__KlineMobile=undefined;
  document.documentElement.classList.add('m-off');
  return;
 }
}catch(_){}

function isMobile(){return mq?mq.matches:window.innerWidth<1024}
function el(tag,text,cls){
 const n=document.createElement(tag);
 if(text!=null)n.textContent=String(text);
 if(cls)n.className=cls;
 return n;
}

const css=document.createElement('style');
css.id='kline-mobile';
css.textContent=`
/* ================= 移动端首页优化 ================= */
@media (max-width: 1023px){
  #view-lobby{padding:14px 12px 24px!important;gap:14px!important}
  #view-lobby>header{padding-bottom:12px!important;gap:8px!important}
  .kui-lobby-card{grid-template-columns:1fr!important;gap:14px!important;padding:16px!important}
  .kui-lobby-card .kui-hero{padding-bottom:12px!important}
  .kui-hero h1{font-size:22px!important;margin:4px 0 6px!important}
  .kui-hero p{font-size:13px!important;line-height:1.55!important}
  #btn-start-drill{min-height:52px!important;font-size:16px!important;border-radius:14px!important}
}

/* ================= 移动端一屏驾驶舱 ================= */
#m-topbar,#m-dock,#m-sheet,#m-scrim{display:none}

@media (max-width: 1023px){
  body.m-cockpit{
    overflow:hidden!important;
    height:100dvh!important;
    max-height:100dvh!important;
    padding-bottom:0!important;
  }
  body.m-cockpit #view-simulator{
    display:flex!important;
    flex-direction:column!important;
    height:100dvh!important;
    min-height:100dvh!important;
    max-height:100dvh!important;
    overflow:hidden!important;
    padding-bottom:0!important;
  }
  /* 隐藏原PC顶栏、侧栏、桌面扩展面板、原底部控制条，改由移动端驾驶舱接管 */
  body.m-cockpit #view-simulator > header,
  body.m-cockpit #view-simulator > .flex-1 > aside,
  body.m-cockpit #view-simulator > .flex-1 > section > .drill-ext,
  body.m-cockpit #view-simulator > .flex-1 > section > div:last-child{
    display:none!important;
  }
  body.m-cockpit #view-simulator > .flex-1{
    flex:1 1 auto!important;
    min-height:0!important;
    display:flex!important;
    flex-direction:column!important;
    overflow:hidden!important;
  }
  body.m-cockpit #view-simulator > .flex-1 > section{
    flex:1 1 auto!important;
    min-height:0!important;
    display:flex!important;
    flex-direction:column!important;
    overflow:hidden!important;
  }
  /* OHLC 紧凑单行条 */
  body.m-cockpit #view-simulator > .flex-1 > section > div:first-child{
    flex:0 0 auto!important;
    flex-wrap:nowrap!important;
    overflow-x:auto!important;
    overflow-y:hidden!important;
    white-space:nowrap!important;
    scrollbar-width:none;
    -webkit-overflow-scrolling:touch;
    padding:4px 10px!important;
    min-height:28px!important;
    border-bottom:1px solid var(--kl-border,#26344c)!important;
  }
  body.m-cockpit #view-simulator > .flex-1 > section > div:first-child::-webkit-scrollbar{display:none}
  body.m-cockpit #view-simulator > .flex-1 > section > div:first-child > div{flex-wrap:nowrap!important;flex:0 0 auto!important;gap:8px!important}
  body.m-cockpit #view-simulator > .flex-1 > section > div:first-child span{font-size:11.5px!important}

  /* K 线主图自动占满剩余全部高度 */
  body.m-cockpit #chart-container{
    flex:1 1 auto!important;
    height:auto!important;
    min-height:180px!important;
    max-height:none!important;
    border-top:0!important;
  }

  /* 顶部精简栏 */
  body.m-cockpit #m-topbar{
    display:flex;align-items:center;gap:8px;flex:0 0 auto;
    padding:6px 10px;
    background:var(--kl-panel,#101827);
    border-bottom:1px solid var(--kl-border,#26344c);
    font:13px/1.2 system-ui,"Microsoft YaHei",sans-serif;
    color:var(--kl-text,#e9f1fb);
  }
  #m-topbar .mt-btn{
    display:inline-flex;align-items:center;justify-content:center;gap:4px;
    min-height:34px;min-width:34px;padding:0 10px;border-radius:9px;
    background:var(--kl-card,#172438);border:1px solid var(--kl-border,#26344c);
    color:var(--kl-text,#e9f1fb);font:600 12.5px inherit;cursor:pointer;flex:0 0 auto;
  }
  #m-topbar .mt-btn.on{border-color:var(--kl-accent,#60a5fa);color:var(--kl-accent,#60a5fa)}
  #m-topbar .mt-mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
  #m-topbar .mt-stats{display:flex;align-items:center;justify-content:space-between;gap:6px;font-variant-numeric:tabular-nums}
  #m-topbar .mt-prog{font-size:11.5px;color:var(--kl-muted,#9db0c8)}
  #m-topbar .mt-roi{font-size:13.5px;font-weight:700}
  #m-topbar .mt-roi.up{color:#ef6479}
  #m-topbar .mt-roi.dn{color:#34d399}
  #m-topbar .mt-bar{height:3px;border-radius:99px;background:var(--kl-border,#26344c);overflow:hidden}
  #m-topbar .mt-bar>i{display:block;height:100%;background:linear-gradient(90deg,#3b82f6,#22d3ee);width:0%;transition:width .15s}

  /* 底部拇指操作区 */
  body.m-cockpit #m-dock{
    display:flex;flex-direction:column;gap:7px;flex:0 0 auto;
    padding:8px 10px calc(8px + env(safe-area-inset-bottom,0px));
    background:var(--kl-panel,#101827);
    border-top:1px solid var(--kl-border,#26344c);
    font:13px/1.2 system-ui,"Microsoft YaHei",sans-serif;
    user-select:none;-webkit-user-select:none;
  }
  #m-dock .md-strip{
    display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;
    -webkit-overflow-scrolling:touch;
  }
  #m-dock .md-strip::-webkit-scrollbar{display:none}
  #m-dock .md-pill{
    flex:0 0 auto;min-height:30px;padding:0 9px;border-radius:8px;
    background:var(--kl-card,#172438);border:1px solid var(--kl-border,#26344c);
    color:var(--kl-muted,#9db0c8);font:600 12px inherit;cursor:pointer;
  }
  #m-dock .md-pill.on{
    border-color:var(--kl-accent,#60a5fa);color:var(--kl-accent,#60a5fa);
    background:color-mix(in srgb,var(--kl-accent,#60a5fa) 14%,transparent);
  }
  #m-dock .md-pos{
    margin-left:auto;flex:0 0 auto;font-size:12px;font-weight:600;
    color:var(--kl-text,#e9f1fb);font-variant-numeric:tabular-nums;white-space:nowrap;
  }
  #m-dock .md-row{display:grid;gap:7px}
  #m-dock .md-row.trade{grid-template-columns:1.15fr 1.15fr .75fr .85fr}
  #m-dock .md-row.step{grid-template-columns:2fr 1fr}
  #m-dock .md-btn{
    min-height:46px;border-radius:12px;border:1px solid var(--kl-border,#26344c);
    background:var(--kl-card,#172438);color:var(--kl-text,#e9f1fb);
    font:700 14.5px system-ui,"Microsoft YaHei",sans-serif;cursor:pointer;
    touch-action:manipulation;
  }
  #m-dock .md-btn:active{transform:scale(.97)}
  #m-dock .md-btn:disabled{opacity:.38}
  #m-dock .md-long{background:#e5484d;border-color:#e5484d;color:#fff}
  #m-dock .md-short{background:#12a06a;border-color:#12a06a;color:#fff}
  #m-dock .md-flat{font-size:13.5px}
  #m-dock .md-flat.hot{border-color:#f59e0b;color:#fbbf24}
  #m-dock .md-next{background:linear-gradient(100deg,#2563eb,#4f46e5);border-color:transparent;color:#fff;font-size:15.5px}
  #m-dock .md-jump{font-size:13.5px;color:var(--kl-accent,#60a5fa);border-color:color-mix(in srgb,var(--kl-accent,#60a5fa) 45%,var(--kl-border,#26344c))}

  /* 抽屉遮罩与指标/风控底栏抽屉 */
  #m-scrim.on{display:block;position:fixed;inset:0;z-index:60;background:#0008;backdrop-filter:blur(2px)}
  #m-sheet.on{
    display:flex;flex-direction:column;gap:12px;
    position:fixed;left:0;right:0;bottom:0;z-index:61;
    max-height:76dvh;overflow-y:auto;
    padding:14px 14px calc(18px + env(safe-area-inset-bottom,0px));
    background:var(--kl-panel,#101827);
    border-top:1px solid var(--kl-border,#26344c);
    border-radius:18px 18px 0 0;
    color:var(--kl-text,#e9f1fb);
    font:13.5px/1.45 system-ui,"Microsoft YaHei",sans-serif;
    box-shadow:0 -12px 36px #0007;
  }
  #m-sheet .ms-head{display:flex;align-items:center;justify-content:space-between}
  #m-sheet .ms-head b{font-size:15px}
  #m-sheet .ms-close{
    min-height:34px;padding:0 12px;border-radius:8px;
    background:var(--kl-card,#172438);border:1px solid var(--kl-border,#26344c);
    color:var(--kl-muted,#9db0c8);font:600 13px inherit;cursor:pointer;
  }
  #m-sheet .ms-sec{display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--kl-border,#26344c)}
  #m-sheet .ms-label{font-size:12px;color:var(--kl-muted,#9db0c8);font-weight:600}
  #m-sheet .ms-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
  #m-sheet .ms-chip{
    min-height:40px;border-radius:10px;border:1px solid var(--kl-border,#26344c);
    background:var(--kl-card,#172438);color:var(--kl-text,#e9f1fb);
    font:600 13px inherit;cursor:pointer;
  }
  #m-sheet .ms-chip.on{border-color:var(--kl-accent,#60a5fa);color:var(--kl-accent,#60a5fa);background:color-mix(in srgb,var(--kl-accent,#60a5fa) 15%,transparent)}
  #m-sheet .ms-status{font-size:12.5px;color:var(--kl-muted,#9db0c8);background:var(--kl-bg,#080d17);padding:8px 10px;border-radius:10px;border:1px solid var(--kl-border,#26344c)}
}
`;
document.head.appendChild(css);

function stopHold(){
 if(holdTimer){clearInterval(holdTimer);holdTimer=null;}
}

function buildTopBar(){
 if(topBar)return topBar;
 topBar=el('div',null,null);topBar.id='m-topbar';
 const back=el('button','←','mt-btn');back.type='button';back.setAttribute('aria-label','返回大厅');
 back.onclick=()=>{if(typeof exitToLobby==='function')exitToLobby();};

 const mid=el('div',null,'mt-mid');
 const stats=el('div',null,'mt-stats');
 const prog=el('span','0/40','mt-prog');
 const roi=el('span','+0.00%','mt-roi');
 stats.append(prog,roi);
 const bar=el('div',null,'mt-bar');
 const fill=el('i');bar.append(fill);
 mid.append(stats,bar);

 const indBtn=el('button','指标/风控','mt-btn');indBtn.type='button';
 indBtn.onclick=()=>toggleSheet(true);

 const finishBtn=el('button','交卷','mt-btn');finishBtn.type='button';
 finishBtn.onclick=()=>{if(typeof completeDrill==='function')completeDrill();};

 topBar.append(back,mid,indBtn,finishBtn);
 topBar._prog=prog;topBar._roi=roi;topBar._fill=fill;topBar._indBtn=indBtn;topBar._finishBtn=finishBtn;
 const sim=document.getElementById('view-simulator');
 if(sim)sim.insertBefore(topBar,sim.firstChild);
 return topBar;
}

function buildDock(){
 if(dock)return dock;
 dock=el('div',null,null);dock.id='m-dock';

 // 第1行：仓位 + 杠杆 + 持仓状态
 const strip=el('div',null,'md-strip');
 const pctWrap=el('div',null,'md-strip');
 [['25%',0.25],['50%',0.5],['100%',1]].forEach(([txt,v])=>{
  const b=el('button',txt,'md-pill m-pct');b.type='button';b.dataset.v=String(v);
  b.onclick=()=>{if(typeof setSizePct==='function')setSizePct(v);sync();};
  pctWrap.append(b);
 });
 const levWrap=el('div',null,'md-strip');
 const autoBtn=el('button','自动','md-pill');autoBtn.type='button';
 autoBtn.onclick=()=>{if(typeof toggleAutoPlay==='function')toggleAutoPlay();sync();};
 const posTxt=el('span','空仓','md-pos');
 strip.append(pctWrap,levWrap,autoBtn,posTxt);
 dock.append(strip);

 // 第2行：做多 / 做空 / 平半 / 全平
 const tradeRow=el('div',null,'md-row trade');
 const buy=el('button','做多','md-btn md-long');
 const sell=el('button','做空','md-btn md-short');
 const half=el('button','平半','md-btn md-flat');
 const flat=el('button','全平','md-btn md-flat');
 [buy,sell,half,flat].forEach(b=>b.type='button');
 buy.onclick=()=>{if(typeof executeTrade==='function'){executeTrade('LONG');sync();}};
 sell.onclick=()=>{if(typeof executeTrade==='function'){executeTrade('SHORT');sync();}};
 half.onclick=()=>{if(typeof closePosition==='function'){closePosition(false,0.5);sync();}};
 flat.onclick=()=>{if(typeof closePosition==='function'){closePosition(false,1);sync();}};
 tradeRow.append(buy,sell,half,flat);
 dock.append(tradeRow);

 // 第3行：超大「下一根 →」（支持长按连刷） + 「快进 5」
 const stepRow=el('div',null,'md-row step');
 const nextBtn=el('button','下一根 →','md-btn md-next');nextBtn.type='button';
 const jumpBtn=el('button','快进 5','md-btn md-jump');jumpBtn.type='button';

 let longPressed=false;
 nextBtn.addEventListener('pointerdown',()=>{
  longPressed=false;
  stopHold();
  holdTimer=setTimeout(()=>{
   longPressed=true;
   holdTimer=setInterval(()=>{
    if(!STATE||STATE.isDrillFinished){stopHold();return;}
    if(typeof stepForward==='function')stepForward(1);
    sync();
   },140);
  },320);
 });
 const endHold=()=>{stopHold();};
 nextBtn.addEventListener('pointerup',endHold);
 nextBtn.addEventListener('pointercancel',endHold);
 nextBtn.addEventListener('pointerleave',endHold);
 nextBtn.onclick=()=>{
  if(longPressed){longPressed=false;return;}
  if(typeof stepForward==='function'){stepForward(1);sync();}
 };
 jumpBtn.onclick=()=>{if(typeof stepForward==='function'){stepForward(5);sync();}};
 stepRow.append(nextBtn,jumpBtn);
 dock.append(stepRow);

 dock._lev=levWrap;dock._auto=autoBtn;dock._pos=posTxt;
 dock._buy=buy;dock._sell=sell;dock._half=half;dock._flat=flat;
 dock._next=nextBtn;dock._jump=jumpBtn;

 const sim=document.getElementById('view-simulator');
 if(sim)sim.appendChild(dock);
 return dock;
}

function buildSheet(){
 if(sheet)return sheet;
 scrim=el('div',null,null);scrim.id='m-scrim';
 scrim.onclick=()=>toggleSheet(false);
 sheet=el('div',null,null);sheet.id='m-sheet';

 const head=el('div',null,'ms-head');
 head.append(el('b','指标与风控'));
 const close=el('button','完成','ms-close');close.type='button';
 close.onclick=()=>toggleSheet(false);
 head.append(close);
 sheet.append(head);

 // 副图指标
 const s1=el('div',null,'ms-sec');
 s1.append(el('div','副图指标','ms-label'));
 const g1=el('div',null,'ms-grid');
 ['VOL','MACD','RSI','ATR'].forEach(k=>{
  const b=el('button',k,'ms-chip');b.type='button';b.dataset.ind=k;
  b.onclick=()=>{
   const sel=document.getElementById('ext-ind');
   if(sel){sel.value=k;sel.dispatchEvent(new Event('change'));}
   syncSheet();
  };
  g1.append(b);
 });
 s1.append(g1);
 const bollBtn=el('button','主图 BOLL 布林带：关','ms-chip');bollBtn.type='button';
 bollBtn.onclick=()=>{
  const cb=document.getElementById('ext-boll');
  if(cb){cb.checked=!cb.checked;cb.dispatchEvent(new Event('change'));}
  syncSheet();
 };
 s1.append(bollBtn);
 sheet.append(s1);

 // 快捷止盈止损
 const s2=el('div',null,'ms-sec');
 s2.append(el('div','快捷止盈 / 止损（针对当前持仓）','ms-label'));
 const g2=el('div',null,'ms-grid');
 [['止盈+3%','tp',3],['止盈+6%','tp',6],['止损-2%','sl',2],['止损-4%','sl',4]].forEach(([txt,kind,val])=>{
  const b=el('button',txt,'ms-chip');b.type='button';
  b.onclick=()=>{
   if(!STATE||!STATE.position||STATE.isDrillFinished){
    if(typeof showToast==='function')showToast('请先开仓再设置止盈止损','warning');
    return;
   }
   const cur=typeof getCurrentPrice==='function'?getCurrentPrice():0;
   const isLong=STATE.position.direction==='LONG';
   const p=val/100;
   const tpEl=document.getElementById('ext-tp'),slEl=document.getElementById('ext-sl');
   if(kind==='tp'&&tpEl)tpEl.value=(cur*(isLong?1+p:1-p)).toFixed(4);
   if(kind==='sl'&&slEl)slEl.value=(cur*(isLong?1-p:1+p)).toFixed(4);
   const applyBtn=document.getElementById('ext-protect');
   if(applyBtn)applyBtn.click();
   syncSheet();
  };
  g2.append(b);
 });
 s2.append(g2);
 const cancelProtect=el('button','取消持仓保护','ms-chip');cancelProtect.type='button';
 cancelProtect.onclick=()=>{
  const c=document.getElementById('ext-cancel');
  if(c)c.click();
  syncSheet();
 };
 const protectStat=el('div','未设置持仓保护','ms-status');
 s2.append(protectStat,cancelProtect);
 sheet.append(s2);

 sheet._boll=bollBtn;sheet._pstat=protectStat;
 document.body.append(scrim,sheet);
 return sheet;
}

function toggleSheet(open){
 buildSheet();
 scrim.classList.toggle('on',!!open);
 sheet.classList.toggle('on',!!open);
 if(open)syncSheet();
}

function syncSheet(){
 if(!sheet)return;
 const sel=document.getElementById('ext-ind');
 const cur=sel?sel.value:'VOL';
 sheet.querySelectorAll('[data-ind]').forEach(b=>b.classList.toggle('on',b.dataset.ind===cur));
 const cb=document.getElementById('ext-boll');
 const on=!!(cb&&cb.checked);
 sheet._boll.classList.toggle('on',on);
 sheet._boll.textContent='主图 BOLL 布林带：'+(on?'开':'关');
 const ord=document.getElementById('ext-order');
 sheet._pstat.textContent=ord?ord.textContent:'未设置持仓保护';
}

function sync(){
 if(!dock||!topBar||!STATE)return;
 // 顶栏进度与收益
 const step=Number(STATE.currentStep)||0,tot=Number(STATE.futureTotal)||40;
 topBar._prog.textContent=`${step}/${tot}`;
 topBar._fill.style.width=Math.min(100,tot?step/tot*100:0)+'%';
 const init=Number(STATE.initialCapital)||1;
 const eq=typeof calculateEquity==='function'?calculateEquity():(Number(STATE.cash)||init);
 const roi=(eq/init-1)*100;
 topBar._roi.textContent=(roi>=0?'+':'')+roi.toFixed(2)+'%';
 topBar._roi.className='mt-roi '+(roi>0.005?'up':roi<-0.005?'dn':'');

 // 仓位选中态
 const sizeNow=Number(STATE.orderSizePct)||0.5;
 dock.querySelectorAll('.m-pct').forEach(b=>{
  b.classList.toggle('on',Math.abs(Number(b.dataset.v)-sizeNow)<0.01);
 });

 // 杠杆（非 A 股）
 const market=STATE.scenario&&STATE.scenario.market;
 const rule=(typeof MARKET_RULES==='object'&&MARKET_RULES)?MARKET_RULES[market]:null;
 const levs=rule&&Array.isArray(rule.leverages)?rule.leverages:[1];
 const key=market+':'+levs.join(',');
 if(dock._levKey!==key){
  dock._levKey=key;
  dock._lev.replaceChildren();
  if(levs.length>1){
   levs.forEach(lv=>{
    const b=el('button',lv+'x','md-pill m-lev');b.type='button';b.dataset.lev=String(lv);
    b.onclick=()=>{if(typeof setLeverage==='function'){setLeverage(lv);sync();}};
    dock._lev.append(b);
   });
  }
 }
 const nowLev=Number(STATE.leverage)||1;
 dock._lev.querySelectorAll('.m-lev').forEach(b=>b.classList.toggle('on',Number(b.dataset.lev)===nowLev));

 // 自动播放状态
 dock._auto.classList.toggle('on',!!STATE.autoPlayTimer);
 dock._auto.textContent=STATE.autoPlayTimer?'暂停':'自动';

 // 持仓状态与按钮可用性
 const pos=STATE.position;
 const over=!!STATE.isDrillFinished;
 const cn=market==='CN';
 if(pos){
  const cur=typeof getCurrentPrice==='function'?getCurrentPrice():pos.entryPrice;
  const p=pos.entryPrice?((pos.direction==='LONG'?cur-pos.entryPrice:pos.entryPrice-cur)/pos.entryPrice*100):0;
  dock._pos.textContent=(pos.direction==='LONG'?'多 ':'空 ')+(p>=0?'+':'')+p.toFixed(1)+'%';
  dock._half.disabled=over;dock._flat.disabled=over;
  dock._flat.classList.add('hot');
 }else{
  dock._pos.textContent='空仓';
  dock._half.disabled=true;dock._flat.disabled=true;
  dock._flat.classList.remove('hot');
 }
 dock._buy.disabled=over;
 dock._sell.disabled=cn||over;
 dock._sell.textContent=cn?'A股禁空':'做空';
 dock._next.disabled=over;
 dock._jump.disabled=over;
 topBar._finishBtn.disabled=over;
}

function apply(){
 const on=isMobile()&&STATE&&STATE.activeView==='simulator';
 document.body.classList.toggle('m-cockpit',!!on);
 if(!on){
  stopHold();
  if(sheet)toggleSheet(false);
  return;
 }
 buildTopBar();buildDock();
 sync();
 if(typeof resizeCanvas==='function')requestAnimationFrame(()=>resizeCanvas());
}

function watch(){
 ['executeTrade','closePosition','stepForward','setSizePct','setLeverage','loadDrillIntoSimulator','completeDrill','updateAccountUI'].forEach(fn=>{
  const orig=window[fn];
  if(typeof orig!=='function'||orig.__mbWrapped)return;
  const w=function(){const r=orig.apply(this,arguments);sync();return r;};
  w.__mbWrapped=true;
  try{window[fn]=w;}catch(_){}
 });
 const rawSwitch=window.switchView;
 if(typeof rawSwitch==='function'&&!rawSwitch.__mbWrapped){
  const w=function(){const r=rawSwitch.apply(this,arguments);setTimeout(apply,0);return r;};
  w.__mbWrapped=true;
  try{window.switchView=w;}catch(_){}
 }
}

function boot(){
 watch();apply();
 if(mq&&mq.addEventListener)mq.addEventListener('change',apply);
 window.addEventListener('resize',apply);
 window.addEventListener('blur',stopHold);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();

globalThis.KlineMobile={get active(){return document.body.classList.contains('m-cockpit')},refresh:sync,apply,sync};
})();
