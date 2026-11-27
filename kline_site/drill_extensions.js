/* Classic script; load AFTER the original inline script and drill_engine.js. */
(function(){'use strict';
const E=globalThis.DrillEngine;if(!E||typeof STATE==='undefined')throw Error('DrillEngine/STATE missing');
const KEY='kline_survival_v1',BASE=Number(STATE.initialCapital)||1;
let mode=false,run=null,roundId=null,settled=false,levels=null,fillOverride=null,loadingNext=false,challengeLen=10;
let excursion=null,excursionMax=null,roundMae=null,roundMfe=null,luckyTrades=0,hardStopHit=false;   // excursion: 当前持仓偏移; roundMae/roundMfe: 整局最值
const MAE_LIMIT=-8;                // 浮亏刺穿 -8% 视为应被风控止损
const read=()=>{try{const x=JSON.parse(localStorage.getItem(KEY));return x&&Number.isFinite(x.cash)&&x.cash>=0&&Number.isInteger(x.questions)&&Array.isArray(x.curve)&&x.curve.every(Number.isFinite)&&Array.isArray(x.settled)?x:null;}catch(_){return null;}};
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(run));}catch(_){showToast('浏览器禁止本地保存，本次挑战无法持久化','warning');}};
const style=document.createElement('style');style.textContent=`
.drill-ext{
  background:var(--kl-panel,#101827)!important;border:0!important;border-bottom:1px solid var(--kl-border,#26344c)!important;
  border-radius:0!important;box-shadow:none!important;margin:0!important;padding:6px 12px!important;
  color:var(--kl-text,#e2e8f0);font:12px/1.3 system-ui,"Microsoft YaHei",sans-serif;
}
.drill-ext *{box-sizing:border-box}
.drill-ext .ext-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.drill-ext .ext-seg{display:inline-flex;background:var(--kl-bg,#0b0e14);border:1px solid var(--kl-border,#26344c);border-radius:8px;padding:2px;gap:2px}
.drill-ext .ext-seg button{
  background:transparent!important;border:0!important;border-radius:6px!important;
  color:var(--kl-muted,#9db0c8)!important;padding:4px 10px!important;min-height:26px!important;
  font:600 12px ui-monospace,monospace!important;cursor:pointer;transition:all .12s;
}
.drill-ext .ext-seg button:hover{color:var(--kl-text,#fff)!important}
.drill-ext .ext-seg button.on{background:var(--kl-accent,#2563eb)!important;color:#fff!important}
.drill-ext .ext-sep{width:1px;height:18px;background:var(--kl-border,#26344c)}
.drill-ext .ext-pill{
  background:var(--kl-card,#172438)!important;border:1px solid var(--kl-border,#26344c)!important;
  color:var(--kl-muted,#9db0c8)!important;border-radius:8px!important;padding:4px 10px!important;
  min-height:30px!important;font:600 12px inherit!important;cursor:pointer;transition:all .12s;
}
.drill-ext .ext-pill:hover{border-color:var(--kl-accent,#60a5fa)!important;color:var(--kl-text,#fff)!important}
.drill-ext .ext-pill.on{border-color:var(--kl-accent,#60a5fa)!important;color:var(--kl-accent,#60a5fa)!important;background:color-mix(in srgb,var(--kl-accent,#60a5fa) 14%,transparent)!important}
.drill-ext .ext-tpsl-btn{margin-left:auto}
.drill-ext .ext-drawer{
  display:flex;align-items:center;gap:6px;flex-wrap:wrap;
  margin-top:8px;padding-top:8px;border-top:1px solid var(--kl-border,#26344c);
}
.drill-ext .ext-drawer[hidden]{display:none!important}
.drill-ext input[type=number]{
  width:118px;min-height:30px!important;padding:4px 8px!important;border-radius:7px!important;
  background:var(--kl-bg,#0b0e14)!important;border:1px solid var(--kl-border,#26344c)!important;
  color:var(--kl-text,#e2e8f0)!important;font:12px ui-monospace,monospace!important;
}
.drill-ext .ext-qbtn{
  background:var(--kl-card,#172438)!important;border:1px solid var(--kl-border,#26344c)!important;
  color:var(--kl-muted,#9db0c8)!important;border-radius:7px!important;padding:4px 8px!important;
  min-height:30px!important;font:600 11.5px ui-monospace,monospace!important;cursor:pointer;
}
.drill-ext .ext-qbtn:hover{border-color:var(--kl-accent,#60a5fa)!important;color:var(--kl-text,#fff)!important}
.drill-ext .primary{
  background:var(--kl-accent,#2563eb)!important;border:1px solid transparent!important;
  color:#fff!important;border-radius:7px!important;padding:4px 12px!important;min-height:30px!important;
  font:600 12px inherit!important;cursor:pointer;
}
.drill-ext .ext-order{margin:0 0 0 auto;font-size:11.5px;color:var(--kl-muted,#9db0c8)}
.ext-ind{position:absolute;pointer-events:none;inset:0;width:100%;height:100%}
`;document.head.appendChild(style);
const ui=document.createElement('section');ui.className='drill-ext';ui.dataset.compact='1';ui.innerHTML=`
<div class="ext-bar">
  <div class="ext-seg" id="ext-ind-seg">
    <button type="button" data-ind="VOL" class="on">VOL</button>
    <button type="button" data-ind="MACD">MACD</button>
    <button type="button" data-ind="RSI">RSI</button>
    <button type="button" data-ind="ATR">ATR</button>
  </div>
  <span class="ext-sep"></span>
  <button type="button" id="ext-boll-btn" class="ext-pill">BOLL</button>
  <button type="button" id="ext-stack-btn" class="ext-pill">多副图</button>
  <button type="button" id="ext-tpsl-toggle" class="ext-pill ext-tpsl-btn">止盈止损</button>
  <select id="ext-ind" hidden><option>VOL</option><option>MACD</option><option>RSI</option><option>ATR</option></select>
  <input type="checkbox" id="ext-boll" hidden>
  <input type="checkbox" id="ext-stack" hidden>
</div>
<div id="ext-tpsl-drawer" class="ext-drawer" hidden>
  <input id="ext-tp" type="number" min="0" step="any" placeholder="止盈价">
  <input id="ext-sl" type="number" min="0" step="any" placeholder="止损价">
  <span id="ext-quick-pct" style="display:inline-flex;gap:4px">
    <button type="button" class="ext-qbtn" data-qtp="3">+3%</button>
    <button type="button" class="ext-qbtn" data-qtp="6">+6%</button>
    <button type="button" class="ext-qbtn" data-qsl="2">-2%</button>
    <button type="button" class="ext-qbtn" data-qsl="4">-4%</button>
  </span>
  <button type="button" id="ext-protect" class="primary">应用</button>
  <button type="button" id="ext-cancel" class="ext-qbtn">清除</button>
  <span id="ext-order" class="ext-order">未设置保护</span>
</div>`;
const chart=document.getElementById('chart-container');if(!chart)throw Error('chart-container missing');chart.parentNode.insertBefore(ui,chart);chart.style.position='relative';
const $=id=>ui.querySelector('#'+id);let canvas=document.createElement('canvas');canvas.className='ext-ind';chart.appendChild(canvas);
let selected=new Set(['VOL']);
function syncIndUI(){
 const cur=$('ext-ind').value;
 ui.querySelectorAll('#ext-ind-seg button').forEach(b=>b.classList.toggle('on',b.dataset.ind===cur));
 $('ext-boll-btn').classList.toggle('on',$('ext-boll').checked);
 $('ext-stack-btn').classList.toggle('on',$('ext-stack').checked);
}
ui.querySelector('#ext-ind-seg').onclick=e=>{
 const b=e.target.closest('button[data-ind]');if(!b)return;
 $('ext-ind').value=b.dataset.ind;$('ext-ind').dispatchEvent(new Event('change'));
};
$('ext-boll-btn').onclick=()=>{$('ext-boll').checked=!$('ext-boll').checked;$('ext-boll').dispatchEvent(new Event('change'));};
$('ext-stack-btn').onclick=()=>{$('ext-stack').checked=!$('ext-stack').checked;$('ext-stack').dispatchEvent(new Event('change'));};
$('ext-tpsl-toggle').onclick=()=>{const d=$('ext-tpsl-drawer');d.hidden=!d.hidden;$('ext-tpsl-toggle').classList.toggle('on',!d.hidden||!!levels);if(typeof resizeCanvas==='function')resizeCanvas();};
$('ext-ind').onchange=function(){if(!$('ext-stack').checked)selected.clear();selected.add(this.value);syncIndUI();renderChart();};
$('ext-stack').onchange=function(){if(!this.checked)selected=new Set([$('ext-ind').value]);else selected=new Set(['VOL','MACD','RSI','ATR']);STATE.indicatorLayoutRatio=this.checked?.48:.72;syncIndUI();if(typeof resizeCanvas==='function')resizeCanvas();renderChart();};
$('ext-boll').onchange=()=>{syncIndUI();renderChart();};
const originalPrice=getCurrentPrice;getCurrentPrice=function(){return fillOverride===null?originalPrice():fillOverride;};
function at(price,fn){fillOverride=price;try{return fn();}finally{fillOverride=null;}}
const rawTrade=executeTrade,rawClose=closePosition,rawComplete=completeDrill,rawLoad=loadDrillIntoSimulator,rawRender=renderChart,rawSave=saveHistory;
function challengeOver(){
 if(!mode||!run)return false;
 return run.questions>=challengeLen||!!run.bankrupt||run.cash<=BASE*.01;
}
function guardOver(){
 if(!challengeOver())return false;
 showToast(run.bankrupt?'挑战已破产结束，可开启新挑战':'挑战已完成 '+challengeLen+' 轮，可开启新挑战','warning');
 return true;
}
function locked(){return STATE.position&&STATE.scenario.market==='CN'&&getLatestVisibleIndex()<=STATE.position.lastBuyIndex;}
function pnlPctOf(pos,price){
 if(!pos||!pos.entryPrice)return 0;
 return pos.direction==='LONG'?(price-pos.entryPrice)/pos.entryPrice*100:(pos.entryPrice-price)/pos.entryPrice*100;
}
function trackExcursion(price){
 if(!STATE.position)return;
 const p=pnlPctOf(STATE.position,price);
 if(excursion===null||p<excursion)excursion=p;
 if(excursionMax===null||p>excursionMax)excursionMax=p;
 if(roundMae===null||p<roundMae)roundMae=p;
 if(roundMfe===null||p>roundMfe)roundMfe=p;
}
executeTrade=function(direction){
 if(locked()&&STATE.position.direction!==direction){showToast('CN T+1：本根不能反向平仓','warning');return;}
 const prior=STATE.position&&STATE.position.direction;
 const result=rawTrade(direction);
 if(prior&&prior!==direction&&STATE.position&&STATE.position.direction===direction)levels=null;
 if(!prior&&STATE.position){excursion=0;excursionMax=0;}           // 新开仓，重置偏移
 orderText();return result;};
closePosition=function(system=false,ratio=1){
 const pos=STATE.position;
 const price=typeof getCurrentPrice==='function'?getCurrentPrice():0;
 let lucky=false;
 if(pos&&excursion!==null&&!system){
  const finalPct=pnlPctOf(pos,price);
  // 中途刺穿风控线却最终不亏：实战中已被止损出局
  if(excursion<=MAE_LIMIT&&finalPct>=0)lucky=true;
 }
 const value=rawClose(system,ratio);
 if(ratio>=1||!STATE.position){
  if(lucky){luckyTrades++;showToast('这笔在 -8% 附近已该止损，靠回撤修复出局属侥幸','warning');}
  excursion=null;
 }
 if(!STATE.position)levels=null;
 return value;};
function orderText(){ $('ext-order').textContent=levels?`持仓保护 TP ${levels.tp||'—'} / SL ${levels.sl||'—'}`:'未设置持仓保护';}
function parse(){const val=id=>{const t=$(id).value.trim();if(!t)return 0;const n=Number(t);if(!Number.isFinite(n)||n<=0)throw Error('价格必须为正数');return n;};return {tp:val('ext-tp'),sl:val('ext-sl')};}
$('ext-protect').onclick=()=>{try{if(!STATE.position||STATE.isDrillFinished)throw Error('需要未结算持仓');const p=parse();if(!E.validLevels(STATE.position.direction,getCurrentPrice(),p.sl,p.tp))throw Error('TP/SL必须在当前价格正确两侧');levels={sl:p.sl,tp:p.tp,after:getLatestVisibleIndex()};orderText();}catch(e){showToast(e.message,'warning');}};
$('ext-cancel').onclick=()=>{levels=null;orderText();};
$('ext-quick-pct').onclick=(e)=>{const btn=e.target.closest('button');if(!btn)return;if(!STATE.position||STATE.isDrillFinished){showToast('请先开仓再设置快捷止盈/止损','warning');return;}const cur=getCurrentPrice(),isLong=STATE.position.direction==='LONG';if(btn.dataset.qtp){const p=Number(btn.dataset.qtp)/100;$('ext-tp').value=(cur*(isLong?1+p:1-p)).toFixed(4);}if(btn.dataset.qsl){const p=Number(btn.dataset.qsl)/100;$('ext-sl').value=(cur*(isLong?1-p:1+p)).toFixed(4);}};
function processBar(){const entered=false;const idx=getLatestVisibleIndex(),b=STATE.candles[idx];
if(STATE.position){trackExcursion(b.low);trackExcursion(b.high);}
// 盘中硬止损：挑战模式强制执行，训练模式只提醒（否则与“侥幸单”判定互相抵消）
if(STATE.position&&excursion!==null&&excursion<=MAE_LIMIT){
 if(mode){
  hardStopHit=true;
  at(b.close,()=>closePosition(false,1));
  showToast('触发 '+MAE_LIMIT+'% 硬止损，风控离场','warning');
 }else if(!processBar._warned){
  processBar._warned=true;
  showToast('浮亏已超过 '+Math.abs(MAE_LIMIT)+'%，实战中这里就该止损了','warning');
 }
}
if(STATE.position&&levels&&idx>levels.after&&!locked()){const hit=E.exit(STATE.position,b,levels,entered);if(hit){at(hit.price,()=>closePosition(false,1));showToast(hit.reason+' @ '+hit.price,'warning');}}orderText();}
stepForward=function(n){E.advance(n,{finished:()=>STATE.isDrillFinished,one:()=>{if(STATE.currentStep>=STATE.futureTotal){completeDrill();return;}STATE.currentStep++;STATE.viewOffset=0;processBar();updateProgressUI();updateAccountUI();updateOHLCInfo(getLatestVisibleIndex());renderChart();if(calculateEquity()<=STATE.initialCapital*.01||STATE.currentStep>=STATE.futureTotal)completeDrill();}});};
saveHistory=function(){if(!mode)return rawSave();};
loadDrillIntoSimulator=function(...args){if(guardOver())return;if(mode&&roundId&&!settled&&!loadingNext){showToast('请先结算当前挑战题','warning');return;}levels=null;settled=false;roundId=(globalThis.crypto&&crypto.randomUUID)?crypto.randomUUID():Date.now()+'-'+Math.random();if(mode)STATE.initialCapital=run.cash;else STATE.initialCapital=BASE;const r=rawLoad(...args);
excursion=null;excursionMax=null;roundMae=null;roundMfe=null;luckyTrades=0;hardStopHit=false;processBar._warned=false;setLeverage(1);if(mode){STATE.cash=run.cash;STATE.peakEquity=run.cash;updateAccountUI();}orderText();summary();return r;};
completeDrill=function(){if(settled||STATE.isDrillFinished)return;if(!mode){settled=true;return rawComplete();}if(mode&&run&&run.questions>=challengeLen){settled=true;showToast('挑战已完成','warning');summary();return;}const ordinary=STATE.historyRecords;STATE.historyRecords=[];try{rawComplete();if(E.settle(run,roundId,Math.max(0,STATE.cash))){
  if(STATE.cash<=BASE*.01)run.bankrupt=true;
  save();
  if(run.questions>=challengeLen||run.bankrupt){
   setTimeout(()=>showToast(run.bankrupt?'挑战破产结束，最终净值 '+(run.cash*100).toFixed(2)+'%':'挑战完成！最终净值 '+(run.cash*100).toFixed(2)+'%，已计入排行榜','up'),400);
  }
 }settled=true;}finally{STATE.historyRecords=ordinary;}summary();
 // 挑战模式：打完最后一题自动回主页；否则自动进入下一题
 if(mode){
  if(challengeOver()){
   setTimeout(()=>{
    if(typeof closeReviewModal==='function')closeReviewModal();
    if(typeof switchView==='function')switchView('lobby');
   },1200);
  }else{
   setTimeout(()=>{if(mode&&!challengeOver()&&settled)next();},800);
  }
 }
};
function summary(){
 if(!run)return;
 // 训练页不再显示挑战面板；挑战进度通过顶部进度与结算提示体现
}
async function next(){if(loadingNext)return;if(guardOver())return;loadingNext=true;const m=STATE.selectedMarket,t=STATE.selectedTimeframe;STATE.selectedMarket='ALL';STATE.selectedTimeframe='ALL';try{await startBlindDrill();}finally{STATE.selectedMarket=m;STATE.selectedTimeframe=t;loadingNext=false;summary();}}
function themeColor(name,fallback){
 try{const v=getComputedStyle(document.documentElement).getPropertyValue(name).trim();return v||fallback}catch(_){return fallback}
}
const rawNextDrill=typeof nextSameConditionDrill==='function'?nextSameConditionDrill:null;
if(rawNextDrill){
 nextSameConditionDrill=function(){
  if(mode&&challengeOver()){
   showToast(run.bankrupt?'挑战已破产结束，可开启新挑战':'挑战已完成 '+challengeLen+' 轮，可开启新挑战','warning');
   if(typeof closeReviewModal==='function')closeReviewModal();
   return;
  }
  return rawNextDrill.apply(this,arguments);
 };
}
let _indCacheKey='',_indCacheVal=null;
function cachedIndicators(bars,latest){
 const key=(STATE.scenario&&STATE.scenario.id||'')+':'+latest;
 if(_indCacheVal&&_indCacheKey===key)return _indCacheVal;
 _indCacheKey=key;_indCacheVal=E.indicators(bars);
 return _indCacheVal;
}
function draw(){
const P={bg:themeColor('--kl-chart-bg','#0a1220'),grid:themeColor('--kl-chart-grid','#26364c'),
 axis:themeColor('--kl-chart-axis','#40546c'),muted:themeColor('--kl-chart-muted','#9bb2cd'),
 text:themeColor('--kl-chart-text','#e2e8f0')};
const w=chart.clientWidth,h=chart.clientHeight;if(!w||!h||!STATE.candles.length)return;
const dpr=globalThis.devicePixelRatio||1;canvas.width=w*dpr;canvas.height=h*dpr;const x=canvas.getContext('2d');x.scale(dpr,dpr);
const latest=getLatestVisibleIndex(),bars=STATE.candles.slice(0,latest+1),ind=cachedIndicators(bars,latest),cw=w-66,main=Math.floor((h-22)*(STATE.indicatorLayoutRatio||.72)),spacing=STATE.barWidth,visible=Math.max(15,Math.floor(cw/spacing));
let end=latest+6-STATE.viewOffset,start=end-visible+1;if(start<STATE.warmupCount){start=STATE.warmupCount;end=start+visible-1;}const last=Math.min(end,latest),px=i=>(i-start)*spacing+spacing*.5;
const colors=typeof getTrendColors==='function'?getTrendColors():{up:'#ef6479',down:'#34d399'};
const num=v=>!Number.isFinite(v)?'—':Math.abs(v)>=1e6?(v/1e6).toFixed(2)+'M':Math.abs(v)>=1e3?(v/1e3).toFixed(2)+'K':v.toFixed(Math.abs(v)<1?4:2);
function line(arr,color,top,height,lo,hi){x.beginPath();x.strokeStyle=color;x.lineWidth=1.4;let pen=false;for(let i=start;i<=last;i++){const v=arr[i];if(!Number.isFinite(v)){pen=false;continue;}const yy=top+height-(v-lo)/(hi-lo||1)*height;if(pen)x.lineTo(px(i),yy);else{x.moveTo(px(i),yy);pen=true;}}x.stroke();}
if($('ext-boll').checked){let lo=Infinity,hi=-Infinity;for(let i=start;i<=last;i++){const b=bars[i];lo=Math.min(lo,b.low);hi=Math.max(hi,b.high);for(const key of ['ma5','ma10','ma20','ma60'])if(STATE.maVisibility[key]&&b[key]){lo=Math.min(lo,b[key]);hi=Math.max(hi,b[key]);}}if(STATE.position){lo=Math.min(lo,STATE.position.entryPrice);hi=Math.max(hi,STATE.position.entryPrice);}const pad=(hi-lo)*.08||hi*.02;lo-=pad;hi+=pad;x.save();x.beginPath();x.rect(0,0,cw,main);x.clip();for(const [key,c]of [['upper','#c084fc'],['mid','#facc15'],['lower','#c084fc']])line(ind.map(z=>z[key]),c,8,main-16,lo,hi);x.restore();}
// The original lower canvas is covered only inside its indicator region.
x.fillStyle=P.bg;x.fillRect(0,main+1,w,h-main-23);
const keys=[...selected],hh=(h-main-28)/keys.length;
let probe=last;if(Number.isFinite(STATE.mouseX)&&STATE.mouseX>=0&&STATE.mouseX<cw){const i=start+Math.floor(STATE.mouseX/spacing);if(i>=start&&i<=last)probe=i;}
keys.forEach((key,k)=>{
 const top=main+4+k*hh,plotTop=top+24,plotH=Math.max(8,hh-30),bottom=plotTop+plotH;
 const fields=key==='MACD'?['dif','dea','macd']:key==='RSI'?['rsi']:key==='ATR'?['atr']:['volume'];
 const vals=fields.flatMap(a=>ind.slice(start,last+1).map(z=>z[a])).filter(Number.isFinite);
 let lo=0,hi=Math.max(...vals,1e-8);if(key==='RSI')hi=100;else if(key==='MACD'){const m=Math.max(...vals.map(Math.abs),1e-8)*1.12;lo=-m;hi=m;}else hi*=1.12;
 const y=v=>bottom-(v-lo)/(hi-lo)*plotH;
 x.strokeStyle=P.grid;x.lineWidth=1;x.beginPath();x.moveTo(0,top+.5);x.lineTo(w,top+.5);x.stroke();
 x.font='600 11px system-ui';x.fillStyle=P.text;x.fillText(key+(key==='MACD'?' 12 · 26 · 9':key==='RSI'||key==='ATR'?' 14':' · 成交量'),8,top+15);
 const v=ind[probe]||{};let legend=key==='VOL'?'VOL '+num(v.volume)+'   MA5 '+num(bars[probe]?.volMa5)+'   MA10 '+num(bars[probe]?.volMa10):key==='MACD'?'DIF '+num(v.dif)+'   DEA '+num(v.dea)+'   柱 '+num(v.macd):key==='RSI'?'RSI '+num(v.rsi)+'   30 / 70':'ATR '+num(v.atr)+'   波动参考';
 x.font='10px monospace';x.fillStyle=P.muted;if(cw>280)x.fillText(legend,key==='VOL'?104:132,top+15);
 for(const value of key==='RSI'?[30,50,70]:key==='MACD'?[lo,0,hi]:[0,hi/2,hi]){const yy=y(value);x.strokeStyle=value===0?P.axis:P.grid;x.beginPath();x.moveTo(0,yy);x.lineTo(cw,yy);x.stroke();x.fillStyle=P.muted;x.fillText(num(value),cw+5,Math.max(plotTop+8,Math.min(bottom,yy+3)));}
 x.save();x.beginPath();x.rect(0,plotTop,cw,plotH);x.clip();
 if(key==='RSI'){x.fillStyle='#a78bfa0e';x.fillRect(0,y(70),cw,y(30)-y(70));}
 if(key==='VOL'||key==='MACD'){
  const bw=Math.max(1,spacing*.66);for(let i=start;i<=last;i++){const value=key==='VOL'?ind[i].volume:ind[i].macd;if(!Number.isFinite(value)||value===0)continue;const positive=key==='VOL'?bars[i].close>=bars[i].open:value>=0;x.fillStyle=positive?colors.up:colors.down;x.globalAlpha=key==='VOL'?.72:.85;const zero=y(0),valueY=y(value);x.fillRect(px(i)-bw/2,Math.min(zero,valueY),bw,Math.max(.6,Math.abs(zero-valueY)));}x.globalAlpha=1;
 }
 if(key==='VOL'){line(bars.map(z=>z.volMa5),'#fbbf24',plotTop,plotH,lo,hi);line(bars.map(z=>z.volMa10),'#60a5fa',plotTop,plotH,lo,hi);}
 else if(key==='MACD'){line(ind.map(z=>z.dif),'#60a5fa',plotTop,plotH,lo,hi);line(ind.map(z=>z.dea),'#fbbf24',plotTop,plotH,lo,hi);}
 else line(ind.map(z=>z[key==='RSI'?'rsi':'atr']),key==='RSI'?'#c4b5fd':'#38bdf8',plotTop,plotH,lo,hi);
 if(probe>=start&&probe<=last&&Number.isFinite(STATE.mouseX)){x.strokeStyle='#cbd5e150';x.beginPath();x.moveTo(px(probe),plotTop);x.lineTo(px(probe),bottom);x.stroke();}x.restore();
});
}

renderChart=function(){rawRender();draw();};
const rawCompleteWrap=completeDrill;
completeDrill=function(){
 const r=rawCompleteWrap.apply(this,arguments);
 try{
  if(luckyTrades>0){
   const rec=STATE.historyRecords&&STATE.historyRecords[STATE.historyRecords.length-1];
   if(rec)rec.luckyTrades=luckyTrades;
   if(typeof showToast==='function')
    showToast('本局有 '+luckyTrades+' 笔「幸存者侥幸单」：中途浮亏超过 '+Math.abs(MAE_LIMIT)+'%，靠回抽才没亏','warning');
  }
 }catch(_){}
 return r;
};
try{const savedLen=Number(localStorage.getItem('kline_challenge_len_v1'));if([10,20,50,100].indexOf(savedLen)>=0)challengeLen=savedLen;}catch(_){}
run=read();summary();if(STATE.candles.length)renderChart();function startChallenge(len){len=Number(len);if([10,20,50,100].indexOf(len)<0)return;
 challengeLen=len;
 try{localStorage.setItem('kline_challenge_len_v1',String(len))}catch(_){}
 if(mode&&!challengeOver()){showToast('当前挑战进行中，先打完或返回普通训练','warning');return;}
 const wasOver=mode&&challengeOver();
 if(wasOver){mode=false;run=null;}
 if(STATE.scenario&&!STATE.isDrillFinished&&!confirm('当前未结算训练将放弃，进入挑战赛？'))return;
 const fresh=()=>({cash:BASE,questions:0,curve:[BASE],settled:[]});
 const saved=read();
 if(wasOver){run=fresh();save();}                                  // 上一局已结束：强制全新开局
 else if(!saved){run=fresh();}
 else{
  run=saved;
  if(run.questions>0&&run.questions<challengeLen&&!confirm('检测到未完成的挑战进度，继续？确定=继续，取消=从100%重新开始')){run=fresh();save();}
 }
 mode=true;settled=true;roundId=null;next();}
globalThis.DrillExtensions={version:3,summary,processBar,startChallenge,
 get stats(){return {mae:roundMae!==null?roundMae:excursion,mfe:roundMfe!==null?roundMfe:excursionMax,lucky:luckyTrades,hardStop:hardStopHit,challenge:mode};},get mode(){return mode;},get challengeLen(){return challengeLen;}};
})();
