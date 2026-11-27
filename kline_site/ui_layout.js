/* 双端布局重构：动态视口 / 安全区 / 触控热区 / 侧栏比例 / 画布自适应。
 * 只做结构与视觉，不改任何业务逻辑与数据接口。
 */
(function(){
'use strict';
if(window.__KlineLayout)return;window.__KlineLayout=true;

const css=document.createElement('style');
css.id='kline-layout';
css.textContent=`
/* ============ 设计令牌：三层表面 + 1px 分割线 ============ */
:root{
  --kl-surface-0: var(--kl-bg, #0b0e14);          /* 背景层 */
  --kl-surface-1: var(--kl-panel, #151a23);       /* 容器层 */
  --kl-surface-2: var(--kl-card, #1b2230);        /* 悬浮/高亮层 */
  --kl-line: var(--kl-border, #26344c);
  --kl-line-soft: color-mix(in srgb, var(--kl-line) 60%, transparent);
  --kl-gap-1: 8px; --kl-gap-2: 12px; --kl-gap-3: 16px; --kl-gap-4: 24px; --kl-gap-5: 32px;
}

/* ============ 视口：用 dvh，禁止横向溢出 ============ */
html,body{max-width:100%;overflow-x:hidden}
#view-lobby,#view-simulator,#view-stats{min-height:100vh;min-height:100dvh}

/* ============ 桌面：主区 + 侧栏按比例分配 ============
 * 真实层级：#view-simulator > div.flex-1 > (section + aside)
 */
@media (min-width:1024px){
  #view-simulator{
    height:100vh!important;height:100dvh!important;max-height:100dvh!important;
    overflow:hidden!important;
  }
  #view-simulator > .flex-1{
    flex:1 1 auto!important;min-height:0!important;overflow:hidden!important;
    display:grid;
    grid-template-columns:minmax(0,1fr) clamp(320px,23vw,390px);
    align-items:stretch;
  }
  #view-simulator > .flex-1 > section{
    min-width:0;min-height:0!important;overflow:hidden!important;
    display:flex;flex-direction:column;
  }
  #view-simulator > .flex-1 > section > #chart-container{
    flex:1 1 auto!important;height:auto!important;
    min-height:240px!important;max-height:none!important;
  }
  #view-simulator > .flex-1 > section > .drill-ext{
    margin:6px 10px!important;padding:8px 12px!important;
  }
  #view-simulator > .flex-1 > section > .drill-ext .ext-title{margin-bottom:4px!important}
  #view-simulator > .flex-1 > aside{
    width:auto!important;max-width:none!important;
    height:100%!important;max-height:100%!important;
    position:static!important;overflow-y:auto!important;
    border-left:1px solid var(--kl-line)!important;
    border-top:0!important;
  }
  #view-lobby > main{max-width:1180px;width:100%}
  #view-stats > div{max-width:1180px}
}

/* ============ 移动：单列 + 底部安全区 ============ */
@media (max-width:1023px){
  #view-simulator,#view-lobby,#view-stats{padding-bottom:env(safe-area-inset-bottom,0px)}
  /* 关键：包装层不得裁剪内容，交给页面自然滚动 */
  #view-simulator > .flex-1{
    display:flex;flex-direction:column;
    overflow:visible!important;
    flex:0 0 auto!important;
    min-height:0!important;
  }
  #view-simulator > .flex-1 > section{
    flex:0 0 auto!important;min-width:0;display:flex;flex-direction:column;
    overflow:visible!important;
  }
  #view-simulator > .flex-1 > aside{
    width:100%;flex:0 0 auto!important;
    border-left:0!important;border-top:1px solid var(--kl-line)!important;
  }
  #view-lobby > main,#view-stats > div{max-width:100%;width:100%}
  .kline-scroll-x{overflow-x:auto;-webkit-overflow-scrolling:touch}
}

/* ============ iOS 聚焦缩放：输入控件 >= 16px ============ */
@media (pointer:coarse){
  input,select,textarea{font-size:16px!important}
  input[type=range]{min-height:44px}
}

/* ============ 触控热区 >= 44px ============ */
@media (pointer:coarse){
  #view-lobby button,#view-lobby select,#view-lobby input[type=date],
  #view-simulator aside button,#view-simulator aside select,
  #view-stats button,#kv-float button,#kvf-pill{
    min-height:44px;
  }
  #view-simulator aside button,#kv-float button{min-width:44px}
  /* 相邻可点元素至少 8px 间距 */
  #view-simulator aside .action-row,#view-lobby .grid{gap:var(--kl-gap-1)}
}

/* ============ 数字等宽，避免跳动抖动 ============ */
#header-progress,#progress-text,#info-open,#info-high,#info-low,#info-close,
#info-change,#info-vol,#info-index,#acct-roi,#acct-equity,#pos-unrealized,
#pos-badge,#trade-count,#lobby-stat-pill,#window-summary,#catalog-status,
.kvf-num,.tabular-nums{font-variant-numeric:tabular-nums;font-feature-settings:"tnum"}

/* ============ 基准字号与行高 ============ */
body{font-size:14px;line-height:1.6}
.p4small,#data-status{font-size:var(--kl-gap-2)}

/* ============ 统一层级：卡片用 1px 线，不用重阴影 ============ */
.bg-terminal-panel{background:var(--kl-surface-0)!important}
.bg-terminal-card{background:var(--kl-surface-2)!important}
#view-lobby .rounded-2xl,#view-stats .rounded-2xl{
  box-shadow:none!important;
  border:1px solid var(--kl-line)!important;
}

/* ============ 交互态 ============ */
button:not(:disabled):active{transform:scale(.98)}
@media (hover:hover){
  button:not(:disabled):hover{border-color:color-mix(in srgb,var(--kl-line) 40%,var(--kl-text) 60%)}
}
button:disabled{opacity:.45;cursor:not-allowed}

/* ============ 小屏：次要参数折叠（仅视觉折叠，功能不变） ============ */
@media (max-width:767px){
  #window-warmup,#window-context,#window-future{font-size:16px}
  #hotkey-hint{display:none!important}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;
document.head.appendChild(css);

/* ============ 画布自适应：容器变化即重绘 ============ */
function watchCanvas(){
    const target=document.getElementById('chart-container');
    const canvas=document.getElementById('klineCanvas');
    if(!target||!canvas||typeof resizeCanvas!=='function')return;
    if(target.__roAttached)return;
    target.__roAttached=true;
    let raf=0;
    const fire=()=>{ cancelAnimationFrame(raf); raf=requestAnimationFrame(()=>{ try{resizeCanvas()}catch(_){} }); };
    if(window.ResizeObserver){
        const ro=new ResizeObserver(fire);
        ro.observe(target);
        // 侧栏宽度变化也会改变主区，一并观察
        const aside=document.querySelector('#view-simulator aside');
        if(aside)ro.observe(aside);
    }
    window.addEventListener('orientationchange',()=>setTimeout(fire,150));
    window.addEventListener('resize',fire);
    fire();
}

/* ============ 视图切换后重新挂载 ============ */
function hookView(){
    const raw=window.switchView;
    if(typeof raw!=='function'||raw.__layoutWrapped)return;
    const wrapped=function(){ const r=raw.apply(this,arguments); setTimeout(()=>{watchCanvas()},0); return r; };
    wrapped.__layoutWrapped=true;
    try{ window.switchView=wrapped }catch(_){}
}

function boot(){
    hookView();
    watchCanvas();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();

globalThis.KlineLayout={refresh:watchCanvas};
})();
