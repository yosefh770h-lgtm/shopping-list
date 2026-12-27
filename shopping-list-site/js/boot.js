(function(){function done(){var s=document.getElementById('bootHide');if(!s)return;s.remove();try{if(window.th36Apply&&window.th36Get)th36Apply(th36Get());}catch(e){}}
  /* 🧊 דצמבר 2026: כשהשרת מתעכב, ה-Service Worker פותח את העותק השמור של הדף ומסמן אותו (data-swc ב-<html>, ראו homeNet ב-sw.js).
     העותק הזה יכול להיות גרסה קודמת של האתר — ואז רגע אחרי שהוא הופיע הדף נטען מחדש לגרסה החדשה, וראו לשנייה את "האתר הישן".
     לכן בעותק כזה מסך הפתיחה נשאר עד שה-Service Worker אומר שהעותק עדכני (yam-cache-ok),
     או שיש גרסה חדשה (yam-new-version — 006.js טוען מחדש, ומסך הפתיחה נשאר עד שהיא עולה). לכל היותר 3 שניות, ובלי קליטה — מיד */
  var wait=false,ready=false;
  function go(){ready=true;if(!wait)done();}
  try{if(document.documentElement.hasAttribute('data-swc')&&navigator.onLine!==false&&navigator.serviceWorker){wait=true;
    var free=function(){if(!wait)return;wait=false;if(ready)done();};
    navigator.serviceWorker.addEventListener('message',function(e){var d=e.data||{};
      if(d.type==='yam-cache-ok')free();else if(d.type==='yam-new-version')setTimeout(free,2500);});
    try{navigator.serviceWorker.startMessages();}catch(e){}
    setTimeout(free,3000);}}catch(e){wait=false;}
document.addEventListener('DOMContentLoaded',go);setTimeout(done,15000);})();
/* 🎨 ערכת הצבעים ומצב כהה מהפעם הקודמת — עוד לפני שמשהו מצויר, כדי שלא יעלה קודם "כחול כהה" ורק אחר כך הערכה שבחרתם.
   ⚙️ וגם "הכפתורים בצד" (מלאי, לבית, קבלה) למי שבחר להציג אותם — שלא יופיעו לשנייה וייעלמו */
(function(){try{var b=document.body,d=JSON.parse(localStorage.getItem('yam_boot36')||'null');
  if(d&&/^(sky|mint|lilac|night)$/.test(d.th))b.classList.add('th-'+d.th);if(d&&d.dark)b.classList.add('dark');
  var p=JSON.parse(localStorage.getItem('yamh_prefs')||'{}')||{};if(p.noRail66===false)document.documentElement.classList.add('rail66');}catch(e){}})();
/* מופיעה פעם אחת בכל פתיחה (sessionStorage). לא מופיעה: למי שביקש "בלי אנימציות", ובאפליקציה 2.0 — שם יש אנימציה של האפליקציה עצמה.
   מאפליקציה 2.1 האנימציה של האתר היא אנימציית הפתיחה של האפליקציה (האפליקציה מראה רק כחול עד שהדף מצויר),
   והאפליקציה מבקשת אותה שוב (yamSplashAgain) כשחוזרים אליה אחרי זמן ארוך ברקע */
(function(){var el=document.getElementById('yi2');if(!el)return;
  var tpl=el.cloneNode(true),p={};
  function calm(){try{p=JSON.parse(localStorage.getItem('yamh_prefs')||'{}')||{};}catch(e){p={};}
    return (p.a11y&&p.a11y.calm)||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);}
  function play(el){
    el.querySelector('.yi2t').textContent=p.lang==='en'?'Shared shopping list · Price comparison':'רשימת קניות משותפת · השוואת מחירים';
    el.hidden=false;
    var done=function(){if(el.parentNode)el.remove();};
    el.addEventListener('animationend',function(e){if(e.target===el&&e.animationName==='yi2out')done();});
    el.addEventListener('click',function(){el.style.animation='yi2out .35s cubic-bezier(.7,0,.25,1) forwards';setTimeout(done,400);});
    setTimeout(done,4300);}
  try{var ua=navigator.userAgent||'',v=/YamShoppingApp\/(\d+)\.(\d+)/.exec(ua),native=v&&+v[1]===2&&+v[2]===0;
    var quiet=calm();
    var seen=false;try{seen=sessionStorage.getItem('yi2seen')==='1';sessionStorage.setItem('yi2seen','1');}catch(e){}
    /* בבדיקות אוטומטיות (navigator.webdriver) לא מכסים את המסך, אלא אם ביקשו ?splash */
    var auto=navigator.webdriver&&!/[?&]splash\b/.test(location.search);
    if(native||quiet||seen||auto||/[?&]noSplash\b/.test(location.search))el.remove();else play(el);
  }catch(e){el.remove();}
  window.yamSplashAgain=function(){try{if(calm()||document.getElementById('yi2'))return;var n=tpl.cloneNode(true);document.body.appendChild(n);play(n);}catch(e){}};
})();
/* 🧩 קובץ קוד שלא נטען (קליטה חלשה / סינון) נרשם כאן — כדי שיומן התקלות יראה תקלה אחת ברורה ("קובץ js/009.js לא נטען"),
   ולא עשר תקלות "חסר רכיב בקוד" שכולן נובעות ממנו, ושהמשתמש יקבל כפתור לטעון מחדש (ראו 026.js) */
/* דצמבר 2026: גם קובץ שהגיע אבל לא רץ בכלל — סינון שהחזיר דף HTML במקום הקוד, או קובץ שנקטע באמצע (SyntaxError בקובץ שלנו).
   קודם זה לא נתפס, וביומן הופיעו רק התוצאות: "onLogout / cfgPick / openChat is not defined" מכמה קבצים באותה דקה */
window.__jsFail=[];window.addEventListener('error',function(e){var t=e&&e.target,f;if(t&&t.tagName==='SCRIPT'&&/\/js\/[^\/?]+\.js/.test(t.src||''))f=t.src;
  else if(e&&e.error&&e.error.name==='SyntaxError'&&/^[^?#]*\/js\/[^\/?]+\.js/.test(String(e.filename||'').replace(location.origin,'')))f=e.filename;
  if(f)window.__jsFail.push(String(f).replace(location.origin,'').replace(/\?.*$/,''));},true);
/* 🛡️ כפתורים ותמונות בלי קוד בתוך ה-HTML (onclick=/onerror= נחסמים ב-CSP): במקום זה data-ui="<פעולה>" / data-gone, ומאזין אחד לכל הדף */
document.addEventListener('click',function(e){var t=e.target&&e.target.closest&&e.target.closest('[data-ui]');if(!t)return;var a=t.getAttribute('data-ui');
  if(a==='unblur')t.style.filter='none';else if(a==='openBO'){if(window.openBO)window.openBO();}else if(a==='pro2'){if(window.pro2)window.pro2.open();}},true);
/* תמונה שלא נטענה: data-gone="1" מוחק אותה, data-gone="parent" מוחק את מה שעוטף אותה */
document.addEventListener('error',function(e){var t=e.target;if(!t||t.tagName!=='IMG'||!t.hasAttribute('data-gone'))return;var r=t.getAttribute('data-gone')==='parent'?t.parentNode:t;if(r&&r.parentNode)r.remove();},true);
/* 🧩 "מה יופיע אצלי" (דצמבר 2026): כל משתמש בוחר מה מוצג במסך. מי שחדש במכשיר מתחיל ב"פשוט", מי שכבר השתמש כאן מתחיל ב"מלא" (כמו שהיה).
   שום דבר לא נמחק — מה שמכבים רק לא מוצג, ונשאר זמין בתפריט. כאן (לפני הציור) כדי שלא יקפצו כפתורים ויעלמו */
/* 📲 מכשיר חדש לגמרי (לפני שהאתר שמר בו משהו) — בשביל ההצעה להוריד את האפליקציה בכניסה הראשונה (js/105-getapp.js) */
try{window.__fresh105=!(localStorage.getItem('yamh_app_v1')||localStorage.getItem('yamh_prefs')||localStorage.getItem('yam_view97'));}catch(e){window.__fresh105=false;}
/* קישור עם מטרה (הצטרפות לרשימה, הרשמה, הורדה ישירה וכו') — נבדק כאן, לפני שהקוד מנקה את הכתובת */
window.__link105=!!(location.hash&&location.hash!=='#')||/[?&](apk|offapk|appunf|signup|nid|tab|view|th|a)(=|&|$)/i.test(location.search);
window.VIEW97={keys:['cal','favs','sel','sharesite','off','chat','yami','tips'],simple:['cal','sel','sharesite','off','tips'],
  get:function(){var v=null;try{v=JSON.parse(localStorage.getItem('yam_view97')||'null');}catch(e){}
    if(!v||!v.m){var old=false;try{old=!!(localStorage.getItem('yamh_app_v1')||localStorage.getItem('yamh_prefs'));}catch(e){}
      v={m:old?'full':'simple',h:[],auto:1};try{localStorage.setItem('yam_view97',JSON.stringify(v));}catch(e){}}
    return v;},
  hidden:function(v){v=v||this.get();return v.m==='full'?[]:v.m==='simple'?this.simple.slice():(v.h||[]);},
  apply:function(v){v=v||this.get();var h=this.hidden(v),c=document.documentElement.classList;this.keys.forEach(function(k){c.toggle('hv97-'+k,h.indexOf(k)>=0);});c.toggle('yt97',!!v.top);},
  set:function(v){try{localStorage.setItem('yam_view97',JSON.stringify(v));}catch(e){}this.apply(v);}};
/* 📴 באפליקציה האופליין הסנכרון הוא העיקר — גם ב"פשוט" כפתור הסנכרון למעלה נשאר */
if(/YamShoppingOffline\//.test(navigator.userAgent||''))VIEW97.simple=VIEW97.simple.filter(function(k){return k!=='off';});
try{VIEW97.apply();}catch(e){}
