/* ↩ חזרה לאותו מסך אחרי שאנדרואיד סגר את חלון האתר (דצמבר 2026).
   בטלפון חלש, כשנגמר הזיכרון (בעיקר כשעוברים לאפליקציה אחרת, למשל מצלמה, וייז או וואטסאפ), אנדרואיד סוגר את חלון האתר.
   האפליקציה כבר בונה חלון חדש וטוענת את האתר מחדש (onRenderProcessGone), אבל אז המשתמש היה מוצא את עצמו בהתחלה של המסך.
   כאן: שומרים כל הזמן איפה עומדים (לשונית, החלק בלשונית החנויות, ומיקום הגלילה), ובטעינה שבאה מיד אחרי סגירה כזאת —
   חוזרים לשם. רק כשהאפליקציה דיווחה שחלון האתר נסגר בדקות האחרונות (window.__appCrashes, js/026.js); בפתיחה רגילה לא משתנה כלום.
   חלון קופץ שהיה פתוח (מחירון, עריכת מוצר...) לא נפתח מחדש — רק המסך שמאחוריו. */
(function(){
  const KEY='yam_place102',FRESH=10*60000;
  const pane=()=>document.querySelector('.pane.on');
  function snap(){try{const p=pane();
    localStorage.setItem(KEY,JSON.stringify({t:Date.now(),tab:typeof tab==='string'?tab:'',sv:typeof storesView==='string'?storesView:'',
      list:(typeof state==='object'&&state&&state.active)||'',y:Math.round(window.scrollY||0),py:p?Math.round(p.scrollTop):0}));}catch(e){}}
  let st=0;const later=()=>{clearTimeout(st);st=setTimeout(snap,700);};
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')snap();});
  window.addEventListener('pagehide',snap);
  window.addEventListener('scroll',later,{passive:true,capture:true});
  document.addEventListener('click',later,true);

  const gone=(window.__appCrashes||[]).some(o=>o&&o.where==='onRenderProcessGone'&&Date.now()-(+o.at||0)<FRESH);
  /* 🔄 או שהאתר נטען מחדש לבד לגרסה חדשה (js/064.js, גם במעבר בין מסכים) — חוזרים לאותו מסך. ההודעה "עודכן" כבר מגיעה מ-064 */
  const upd=Date.now()-(+window.__updAt||0)<60000;
  if(!gone&&!upd)return;
  let d=null;try{d=JSON.parse(localStorage.getItem(KEY)||'null');}catch(e){}
  if(!d||Date.now()-(+d.t||0)>FRESH)return;
  try{
    if(d.list&&state.lists.some(l=>l.id===d.list)&&state.active!==d.list){state.active=d.list;render();}
    if(d.tab&&d.tab!==tab)setTab(d.tab);
  }catch(e){return;}
  /* המשתמש כבר נגע במסך — לא מזיזים לו כלום */
  let n=0;const touched=()=>{n=99;};
  window.addEventListener('touchstart',touched,{once:true,passive:true});window.addEventListener('wheel',touched,{once:true,passive:true});
  /* החלק בלשונית החנויות (למשל "עדכוני מחירים"): חלק מהכפתורים מופיעים רק אחרי שהגדרות האתר הגיעו מהשרת — מחכים להן */
  (function sv(){if(n>=99||tab!=='stores'||d.tab!=='stores'||!d.sv)return scroll();
    let on=[];try{on=storeSegsOn();}catch(e){}
    if(!on.includes(d.sv)){if(++n<40){setTimeout(sv,300);return;}return;}
    try{cmpFirst=false;}catch(e){}if(storesView!==d.sv){storesView=d.sv;renderStores();}n=0;scroll();})();
  /* גוללים כשהתוכן כבר שם (רשימות מהשרת נטענות אחרי כמה שניות) */
  function scroll(){if(n>=99)return;n++;const p=pane(),need=Math.max(d.y,d.py);
    const room=Math.max(document.documentElement.scrollHeight-innerHeight,p?p.scrollHeight-p.clientHeight:0);
    if(room+20<need&&n<30){setTimeout(scroll,300);return;}
    if(p&&d.py)p.scrollTop=d.py;if(d.y)window.scrollTo(0,d.y);
    if(!upd&&typeof flash==='function')flash('↩ '+T('חזרת לאותו מקום','Back where you were'));}
})();
