/* 交易员评级 S/A/B/C/D + 复盘三线净值对比
 * 纯前端，复用 STATE.trades / DrillExtensions.stats，不改数据接口。
 */
(function(){
'use strict';
if(window.__KlineReview)return;window.__KlineReview=true;

const GRADES={
 S:{label:'S 职业级',color:'#22d3ee',desc:'正收益 + 浮亏受控 + 盈亏比优秀'},
 A:{label:'A 稳健',color:'#34d399',desc:'正收益且回撤在可接受区间'},
 B:{label:'B 及格',color:'#fbbf24',desc:'盈利但过程存在瑕疵'},
 C:{label:'C 幸存者',color:'#fb923c',desc:'靠回抽侥幸盈利，风控违规'},
 D:{label:'D 待改进',color:'#f87171',desc:'亏损或纪律缺失'}
};

let equityCurve=[];      // 你的每根净值（相对起点 100）
let startCapital=1;

function pct(v){ return (v>=0?'+':'')+v.toFixed(2)+'%'; }

function stats(){
 try{ return (globalThis.DrillExtensions&&DrillExtensions.stats)||{}; }catch(_){ return {}; }
}

function tradeStats(){
 const closes=(STATE.trades||[]).filter(t=>t.type==='CLOSE'&&Number.isFinite(t.pnlPct));
 let win=0,loss=0,wins=0,losses=0;
 for(const t of closes){
  if(t.pnlPct>0){win+=t.pnlPct;wins++;}
  else if(t.pnlPct<0){loss+=Math.abs(t.pnlPct);losses++;}
 }
 const pf=loss>0?win/loss:(win>0?99:0);
 const total=wins+losses;
 return {count:closes.length,wins,losses,pf,winRate:total?wins/total*100:0};
}

/* 评级：收益 / MAE / 盈亏比 / 硬止损 / 空仓纪律 */
function rate(round){
 const s=stats();
 const rawMae=Number.isFinite(s.mae)?s.mae:0;
 const dd=-Math.abs(Number(STATE.maxDrawdownPct)||0);
 const risk=Math.min(rawMae,dd);
 const ts=tradeStats();
 const pnl=round.pnlPct;
 const empty=ts.count===0;
 const hardStop=!!s.hardStop;
 const regime=round.regime||'';

 if(empty){
  if(regime==='flat'||regime==='chop')return {grade:'A',reason:'震荡/低波局空仓，守住了手'};
  return {grade:'D',reason:'趋势行情全程空仓，错过主升/主跌'};
 }
 if(hardStop)return {grade:'D',reason:'触发硬止损，单笔风险超限'};
 const pfTxt=ts.pf>=50?'50+':ts.pf.toFixed(2);
 if(pnl>0){
  if(risk>-5&&ts.pf>=2&&ts.winRate>=40)return {grade:'S',reason:`回撤仅 ${pct(risk)}，盈亏比 ${pfTxt}`};
  if(risk>-12)return {grade:'A',reason:`回撤 ${pct(risk)} 可控，盈利稳定`};
  if(risk>-20)return {grade:'B',reason:`盈利但过程回撤达 ${pct(risk)}，风控偏松`};
  return {grade:'C',reason:`中途回撤 ${pct(risk)} 过大，靠反弹盈利`};
 }
 if(risk>-8&&ts.pf>=1)return {grade:'C',reason:`小幅亏损 ${pct(pnl)}，但回撤受控`};
 return {grade:'D',reason:`亏损 ${pct(pnl)}，最大回撤 ${pct(risk)}`};
}

/* ---------- 三线净值 ---------- */
function rebuildCurves(){
 const c=STATE.candles||[];
 const w=(STATE.warmupCount||0)+(STATE.initialVisible||0);
 if(c.length<=w+1)return null;
 const base=c[w].close||1;
 const bh=[],opt=[];
 let optAcc=100;
 for(let i=w;i<c.length;i++){
  bh.push(c[i].close/base*100);
  if(i>w){
   const r=c[i].close/c[i-1].close-1;
   optAcc*=1+Math.abs(r);          // 理论最优：每根都做对方向
  }
  opt.push(optAcc);
 }
 return {bh,opt,len:c.length-w};
}

function draw(curves,you){
 const cv=document.getElementById('kv-review-curves');
 if(!cv||!curves)return;
 const dpr=Math.min(window.devicePixelRatio||1,2);
 const w=cv.clientWidth||520,h=cv.clientHeight||150;
 cv.width=w*dpr;cv.height=h*dpr;
 const x=cv.getContext('2d');
 x.setTransform(dpr,0,0,dpr,0,0);
 x.clearRect(0,0,w,h);

 const all=[...curves.bh,...curves.opt,...(you.length?you:[100])];
 const lo=Math.min(...all),hi=Math.max(...all);
 const pad=10,span=hi-lo||1;
 const px=i=>pad+i*(w-pad*2)/Math.max(1,curves.len-1);
 const py=v=>h-pad-(v-lo)/span*(h-pad*2);

 const line=(arr,color,width)=>{
  if(!arr.length)return;
  x.strokeStyle=color;x.lineWidth=width;x.beginPath();
  arr.forEach((v,i)=>{ i?x.lineTo(px(i),py(v)):x.moveTo(px(i),py(v)); });
  x.stroke();
 };
 // 100% 基准线
 x.strokeStyle='rgba(148,163,184,.35)';x.lineWidth=1;x.setLineDash([4,4]);
 x.beginPath();x.moveTo(pad,py(100));x.lineTo(w-pad,py(100));x.stroke();x.setLineDash([]);

 line(curves.bh,'#64748b',1.5);
 line(curves.opt,'#475569',1.5);
 line(you,'#22d3ee',2.2);

 const muted=getComputedStyle(document.documentElement).getPropertyValue('--kl-chart-muted').trim()||'#94a3b8';
 x.font='10px ui-monospace,monospace';
 x.fillStyle=muted;
 x.fillText('灰=死拿做多  暗灰=理论最优  青=你（实时净值）',pad,12);
}

/* ---------- 注入 UI ---------- */
function inject(){
 const body=document.getElementById('modal-analysis-text');
 if(!body)return null;
 let box=document.getElementById('kv-review-box');
 if(box)return box;
 box=document.createElement('div');
 box.id='kv-review-box';
 box.className='space-y-3';
 box.innerHTML=`
  <div class="flex items-center gap-3 bg-terminal-bg border border-terminal-border rounded-xl p-3">
   <div id="kv-grade" class="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center font-mono font-black text-xl border">--</div>
   <div class="min-w-0 flex-1">
    <div id="kv-grade-label" class="text-sm font-bold" style="color:var(--kl-text,#e2e8f0)">评级计算中</div>
    <div id="kv-grade-reason" class="text-[11px] text-terminal-muted leading-snug">--</div>
   </div>
   <div class="text-right shrink-0">
    <div class="text-[11px] text-terminal-muted">盈亏比 / 胜率</div>
    <div id="kv-pf" class="text-sm font-bold font-mono tabular-nums" style="color:var(--kl-text,#e2e8f0)">--</div>
   </div>
  </div>
  <div class="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-terminal-muted bg-terminal-bg border border-terminal-border rounded-xl px-3 py-2">
   <span id="kv-trade-summary" class="truncate"></span>
   <button type="button" id="kv-copy-report" class="px-2.5 py-1 rounded-lg border border-terminal-border bg-terminal-card text-xs font-sans font-semibold shrink-0" style="color:var(--kl-accent,#60a5fa)">复制战报</button>
  </div>
  <div class="bg-terminal-bg border border-terminal-border rounded-xl p-2">
   <canvas id="kv-review-curves" style="width:100%;height:135px;display:block"></canvas>
  </div>`;
 const analysisWrap=body.parentNode;
 if(analysisWrap&&analysisWrap.parentNode){
  analysisWrap.parentNode.insertBefore(box,analysisWrap);
 }else{
  body.parentNode.insertBefore(box,body);
 }
 return box;
}

function render(){
 const box=inject();
 if(!box)return;
 const s=stats();
 const initial=STATE.initialCapital||1;
 const pnl=(STATE.cash-initial)/Math.max(initial,1e-8)*100;
 const regime=(window.__lastSliceMeta&&window.__lastSliceMeta.regime)||'';
 const r=rate({pnlPct:pnl,regime});
 const g=GRADES[r.grade];

 const badge=document.getElementById('kv-grade');
 if(badge){
  badge.textContent=r.grade;
  badge.style.color=g.color;
  badge.style.borderColor=g.color;
  badge.style.background=g.color+'1a';
 }
 const label=document.getElementById('kv-grade-label');
 if(label)label.textContent=g.label;
 const reason=document.getElementById('kv-grade-reason');
 if(reason)reason.textContent=r.reason;

 const ts=tradeStats();
 const pf=document.getElementById('kv-pf');
 const pfDisp=ts.pf>=50?'50+':ts.pf.toFixed(2);
 if(pf)pf.textContent=ts.count?(pfDisp+' · '+ts.winRate.toFixed(0)+'%'):'—';
 const sumEl=document.getElementById('kv-trade-summary');
 if(sumEl){
  const maeStr=Number.isFinite(s.mae)?pct(s.mae):'—';
  const mfeStr=Number.isFinite(s.mfe)?pct(s.mfe):'—';
  sumEl.textContent=`平仓 ${ts.count} 笔（胜 ${ts.wins}/负 ${ts.losses}） · MAE ${maeStr} · MFE ${mfeStr}`;
 }
 const copyBtn=document.getElementById('kv-copy-report');
 if(copyBtn){
  copyBtn.onclick=()=>{
   const asset=(STATE.scenario&&STATE.scenario.revealAsset)||'未知标的';
   const txt=`【裸K训练场】 评级 ${r.grade}（${g.label}）\n收益 ${pct(pnl)} | 胜率 ${ts.count?ts.winRate.toFixed(0)+'%':'—'} | 盈亏比 ${ts.count?pfDisp:'—'}\n真实行情：${asset}\nhttps://asapqd.online/kline/`;
   if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(()=>{copyBtn.textContent='已复制';setTimeout(()=>copyBtn.textContent='复制战报',1500);}).catch(()=>{});
   }
  };
 }

 const curves=rebuildCurves();
 if(curves){
  const you=equityCurve.length>1?equityCurve.slice(-curves.len):[];
  draw(curves,you);
 }
}

/* ---------- 采集净值曲线 ---------- */
function capture(){
 if(!STATE.candles||!STATE.candles.length)return;
 const base=STATE.initialCapital||1;
 const eq=typeof calculateEquity==='function'?calculateEquity():STATE.cash;
 equityCurve.push(eq/base*100);
}

function reset(){
 equityCurve=[100];
 startCapital=STATE.initialCapital||1;
}

/* 包装：每次推进与切题时记录净值 */
const rawStep=window.stepForward;
if(typeof rawStep==='function'){
 window.stepForward=function(){
  const r=rawStep.apply(this,arguments);
  try{capture()}catch(_){}
  return r;
 };
}
const rawLoad=window.loadDrillIntoSimulator;
if(typeof rawLoad==='function'){
 window.loadDrillIntoSimulator=function(payload){
  try{
   const meta=payload&&payload.sliceMeta;
   if(meta)window.__lastSliceMeta=meta;
  }catch(_){}
  const r=rawLoad.apply(this,arguments);
  try{reset()}catch(_){}
  return r;
 };
}

/* 复盘弹窗打开时渲染（completeDrill 之后） */
const rawComplete=window.completeDrill;
if(typeof rawComplete==='function'){
 window.completeDrill=function(){
  const r=rawComplete.apply(this,arguments);
  setTimeout(()=>{try{render()}catch(_){}},60);
  return r;
 };
}

globalThis.KlineReview={render,rate,rebuildCurves,GRADES};
})();
