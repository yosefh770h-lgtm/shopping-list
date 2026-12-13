
/* ================= נגישות לפי ת"י 5568 (WCAG 2 רמה AA): מקלדת, קוראי מסך, חלונות ================= */
/* מקלדת שקופצת לבד בטלפון (דצמבר 2026): שדה טקסט מקבל פוקוס מהקוד רק מיד אחרי נגיעה או הקלדה של המשתמש.
   פוקוס שמגיע מטיימר, מרענון ברקע או מחלון שנפתח לבד — לא מתבצע, וכך המקלדת לא קופצת. במחשב (עכבר) — בלי שינוי */
(function(){
  if(!window.matchMedia||!matchMedia('(pointer:coarse)').matches)return;
  let act=0;const mark=()=>{act=Date.now();};
  ['pointerdown','touchend','keydown','input','click'].forEach(ev=>document.addEventListener(ev,mark,true));
  const NOKB=/^(button|submit|reset|checkbox|radio|range|color|file|image|hidden)$/i;
  const isText=el=>!!el&&((el.tagName==='INPUT'&&!NOKB.test(el.type||'')&&!el.readOnly)||(el.tagName==='TEXTAREA'&&!el.readOnly)||el.isContentEditable);
  window.kbText27=isText;
  const of=HTMLElement.prototype.focus;
  HTMLElement.prototype.focus=function(){if(isText(this)&&document.activeElement!==this&&Date.now()-act>1500)return;return of.apply(this,arguments);};
})();
(function(){
  /* 1. דילוג לתוכן הראשי */
  const sk=document.createElement('a');sk.className='skip18';sk.href='#';sk.textContent='דילוג לתוכן הראשי';
  sk.onclick=e=>{e.preventDefault();const p=document.querySelector('.pane.on')||document.querySelector('#paneList');if(p){p.setAttribute('tabindex','-1');p.focus();}};
  document.body.insertBefore(sk,document.body.firstChild);
  document.querySelectorAll('.pane').forEach(p=>{if(!p.getAttribute('role'))p.setAttribute('role','region');});
  const names={paneList:'רשימת הקניות',paneHist:'היסטוריה',paneHome:'הבית שלי',panePrices:'מחירים',paneStores:'חנויות',paneChats:'צ׳אטים'};
  Object.keys(names).forEach(id=>{const p=document.getElementById(id);if(p&&!p.getAttribute('aria-label'))p.setAttribute('aria-label',names[id]);});
  /* לשוניות: מצב נבחר לקוראי מסך */
  const tabs=()=>document.querySelectorAll('.tabs .tab').forEach(b=>b.setAttribute('aria-current',b.classList.contains('on')?'page':'false'));
  tabs();document.querySelector('.tabs')&&new MutationObserver(tabs).observe(document.querySelector('.tabs'),{subtree:true,attributes:true,attributeFilter:['class']});

  /* 2. חלונות (שכבות): תפקיד "דיאלוג", פוקוס נכנס לחלון, Tab נשאר בתוכו, Esc סוגר, והפוקוס חוזר למקום */
  const FOCUSABLE='a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const isOpen=o=>o.classList.contains('open')||(o.id==='bo'&&!o.classList.contains('hidden'))||(o.id==='updPop'&&!o.hidden);
  const stack=[];
  /* "חזור" צעד אחד (דצמבר 2026): מסך שנפתח מתוך ההגדרות זוכר את זה — "חזור" סוגר אותו ופותח שוב את ההגדרות, ורק "חזור" נוסף מגיע לרשימה */
  const menu=document.querySelector('#hMenu');let menuAt=0,fromMenu=0;
  const menuOpen=()=>!!menu&&menu.classList.contains('open');
  function titleOf(o){const t=o.querySelector('.phead b,.sheettitle,.qphead b,h2,b');return t?t.textContent.trim().slice(0,80):'חלון';}
  function onOpen(o){if(stack.includes(o))return;stack.push(o);o._ret=document.activeElement;o._t=Date.now();o._menu=!menuOpen()&&Date.now()-fromMenu<3000;hist();
    o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');if(!o.getAttribute('aria-label'))o.setAttribute('aria-label',titleOf(o));
    const panel=o.querySelector('.panel,.qpcard,.ybcard,.updcard')||o;if(!panel.hasAttribute('tabindex'))panel.setAttribute('tabindex','-1');
    /* פוקוס על החלון עצמו — לא על שדה טקסט, כדי שלא תקפוץ מקלדת בטלפון */
    setTimeout(()=>{if(isOpen(o)&&!o.contains(document.activeElement))panel.focus({preventScroll:true});},30);}
  function onClose(o){const i=stack.indexOf(o);if(i<0)return;stack.splice(i,1);hist();const r=o._ret;o._ret=null;if(r&&document.contains(r)&&r.offsetParent!==null&&!(window.kbText27&&kbText27(r)))try{r.focus({preventScroll:true});}catch(e){}}
  function closeTop(){const o=stack[stack.length-1];if(!o)return false;
    const x=o.querySelector('#boClose,[id^=btnClose],.phead button,.qphead button,[aria-label="סגירה"],[aria-label="Close"],.updbtns .later');
    if(x){x.click();return true;}if(o.classList.contains('open')){o.classList.remove('open');return true;}return false;}
  function check(o){isOpen(o)?onOpen(o):onClose(o);}
  const watch=o=>{if(o._w18)return;o._w18=1;new MutationObserver(()=>check(o)).observe(o,{attributes:true,attributeFilter:['class','hidden']});check(o);};
  const scan=()=>document.querySelectorAll('.overlay,.qp15,#bo,#updPop,#ybPop,#lang2ov').forEach(watch);
  scan();new MutationObserver(muts=>{for(const m of muts)for(const n of m.addedNodes)if(n.nodeType===1&&(n.matches('.overlay,.qp15,#lang2ov')||n.querySelector&&n.querySelector('.overlay,.qp15,#lang2ov')))scan();
    stack.slice().forEach(o=>{if(!document.contains(o))onClose(o);});}).observe(document.body,{childList:true});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){const sp=document.getElementById('shpop18');if(sp)return;const top=stack[stack.length-1];if(menuOpen()&&!(top&&isOpen(top)&&top._t>menuAt)){menu.classList.remove('open');document.querySelector('#btnMenu').focus();e.preventDefault();return;}if(closeTop())e.preventDefault();return;}
    if(e.key!=='Tab')return;const o=stack[stack.length-1];if(!o||!isOpen(o))return;
    const f=[...o.querySelectorAll(FOCUSABLE)].filter(x=>x.offsetParent!==null||x===document.activeElement);if(!f.length)return;
    const first=f[0],last=f[f.length-1];
    if(!o.contains(document.activeElement)){e.preventDefault();first.focus();return;}
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
  if(menu){new MutationObserver(()=>{if(menuOpen())menuAt=Date.now();hist();}).observe(menu,{attributes:true,attributeFilter:['class']});
    document.addEventListener('click',e=>{if(menuOpen()&&menu.contains(e.target))fromMenu=Date.now();},true);
    /* "חזור" (Esc, כפתור החזור של הטלפון באפליקציה, חזור של הדפדפן) על מסך שנפתח מההגדרות — חוזרים להגדרות */
    document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const o=stack[stack.length-1];if(!o||!o._menu||!isOpen(o))return;const r=o._ret;
      setTimeout(()=>{if(isOpen(o)||stack.some(isOpen)||menuOpen()||!document.contains(menu))return;menu.classList.add('open');
        if(r&&menu.contains(r))setTimeout(()=>{try{if(r.offsetParent!==null)r.focus({preventScroll:true});}catch(x){}},30);},0);},true);}
  /* כפתור "חזור" של הדפדפן (באתר, לא באפליקציה — שם "חזור" כבר שולח Esc): כל חלון או ההגדרות שנפתחים מוסיפים צעד להיסטוריה,
     ו"חזור" סוגר רק את העליון. סוגרים חלון בכפתור — הצעד שלו יוצא מההיסטוריה, כדי ש"חזור" לא יתקע על צעד ריק */
  function hist(){if(hist.go)hist.go();}
  if(!(document.documentElement.classList.contains('inapp')||/YamShoppingApp\//.test(navigator.userAgent||''))){
    const depth=()=>(menuOpen()?1:0)+stack.filter(isOpen).length;
    let P=0,skip=0,tm=0;
    const sync=()=>{tm=0;if(skip)return;const D=depth();
      if(D>P){while(P<D){P++;try{history.pushState({yb:P},'');}catch(e){}}}
      else if(D<P){skip=1;const n=D-P;P=D;history.go(n);}};
    hist.go=()=>{if(!tm)tm=setTimeout(sync,80);};
    try{const s=history.state;if(s&&s.yb)history.replaceState(null,'');}catch(e){}
    addEventListener('popstate',e=>{if(skip){skip=0;hist();return;}const n=(e.state&&e.state.yb)||0;P=n;const D=depth();
      if(D>n){const a=document.activeElement,t=a&&a!==document.body?a:document;t.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',keyCode:27,bubbles:true,cancelable:true}));}
      else if(n>0&&!D){skip=1;P=0;history.go(-n);return;}
      hist();});}
  /* תפריט ההגדרות ⚙️: מצב פתוח/סגור לקוראי מסך */
  const mb=document.querySelector('#btnMenu'),mm=document.querySelector('#hMenu');
  if(mb&&mm){mb.setAttribute('aria-expanded','false');mb.setAttribute('aria-controls','hMenu');new MutationObserver(()=>mb.setAttribute('aria-expanded',String(mm.classList.contains('open')))).observe(mm,{attributes:true,attributeFilter:['class']});}

  /* 3. שם נגיש תואם לטקסט שרואים על הכפתור (WCAG 2.5.3) */
  const EMO=/[\p{Extended_Pictographic}️‍]/gu;
  /* 🚀 קודם קוראים את כל הטקסטים ורק אחר כך כותבים — קריאה של innerText אחרי כל כתיבה חישבה מחדש את כל הדף (היה כ-12% מזמן הפתיחה).
     בפתיחה זה רץ כשהדפדפן פנוי, אחרי שהרשימה כבר מוצגת */
  let lt=0;function fixLabels(){lt=0;
    const todo=[];document.querySelectorAll('button[aria-label],a[aria-label],[role=button][aria-label]').forEach(el=>todo.push([el,el.innerText||'']));
    todo.forEach(([el,txt])=>{
    const vis=txt.replace(EMO,'').replace(/\s+/g,' ').trim();if(!vis||vis.length>60)return;
    /* השם המקורי נשמר בצד, כך שמספר שמתחלף (למשל בפעמון) לא נערם שוב ושוב */
    const cur=el.getAttribute('aria-label')||'';if(el.dataset.l18==null||(cur!==el.dataset.l18v))el.dataset.l18=cur;
    const orig=el.dataset.l18;let want=orig.replace(/\s+/g,' ').includes(vis)?orig:vis+' — '+orig;
    if(cur!==want)el.setAttribute('aria-label',want);el.dataset.l18v=want;});}
  const idle=window.requestIdleCallback||(f=>setTimeout(f,300));
  lt=1;idle(fixLabels,{timeout:2500});new MutationObserver(()=>{if(!lt)lt=setTimeout(fixLabels,120);}).observe(document.body,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  /* 4. כפתורי בחירה (מצב כהה, תצוגה וכו') — מסומנים לקוראי מסך */
  document.addEventListener('click',()=>setTimeout(()=>{document.querySelectorAll('.seg button,.clseg button,.wedtabs button,.tchip,.catbar .cb').forEach(b=>b.setAttribute('aria-pressed',String(b.classList.contains('on'))));},0),true);
})();
