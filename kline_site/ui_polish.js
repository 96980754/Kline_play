/* K-Line visual refresh only. No trading, data, identity, API or canvas mutations. */
(function(){
  'use strict';
  if (window.__KlineUIPolish) return;
  window.__KlineUIPolish = true;

  var css = document.createElement('style');
  css.id = 'kline-ui-polish';
  css.textContent = `
    :root{--kui-bg:#080d17;--kui-panel:#101827;--kui-panel2:#142033;--kui-line:#2b3a50;--kui-muted:#9db0c8;--kui-blue:#60a5fa}
    body{background:radial-gradient(ellipse at 15% 0%,#172b4d 0,transparent 44%),var(--kui-bg);user-select:auto}
    button,input,select{font:inherit}button{touch-action:manipulation;min-height:34px}
    button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid #93c5fd;outline-offset:3px}
    input,select{color-scheme:dark}input[type=date],input[type=number],select{min-height:40px;font-variant-numeric:tabular-nums}
    #view-lobby{gap:24px;justify-content:flex-start;padding:24px clamp(14px,4vw,56px) 32px}
    #view-lobby>header{max-width:1180px;gap:16px;flex-wrap:wrap;padding:0 0 18px;border-bottom:1px solid #33415580}
    #view-lobby>main{max-width:1180px;padding:0;margin:0 auto;width:100%}
    .kui-lobby-card{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px!important;padding:28px!important;background:linear-gradient(145deg,var(--kui-panel2),var(--kui-panel))!important;border-color:var(--kui-line)!important;box-shadow:0 18px 60px #0003!important}
    .kui-lobby-card>*{min-width:0;margin-top:0!important}.kui-lobby-card .kui-hero{grid-column:1/-1;padding-bottom:20px;border-bottom:1px solid var(--kui-line);text-align:left}
    .kui-kicker{display:inline-flex;align-items:center;gap:8px;color:#93c5fd;letter-spacing:.13em;font:11px/1.5 ui-monospace,monospace}.kui-kicker:before{content:"";width:6px;height:6px;border-radius:50%;background:#34d399;box-shadow:0 0 12px #34d39966}
    .kui-hero h1{font-size:clamp(25px,3.4vw,38px);line-height:1.2;letter-spacing:-.035em;margin:8px 0 10px}.kui-hero p{color:#a8b8ce;font-size:14px;line-height:1.75;max-width:680px}
    .kui-lobby-card .sel-btn{min-height:46px;border-radius:10px}.kui-lobby-card .sel-btn:hover{border-color:#64748b;transform:translateY(-1px)}
    #btn-start-drill{min-height:54px;background:linear-gradient(100deg,#2563eb,#4f46e5);box-shadow:0 8px 24px #2563eb22}
    #catalog-status,#window-summary{line-height:1.7;padding:10px 12px;border:1px solid #33415588;background:#0b1220aa;border-radius:8px}
    #catalog-items{max-height:260px;overflow:auto;padding-right:5px}#catalog-items li{line-height:1.65;background:#0b1220;border-color:var(--kui-line);font-variant-numeric:tabular-nums}
    .kui-catalog-summary{cursor:pointer;color:#93c5fd;padding:7px 0}.kui-catalog-summary:hover{color:#bfdbfe}
    #view-simulator{background:#0b101a}#view-simulator>header{background:#111b2b;border-bottom-color:#2a3950;padding:11px 18px;gap:12px}
    #view-simulator aside{background:var(--kui-panel);border-left:1px solid var(--kui-line)}#view-simulator aside>div{border-color:var(--kui-line)}#btn-buy-long,#btn-sell-short{min-height:46px}#progress-bar{background:linear-gradient(90deg,#3b82f6,#22d3ee)}
    .drill-ext{border-color:#2a3950!important;background:linear-gradient(145deg,#142238,#0f1827)!important;border-radius:14px!important;box-shadow:0 12px 34px #0003!important;line-height:1.6!important}
    .drill-ext button,.drill-ext select,.drill-ext input{border-color:#3c506b!important;background:#172438!important;border-radius:8px!important;min-height:36px}.drill-ext button:hover{background:#233754!important;border-color:#6c8eb7!important}.drill-ext p{color:#a6b6cb}.drill-ext b{color:#eef5ff}
    .kui-advanced-toggle{display:block;width:100%;margin:5px 0 3px;text-align:left;border:1px solid #334b68;border-radius:9px;background:#0b1423;color:#a9c9e8;padding:8px 11px;cursor:pointer}
    .kui-advanced-collapsed>.kui-advanced-content{display:none!important}.kui-advanced-toggle:after{content:"⌃";float:right;color:#7dd3fc}.kui-advanced-collapsed>.kui-advanced-toggle:after{content:"⌄"}
    #chart-container{border-top:1px solid #1f2d40;flex:0 0 auto!important;height:clamp(340px,54vh,680px)!important;min-height:0!important;max-height:clamp(340px,54vh,680px)!important}#view-stats{background:radial-gradient(ellipse at top,#13213b,transparent 60%)}#view-stats>div{max-width:1180px}
    @media(min-width:1024px){
      #view-simulator aside{position:sticky;align-self:flex-start;max-height:calc(100vh - 10px);overflow-y:auto}
      #view-simulator aside::-webkit-scrollbar{width:6px}
    }
    @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
  `;
  document.head.appendChild(css);

  function text(el, value){el.textContent = value;}
  function addClass(el, name){if(el && el.classList) el.classList.add(name);}
  function apply(){
    var lobby=document.getElementById('view-lobby'), main=lobby&&lobby.querySelector('main'), card=main&&main.firstElementChild;
    if(card){
      addClass(card,'kui-lobby-card');
      var hero=card.firstElementChild;
      if(hero){addClass(hero,'kui-hero');}
    }
    var items=document.getElementById('catalog-items');
    if(items&&!items.closest('details')){var details=document.createElement('details'),summary=document.createElement('summary');addClass(summary,'kui-catalog-summary');text(summary,'查看已入库的市场与历史覆盖');details.appendChild(summary);items.parentNode.insertBefore(details,items);details.appendChild(items);}
    var visitor=document.getElementById('kv-panel'),header=lobby&&lobby.querySelector('header');
    if(visitor&&header&&visitor.parentNode===header)header.parentNode.insertBefore(visitor,header.nextSibling);
    document.querySelectorAll('.drill-ext').forEach(function(panel){
      if(panel.id==='kv-panel'||panel.dataset.compact==='1'||panel.querySelector('.kui-advanced-toggle'))return;
      var children=Array.from(panel.children);if(children.length<3)return;
      var keep=children.filter(function(c){return c.id==='ext-ind-toggle'||c.id==='ext-indicator-tools'||c.classList.contains('ext-title');});
      var advanced=children.filter(function(c){return keep.indexOf(c)<0;});
      if(!advanced.length)return;
      children=advanced;
      var toggle=document.createElement('button');toggle.type='button';toggle.setAttribute('aria-expanded','false');addClass(toggle,'kui-advanced-toggle');text(toggle,'展开条件单与生存挑战设置');
      var content=document.createElement('div');addClass(content,'kui-advanced-content');children.forEach(function(child){content.appendChild(child)});panel.appendChild(toggle);panel.appendChild(content);addClass(panel,'kui-advanced-collapsed');
      toggle.addEventListener('click',function(){var closed=panel.classList.toggle('kui-advanced-collapsed');toggle.setAttribute('aria-expanded',String(!closed));text(toggle,closed?'展开条件单与生存挑战设置':'收起条件单与生存挑战设置');window.dispatchEvent(new Event('resize'));});
    });
    window.dispatchEvent(new Event('resize'));
  }
  function syncAsideTop(){
    var sim=document.getElementById('view-simulator');
    var header=sim&&sim.querySelector('header');
    var aside=sim&&sim.querySelector('aside');
    if(header&&aside){var top=header.offsetHeight;aside.style.top=top+'px';aside.style.maxHeight=Math.max(240,window.innerHeight-top-8)+'px';}
  }
  window.addEventListener('resize',syncAsideTop);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){apply();syncAsideTop();},{once:true});else{apply();syncAsideTop();}

})();
