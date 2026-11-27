/* 主题与排版：暗色 / 亮色，跟随系统，可手动切换并记忆。
 * 只做视觉层，不触碰交易、行情与上报逻辑。
 */
(function(){
'use strict';
if(window.__KlineTheme)return;window.__KlineTheme=true;
const KEY='kline_theme_v1';
const root=document.documentElement;

const css=document.createElement('style');
css.id='kline-theme';
css.textContent=`
:root{
  --kl-bg:#080d17;--kl-panel:#101827;--kl-card:#172438;--kl-border:#26344c;
  --kl-text:#e9f1fb;--kl-muted:#9db0c8;--kl-accent:#60a5fa;--kl-good:#34d399;--kl-bad:#f87171;
  --kl-panel2:#142033;--kl-input:#0d1626;--kl-hover:#1d2c44;
  --kl-chart-bg:#0b0e14;--kl-chart-grid:#161b26;--kl-chart-axis:#242b3d;
  --kl-chart-muted:#7d8a9c;--kl-chart-text:#e2e8f0;
  --kl-shadow:0 10px 30px #0006;
  /* 兼容 ui_polish 使用的变量名，统一由主题接管 */
  --kui-bg:var(--kl-bg);--kui-panel:var(--kl-panel);--kui-panel2:var(--kl-panel2);
  --kui-line:var(--kl-border);--kui-muted:var(--kl-muted);--kui-blue:var(--kl-accent);
  color-scheme:dark;
}
html[data-theme="light"]{
  --kl-bg:#f2f5fa;--kl-panel:#ffffff;--kl-card:#eef2f8;--kl-border:#d3dde9;
  --kl-text:#101b2b;--kl-muted:#59697e;--kl-accent:#1d4ed8;--kl-good:#0b8a5f;--kl-bad:#d32222;
  --kl-panel2:#f7f9fd;--kl-input:#ffffff;--kl-hover:#e4ebf5;
  --kl-chart-bg:#ffffff;--kl-chart-grid:#e8eef6;--kl-chart-axis:#c8d4e2;
  --kl-chart-muted:#5f7085;--kl-chart-text:#16233a;
  --kl-shadow:0 10px 26px #1b2a3f14;
  color-scheme:light;
}

/* ---------- 整体排版：字号整体上调 ---------- */
html{font-size:16px}
body{
  background:var(--kl-bg)!important;
  color:var(--kl-text)!important;
  font-size:15px!important;
  line-height:1.65;
}
.text-xs{font-size:13.5px!important;line-height:1.6!important}
.text-sm{font-size:14.5px!important}
.text-base{font-size:16px!important}
.text-lg{font-size:18px!important}
.text-xl{font-size:20px!important}
.text-2xl{font-size:24px!important}
.text-\\[11px\\]{font-size:13px!important}
.text-\\[10px\\]{font-size:12.5px!important}

/* ---------- 面板与边框改由变量控制 ---------- */
.bg-terminal-panel{background-color:var(--kl-panel)!important}
.bg-terminal-card{background-color:var(--kl-card)!important}
.bg-terminal-bg{background-color:var(--kl-bg)!important}
.hover\\:bg-terminal-hover:hover{background-color:var(--kl-card)!important}
.border-terminal-border{border-color:var(--kl-border)!important}
.text-terminal-muted{color:var(--kl-muted)!important}
.text-white,.text-gray-100,.text-gray-200,.text-gray-300{color:var(--kl-text)!important}
.text-cyan-400,.text-blue-300,.text-blue-400{color:var(--kl-accent)!important}
::placeholder{color:var(--kl-muted)!important;opacity:.85}

/* 亮色下把深底/浅底微调，避免对比过低 */
html[data-theme="light"] .bg-amber-500\\/10{background-color:#fef3c7!important}
html[data-theme="light"] .bg-rose-500\\/10{background-color:#ffe4e6!important}
html[data-theme="light"] .bg-violet-500\\/10{background-color:#ede9fe!important}
html[data-theme="light"] .bg-emerald-500\\/10{background-color:#d1fae5!important}
html[data-theme="light"] .text-amber-300{color:#b45309!important}
html[data-theme="light"] .text-rose-300{color:#be123c!important}
html[data-theme="light"] .text-violet-300{color:#6d28d9!important}
html[data-theme="light"] .text-emerald-300{color:#047857!important}
html[data-theme="light"] .text-cyan-300{color:#0e7490!important}
html[data-theme="light"] #chart-container,html[data-theme="light"] #klineCanvas{background:#fff!important}

/* ---------- 顶栏与按钮统一 ---------- */
#view-lobby>header,#view-simulator>header{background-color:var(--kl-panel)!important;border-color:var(--kl-border)!important}
#view-stats{background:var(--kl-bg)!important}
button,a,select,input{font-size:inherit}
button{transition:background .15s,border-color .15s,transform .12s}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--kl-accent);outline-offset:2px}
#btn-start-drill{font-size:16px!important;font-weight:700}

/* ---------- 主题切换按钮 ---------- */
#kl-theme-toggle{
  display:inline-flex;align-items:center;gap:6px;
  padding:7px 13px;border-radius:10px;cursor:pointer;
  background:var(--kl-card);color:var(--kl-text);
  border:1px solid var(--kl-border);font:600 13px/1.2 system-ui,"Microsoft YaHei",sans-serif;
}
#kl-theme-toggle:hover{border-color:var(--kl-accent);color:var(--kl-accent)}
#kl-theme-toggle .kl-dot{width:12px;height:12px;border-radius:50%;background:var(--kl-accent)}

/* ---------- 覆盖写死的深色背景（ui_polish / 扩展面板） ---------- */
body{background:var(--kl-bg)!important}
#view-simulator{background:var(--kl-bg)!important}
#view-stats{background:var(--kl-bg)!important}
.kui-lobby-card{background:var(--kl-panel)!important}
.kui-lobby-card .kui-hero{border-color:var(--kl-border)!important}
.kui-kicker{color:var(--kl-accent)!important}
.kui-hero p{color:var(--kl-muted)!important}
#catalog-status,#window-summary{background:var(--kl-card)!important;border-color:var(--kl-border)!important;color:var(--kl-text)!important}
#catalog-items li{background:var(--kl-panel)!important;color:var(--kl-text)!important;border-color:var(--kl-border)!important}
#view-simulator aside{background:var(--kl-panel)!important;border-color:var(--kl-border)!important}
.drill-ext{background:var(--kl-panel)!important;border-color:var(--kl-border)!important;color:var(--kl-text)!important}
.drill-ext p{color:var(--kl-muted)!important}
.drill-ext b{color:var(--kl-text)!important}
.drill-ext button,.drill-ext select,.drill-ext input{background:var(--kl-card)!important;color:var(--kl-text)!important;border-color:var(--kl-border)!important}
.drill-ext button:hover{background:var(--kl-hover)!important;border-color:var(--kl-accent)!important}
.kui-advanced-toggle{background:var(--kl-card)!important;color:var(--kl-muted)!important;border-color:var(--kl-border)!important}
#kv-float{background:var(--kl-panel)!important;border-color:var(--kl-border)!important;color:var(--kl-text)!important}
#kvf-head{background:var(--kl-panel2)!important;border-color:var(--kl-border)!important}
#kvf-tabs{border-color:var(--kl-border)!important}
#kvf-tabs button{background:var(--kl-card)!important;color:var(--kl-muted)!important;border-color:var(--kl-border)!important}
#kvf-tabs button.active{background:var(--kl-accent)!important;color:#fff!important;border-color:var(--kl-accent)!important}
#kvf-body li{border-color:var(--kl-border)!important;color:var(--kl-text)!important}
#kvf-body .who{color:var(--kl-muted)!important}
#kvf-body li.me{background:color-mix(in srgb,var(--kl-accent) 14%,transparent)!important}
#kvf-name{border-color:var(--kl-border)!important}
#kvf-name input{background:var(--kl-input)!important;color:var(--kl-text)!important;border-color:var(--kl-border)!important}
#kvf-name button{background:var(--kl-accent)!important;color:#fff!important;border-color:var(--kl-accent)!important}
#kvf-pill{background:var(--kl-card)!important;color:var(--kl-text)!important;border-color:var(--kl-border)!important}
#chart-container{background:var(--kl-panel)!important}

/* ---------- 去除冗余小字 ---------- */
.kl-decor,                     /* 装饰性英文徽章 */
.kl-hide,                      /* 通用隐藏钩子 */
#lobby-catalog-help            /* 题库长说明 */
{display:none!important}

/* 错误/状态提示保持可见，但字号不小于 13px */
#data-status{font-size:13px!important;line-height:1.6!important;color:var(--kl-muted)!important}

/* 榜单与面板的辅助说明降到次要但不消失 */
#kvf-body .kvf-note{font-size:12.5px!important;line-height:1.65!important;color:var(--kl-muted)!important}
`;
document.head.appendChild(css);

function systemPref(){return window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'}
function stored(){try{return localStorage.getItem(KEY)}catch(_){return null}}
function apply(theme){
 root.setAttribute('data-theme',theme);
 const btn=document.getElementById('kl-theme-toggle');
 if(btn){
  const light=theme==='light';
  btn.textContent='';
  const dot=document.createElement('span');dot.className='kl-dot';
  btn.append(dot,document.createTextNode(light?'亮色':'暗色'));
  btn.setAttribute('aria-label',light?'切换到暗色主题':'切换到亮色主题');
  btn.setAttribute('title','切换主题');
 }
 window.dispatchEvent(new Event('resize'));
}
function setTheme(theme){
 const t=theme==='light'?'light':'dark';
 try{localStorage.setItem(KEY,t)}catch(_){}
 apply(t);
}
function mountToggle(){
 if(document.getElementById('kl-theme-toggle'))return;
 const btn=document.createElement('button');
 btn.id='kl-theme-toggle';btn.type='button';
 const lobby=document.getElementById('view-lobby');
 const header=lobby&&lobby.querySelector('header');
 const rightGroup=header&&header.lastElementChild&&header.lastElementChild.tagName==='DIV'?header.lastElementChild:header;
 if(rightGroup)rightGroup.append(btn);
 else document.body.append(btn);
 btn.onclick=()=>setTheme(root.getAttribute('data-theme')==='light'?'dark':'light');
 apply(root.getAttribute('data-theme')||'dark');
}

// 初始化：优先用户选择，否则跟随系统
apply(stored()||systemPref());

// 系统主题变化时，仅在用户未手动选择时跟随
if(window.matchMedia){
 const mq=window.matchMedia('(prefers-color-scheme: light)');
 const onChange=()=>{if(!stored())apply(mq.matches?'light':'dark')};
 if(mq.addEventListener)mq.addEventListener('change',onChange);
 else if(mq.addListener)mq.addListener(onChange);
}

function boot(){
 mountToggle();
 // 清理装饰性英文徽章，减少视觉噪音
 document.querySelectorAll('#view-lobby span, #view-lobby div').forEach(el=>{
  if(el.children.length)return;
  if(/BLACK-BOX|SIMULATED TRADING|REAL HISTORY/i.test(el.textContent||''))el.classList.add('kl-hide');
 });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();

globalThis.KlineTheme={get current(){return root.getAttribute('data-theme')},set:setTheme};
})();
