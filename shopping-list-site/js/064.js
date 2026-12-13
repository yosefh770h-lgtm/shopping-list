
(function(){
const $66=s=>document.querySelector(s);
const ls66=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k)||'';if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch(e){return '';}};
const inApp=/YamShoppingApp\//.test(navigator.userAgent||'');
/* מה האפליקציה בטלפון יודעת לעשות (מגרסה 1.3): עדכון מתוך האפליקציה והתראות בטלפון */
const nat=()=>{try{return window.YamApp&&typeof YamApp.appInfo==='function'?JSON.parse(YamApp.appInfo()||'{}'):null;}catch(e){return null;}};

/* ---------- 📐 גודל תצוגה ---------- */
function applyView66(){const v=prefs.view66||'auto';size66(v);const r=document.documentElement;
  r.classList.toggle('norail66',!!prefs.noRail66);r.classList.toggle('rail66',prefs.noRail66===false);r.classList.toggle('nosugg66',!!prefs.noSugg66);}
window.applyView66=applyView66;
applyView66();
const devName=()=>{const n=nat();const r=document.documentElement;const kind=r.classList.contains('dev66-tab')?T('טאבלט','Tablet'):r.classList.contains('dev66-pc')?T('מחשב','Computer'):T('טלפון','Phone');
  return kind+(n&&n.model?' · '+n.model:'')+' · '+T('מסך ','screen ')+Math.round(innerWidth)+'×'+Math.round(innerHeight);};
function openView66(){
  const v=prefs.view66||'auto',auto=size66('auto');size66(v);
  const autoTxt=auto==='xs'?T('קטן מאוד','extra small'):auto==='s'?T('קטן','small'):T('רגיל','normal');
  const opts=[['auto','📱 '+T('אוטומטי','Automatic'),T('לפי המסך שלך — עכשיו: ','Fits your screen — now: ')+autoTxt],['normal','🔤 '+T('רגיל','Normal'),T('הגודל הרגיל','Default size')],
    ['small','🔍 '+T('מסך קטן','Small screen'),T('הכל קטן יותר — נכנס יותר במסך','Everything smaller')],['xsmall','🔎 '+T('קטן מאוד','Extra small'),T('למסכים קטנים במיוחד','For very small screens')]];
  const chk=(id,on,txt)=>'<label class="radio"><input type="checkbox" data-v66="'+id+'"'+(on?' checked':'')+'> '+txt+'</label>';
  const a=prefs.a11y||{};
  const b=openSheet('📐 '+T('גודל תצוגה ונוחות','Display size & comfort'),'<div class="v66"><p class="dev66">'+esc(devName())+'</p>'+
    '<div class="opt66">'+opts.map(([k,l,d])=>'<button type="button" data-sz66="'+k+'" class="'+(k===v?'on':'')+'">'+l+'<small>'+esc(d)+'</small></button>').join('')+'</div>'+
    (a.size?'<p class="muted-note">♿ '+T('בנגישות בחרת טקסט גדול — הוא קובע את הגודל. אפשר לשנות ב"נגישות".','Accessibility text size is on and takes priority.')+'</p>':'')+
    '<h4>🧹 '+T('מה להציג במסך','What to show')+'</h4>'+
    chk('tick',!prefs.noTick66,T('ההסבר "מסמנים ✓ ליד מה שקנית"','The "tick ✓ what you bought" tip'))+
    chk('sugg',!prefs.noSugg66,T('הצעות לקנייה (מה כנראה נגמר, קנייה קודמת, הצעות של יאמי)','Shopping suggestions'))+
    '<button type="button" class="mini" data-sg98open style="margin:2px 0 8px">💡 '+T('אילו מוצרים יאמי מציעה, וכל כמה זמן','Which items Yami suggests, and how often')+'</button>'+
    chk('favs',!state.hideFavs,T('שורת המוצרים הקבועים ⭐','Favourites row ⭐'))+
    chk('rail',prefs.noRail66===false,T('הכפתורים בצד (מלאי, לבית, קבלה)','Side buttons (stock, add, receipt)'))+
    '<p class="muted-note">'+T('נשמר במכשיר הזה.','Saved on this device.')+'</p>'+plans66()+'</div>');
  b.onclick=e=>{if(e.target.closest('[data-sg98open]')){openSugg98();return;}const pd=e.target.closest('[data-pdel66]');if(pd){planDel(pd.dataset.pdel66);save();try{render();}catch(x){}openView66();flash('🗑️ '+T('התוכנית נמחקה','Plan deleted'));return;}
    const s=e.target.closest('[data-sz66]');if(!s)return;prefs.view66=s.dataset.sz66;savePrefs();applyView66();openView66();
    flash('📐 '+T('גודל התצוגה עודכן','Display size updated'));};
  b.onchange=e=>{const k=e.target.dataset.v66,on=e.target.checked;if(!k)return;
    if(k==='tick')prefs.noTick66=!on;
    if(k==='sugg'){prefs.noSugg66=!on;state.hideBotTips=!on;save(true);try{applyBotTips();}catch(x){}}
    if(k==='favs'){state.hideFavs=!on;if(on)state.favHidden=[];save(true);}
    if(k==='rail')prefs.noRail66=!on;
    if(k==='plans'){state.noPlans=!on;if(!on)Object.keys(state.plans||{}).forEach(planDel);save();openView66();}
    savePrefs();applyView66();try{render();}catch(x){}};
}
/* 📋 התוכניות ליום ששמרו אצל יאמי — רואים, מוחקים, או מכבים לגמרי (אז גם יאמי לא שומרת חדשות). עובר לכל המכשירים */
function plans66(){const DN=[T('ראשון','Sunday'),T('שני','Monday'),T('שלישי','Tuesday'),T('רביעי','Wednesday'),T('חמישי','Thursday'),T('שישי','Friday'),T('שבת','Saturday')];
  const ds=Object.keys(state.plans||{}).filter(d=>(state.plans[d]||[]).length).sort();
  return '<h4>📋 '+T('תוכניות ליום מיאמי','Day plans from Yami')+'</h4>'+
    '<label class="radio"><input type="checkbox" data-v66="plans"'+(state.noPlans?'':' checked')+'> '+T('להציג "תוכנית להיום" ולתת ליאמי לשמור תוכניות ליום','Show "today\'s plan" and let Yami save day plans')+'</label>'+
    (ds.length?ds.map(d=>'<div class="plrow66"><span><b>'+(T('יום ','')+esc(DN[d]||d))+':</b> '+state.plans[d].map(esc).join(', ')+'</span><button type="button" data-pdel66="'+esc(d)+'" aria-label="'+T('למחוק','Delete')+'">🗑️</button></div>').join('')
      :'<p class="muted-note">'+T('אין תוכניות שמורות.','No saved plans.')+'</p>')+
    '<p class="muted-note">'+T('נשמר בחשבון — בכל המכשירים וברשימה המשותפת.','Saved to your account — on all devices.')+'</p>';}
window.openView66=openView66;
/* בתפריט ⚙️ ← תצוגה והגדרות */
(function(){const m=$66('#hMenu');if(!m||$66('#miView66'))return;const btn=document.createElement('button');btn.id='miView66';
  btn.innerHTML='📐<span>'+T('גודל תצוגה ומה להציג','Display size & what to show')+'</span>';btn.onclick=()=>{m.classList.remove('open');openView66();};
  const g=m.querySelector('details.mgrp[data-g="view"] .mgbody');if(g)g.insertBefore(btn,g.firstChild);else m.appendChild(btn);})();
/* ✕ ליד "מסמנים ✓ ליד מה שקנית" */
document.addEventListener('click',e=>{const x=e.target.closest('[data-tickx66]');if(!x)return;e.stopPropagation();prefs.noTick66=true;savePrefs();try{renderList();}catch(er){}
  flash('👍 '+T('ההסבר הוסתר — אפשר להחזיר ב⚙️ ← גודל תצוגה ומה להציג','Tip hidden — bring it back in ⚙️ → Display'));},true);
/* הסתרת ההצעות: בפעמון, ביאמי, וברשימה ריקה */
if(typeof notifySugg==='function'){const _ns=notifySugg;notifySugg=function(){if(prefs.noSugg66)return;return _ns.apply(this,arguments);};}
if(typeof v7Offers==='function'){const _o7=v7Offers;v7Offers=function(){if(prefs.noSugg66)return;return _o7.apply(this,arguments);};}
if(typeof v8Offers==='function'){const _o8=v8Offers;v8Offers=function(){if(prefs.noSugg66)return;return _o8.apply(this,arguments);};}

/* ---------- ✨ גרסה חדשה של האתר: האפליקציה (והאתר) מתעדכנים לבד ----------
   בודקים מול השרת אם הדף השתנה (ETag). כשחוזרים לאפליקציה ויש גרסה חדשה — טוענים אותה מחדש, רק כשלא באמצע הקלדה או חלון פתוח.
   אחרת מופיע כפתור קטן "לעדכן עכשיו". הרשימות שמורות בטלפון ובשרת, כך ששום דבר לא הולך לאיבוד. */
const UPD={base:'',hiddenAt:0,shown:false,busy:false};
/* אותה גרסה של הדף מקבלת ETag קצת אחר לפי הדחיסה ("...-zstd" / "...-gzip" / בלי), ולפעמים W/ מלפנים — למשל כשסינון או רשת מבקשים דחיסה אחרת.
   בלי הניקוי הזה הופיע "✨ יש גרסה חדשה" גם כשלא עלה שום עדכון */
function verKey66(s){return String(s||'').replace(/^W\//,'').replace(/-(zstd|gzip|br|deflate)"$/,'"');}
async function sig(){try{const r=await fetch('/',{method:'HEAD',cache:'no-store',credentials:'same-origin'});if(!r.ok)return '';
  return verKey66(r.headers.get('etag')||r.headers.get('last-modified')||'');}catch(e){return '';}}
function busy66(){const a=document.activeElement;if(a&&(a.tagName==='TEXTAREA'||(a.tagName==='INPUT'&&!/^(checkbox|radio|button)$/.test(a.type)))&&a.value)return true;
  if(document.querySelector('.overlay.open,.qp15.open,#updPop:not([hidden]),.ybpop:not([hidden])'))return true;
  /* 📡 חיבור בלוטות' לאפליקציה האופליין שטעינה מחדש הייתה מנתקת בלי חיבור חוזר לבד (js/087-offsync.js) — מציגים "יש גרסה חדשה" במקום */
  try{if(typeof window.offSyncBusy==='function'&&window.offSyncBusy())return true;}catch(e){}
  /* 🛍️ מצב קנייה, חלון שמחכה לתשובה, או מיקרופון / מצלמה שעובדים עכשיו (הקלטה, סריקה) */
  if([...document.querySelectorAll('#shop26:not([hidden]),[aria-modal="true"]:not([hidden])')].some(e=>e.getClientRects().length))return true;
  if(MEDIA66.some(m=>m.getTracks().some(k=>k.readyState==='live')))return true;
  const t=$66('#botText');return !!(t&&t.value.trim());}
/* זוכרים מיקרופון / מצלמה שנפתחו, כדי לא לטעון מחדש באמצע הקלטה או סריקה */
const MEDIA66=[];
try{const md=navigator.mediaDevices,g=md&&md.getUserMedia;if(g)md.getUserMedia=function(){return g.apply(md,arguments).then(s=>{MEDIA66.push(s);if(MEDIA66.length>8)MEDIA66.shift();return s;});};}catch(e){}
/* 🔄 דצמבר 2026: לפני הטעינה מחדש מבקשים מה-Service Worker (sw.js, yam-fresh-home) להוריד עכשיו את הגרסה החדשה עם כל קבצי ה-js שלה.
   בלי זה, בקליטה חלשה הטעינה מחדש פתחה שוב את העותק הישן מהשמור (אחרי 1.5 שניות), והמכשיר נשאר על גרסה ישנה.
   Service Worker ישן שלא מכיר את הבקשה לא עונה — אחרי 5 שניות טוענים בכל זאת, כמו קודם */
function fresh66(){return new Promise(ok=>{try{const c=navigator.serviceWorker&&navigator.serviceWorker.controller;if(!c||typeof MessageChannel==='undefined')return ok(false);
  const ch=new MessageChannel(),t=setTimeout(()=>ok(false),5000);ch.port1.onmessage=e=>{clearTimeout(t);ok(!!(e.data&&e.data.ok));};c.postMessage({type:'yam-fresh-home'},[ch.port2]);}catch(e){ok(false);}});}
/* auto: טעינה לבד (לא מהכפתור) — אם בזמן ההורדה המשתמש התחיל להקליד / פתח חלון, לא טוענים ומציגים "יש גרסה חדשה" */
async function reload66(auto){try{navigator.serviceWorker&&navigator.serviceWorker.getRegistration().then(r=>r&&r.update()).catch(()=>{});}catch(e){}
  await fresh66();if(auto===true&&busy66()){pill66();return;}
  ls66('yam_upd66',String(Date.now()));setTimeout(()=>location.reload(),150);}
/* עדכון לבד — לכל היותר פעמיים לאותה גרסה ברבע שעה. אם אחרי זה המכשיר עדיין על הגרסה הישנה (סינון, קליטה) — רק הכפתור, בלי טעינות חוזרות */
function canAuto66(s){if(busy66())return false;let r=null;try{r=JSON.parse(ls66('yam_auto66')||'null');}catch(e){}
  return !(r&&r.s===s&&Date.now()-r.t<15*60000&&r.n>=2);}
function auto66(s){let r=null;try{r=JSON.parse(ls66('yam_auto66')||'null');}catch(e){}
  const n=r&&r.s===s&&Date.now()-r.t<15*60000?r.n+1:1;ls66('yam_auto66',JSON.stringify({s,n,t:Date.now()}));reload66(true);}
function pill66(){if(UPD.shown||$66('#upd66'))return;UPD.shown=true;const d=document.createElement('div');d.id='upd66';d.setAttribute('role','status');
  d.innerHTML='<span>✨ '+T('יש גרסה חדשה','A new version is ready')+'</span><button type="button" class="go">'+T('לעדכן עכשיו','Update now')+'</button><button type="button" class="x" aria-label="'+T('אחר כך','Later')+'">✕</button>';
  document.body.appendChild(d);requestAnimationFrame(()=>requestAnimationFrame(()=>d.classList.add('show')));
  d.querySelector('.go').onclick=()=>reload66();d.querySelector('.x').onclick=()=>{d.classList.remove('show');setTimeout(()=>d.remove(),400);};}
/* resumed: חזרו לאפליקציה אחרי הפסקה, או עברו עכשיו למסך אחר — אז אפשר לטעון מחדש לבד */
async function check66(resumed){if(UPD.busy||!navigator.onLine)return;UPD.busy=true;UPD.at=Date.now();
  try{const s=await sig();if(!s)return;if(!UPD.base){UPD.base=s;return;}if(s===UPD.base)return;UPD.next=s;
    if(resumed&&canAuto66(s))auto66(s);else pill66();}finally{UPD.busy=false;}}
window.check66=check66;
/* 🔄 מעבר בין מסכים (setTab, js/006.js): כמו מעבר בין דפים באתר רגיל — אם עלתה גרסה חדשה, היא נטענת עכשיו ונפתח אותו מסך (js/102-restore.js).
   כך גם מכשיר שלא סוגרים אף פעם את האפליקציה, או שהתעלמו בו מ"יש גרסה חדשה", מגיע לגרסה האחרונה. בודקים מול השרת לכל היותר פעם בשתי דקות */
window.onScreen66=function(){if(OFF_APP||!(location.protocol==='https:'||/^(localhost|127\.)/.test(location.hostname)))return;
  if(UPD.next&&UPD.next!==UPD.base){if(canAuto66(UPD.next))auto66(UPD.next);return;}
  if(!UPD.busy&&Date.now()-(UPD.at||0)>120000)check66(true);};
window.fresh66=fresh66;window.UPD66=UPD;
/* הדף נפתח מהעותק השמור (מהיר), ובשרת כבר יש גרסה חדשה יותר — היא נשמרה לפתיחה הבאה.
   מציגים "✨ יש גרסה חדשה", ו-UPD.base מקבל את הגרסה שפתוחה עכשיו — כך שכשחוזרים לאפליקציה היא מתעדכנת לבד (check66) */
window.onNewVer66=function(d){if(d&&d.served)UPD.base=verKey66(d.served);if(d&&d.latest&&verKey66(d.latest)===UPD.base)return;if(d&&d.latest)UPD.next=verKey66(d.latest);pill66();};
if(window.__yamNewVer)window.onNewVer66(window.__yamNewVer);
if(location.protocol==='https:'||/^(localhost|127\.)/.test(location.hostname)){
  setTimeout(()=>check66(false),4000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){UPD.hiddenAt=Date.now();return;}
    if(UPD.hiddenAt&&Date.now()-UPD.hiddenAt>20000)check66(true);else check66(false);});
  setInterval(()=>{if(!document.hidden)check66(false);},20*60000);
  addEventListener('online',()=>check66(false));}
/* אחרי עדכון: הודעה קטנה */
{const t=+ls66('yam_upd66');if(t){ls66('yam_upd66',null);window.__updAt=t;if(Date.now()-t<60000)setTimeout(()=>flash('✨ '+T('האפליקציה עודכנה לגרסה החדשה','Updated to the latest version')),1200);}}

/* ---------- 🆕 "מה חדש באתר" גם למי שלא נכנס לחשבון (למשל רק הוריד את האפליקציה) ---------- */
async function guestNews66(force){if(!sb)return;const prof=authUser&&!authUser.is_anonymous;if(prof&&!force)return;
  let seen=ls66('yam_news66');if(!seen&&!force){ls66('yam_news66',new Date().toISOString());return;}
  try{const {data,error}=await sb.rpc('updates_public');if(error||!Array.isArray(data)||!data.length)return;
    const list=force?data.slice(0,5):data.filter(u=>u.created_at>seen).slice(0,5);if(!list.length){if(force)flash(T('אין עדכונים חדשים 🙂','Nothing new 🙂'));return;}
    if($66('#updPop')&&!$66('#updPop').hidden)return;showUpdates(list);ls66('yam_news66',data[0].created_at);}catch(e){}}
window.guestNews66=guestNews66;
setTimeout(()=>{if(!authUser||authUser.is_anonymous)guestNews66(false);},6000);
{const ok=$66('#updOk'),old=ok&&ok.onclick;if(ok)ok.onclick=async function(){ls66('yam_news66',new Date().toISOString());if(authUser&&!authUser.is_anonymous)return old&&old.apply(this,arguments);$66('#updPop').hidden=true;flash('✔ '+T('תודה! 🙂','Thanks! 🙂'));};}
/* קישור מהתראה בטלפון: ?whatsnew=1 */
if(/[?&]whatsnew=1/.test(location.search)){try{history.replaceState(null,'',location.pathname+location.hash);}catch(e){}
  setTimeout(async()=>{if(authUser&&!authUser.is_anonymous&&typeof checkUpdates==='function'&&await checkUpdates())return;guestNews66(true);},2500);}

/* ---------- 🔄 עדכון האפליקציה לאנדרואיד מתוך האפליקציה (מגרסה 1.3) ---------- */
const ST={start:T('מתחילים…','Starting…'),download:T('מורידים את הגרסה החדשה','Downloading the new version'),verify:T('בודקים את הקובץ…','Checking the file…'),
  install:T('מתקינים… עוד רגע אנדרואיד ישאל "לעדכן?" — לוחצים "עדכון"','Installing… tap "Update" when Android asks'),confirm:T('לוחצים "עדכון" בחלון של אנדרואיד','Tap "Update" in the Android window'),
  done:T('✅ האפליקציה עודכנה! היא תיפתח מחדש','✅ Updated!'),perm:T('פעם אחת בלבד: מדליקים "לאפשר ממקור זה" וחוזרים לכאן — העדכון ימשיך לבד','One time only: allow "from this source" and come back'),
  latest:T('✅ כבר יש לך את הגרסה הכי חדשה','✅ You already have the latest version'),
  /* 📦 2.3: הקובץ נשמר באפליקציה — המשתמש בוחר מה לעשות איתו */
  saved:T('📦 הקובץ של הגרסה החדשה ירד ונשמר באפליקציה. בוחרים למטה מה לעשות איתו','📦 The new version file downloaded and is saved in the app. Choose below what to do with it'),
  shared:T('📤 בוחרים לאן לשלוח את הקובץ','📤 Choose where to send the file'),stored:T('💾 הקובץ נשמר בתיקיית "הורדות" של הטלפון','💾 Saved to the phone\'s Downloads folder'),
  deleted:T('🗑️ הקובץ נמחק','🗑️ File deleted'),cancel:T('העדכון בוטל. אפשר לנסות שוב מתי שרוצים','Update cancelled — try again any time'),
  error:T('⚠️ העדכון לא הצליח — בודקים את האינטרנט ומנסים שוב','⚠️ Update failed — check the internet and try again'),
  /* 🛡️ סינון (נטפרי וכדומה) עצר את הקובץ: חסימה (418/403), הפניה לדף החסימה, או דף חסימה במקום הקובץ.
     בנטפרי כל קובץ חדש נבדק לפני שמותר להוריד אותו, אז גרסה שיצאה עכשיו יכולה להיחסם לכמה שעות */
  filter:T('🛡️ הסינון (למשל נטפרי) עוד לא אישר את הקובץ של הגרסה החדשה. כל קובץ חדש עובר אצלם בדיקה, וזה לוקח לפעמים כמה שעות. מנסים שוב מאוחר יותר, ואם זה לא מסתדר אפשר לבקש מהסינון לאשר את ההורדה מ-yamshopping.com. האפליקציה הנוכחית ממשיכה לעבוד כרגיל',
    '🛡️ Your content filter (e.g. NetFree) has not approved the new version file yet. New files are reviewed first, which can take a few hours. Try again later, or ask the filter to approve the download from yamshopping.com. The current app keeps working as usual')};
const filterErr66=m=>/^(http_(418|403|451)|bad_redirect|bad_file)\b/.test(String(m||''));
/* 📦 הקובץ ירד ונבדק, אבל אנדרואיד סירב להתקין. עד עכשיו הופיע "בודקים את האינטרנט" — וזה לא קשור לאינטרנט.
   install_<מספר> מגיע מ-PackageInstaller: 2 = נחסם (סינון כמו הדרן שמנהל את הטלפון, או "חוסם אוטומטי" של סמסונג), 5 = האפליקציה הותקנה ממקור אחר (חתימה אחרת), 6 = אין מקום.
   גם שגיאה בפתיחת ההתקנה עצמה (SecurityException / restriction) = הטלפון לא מרשה להתקין */
const instErr66=m=>{m=String(m||'');
  if(/^no_file\b/.test(m))return T('📦 הקובץ כבר לא שמור באפליקציה. מורידים שוב','📦 The file is no longer saved. Download again');
  if(/^share_failed\b/.test(m))return T('📤 לא נמצאה אפליקציה לשתף איתה את הקובץ','📤 No app found to share the file with');
  if(/^downloads_old_android\b/.test(m))return T('💾 בגרסת אנדרואיד הזו אי אפשר לשמור בהורדות מכאן. אפשר "לשתף" ולבחור את מנהל הקבצים','💾 Not possible on this Android version. Use "Share" and pick your file manager');
  if(/^downloads_/.test(m))return T('💾 השמירה בהורדות לא הצליחה. אפשר "לשתף" ולבחור את מנהל הקבצים','💾 Could not save to Downloads. Use "Share" instead');
  /* הבקשה לאנדרואיד הגיעה משובשת (נמצא ב-S22 עם סינון הדרן). מגרסה 2.2 האפליקציה פותחת לבד את מסך ההתקנה הרגיל */
  if(/Invalid install mode/i.test(m))return T('🛡️ הקובץ ירד, אבל הטלפון לא נתן לאפליקציה לפתוח את ההתקנה (כנראה בגלל הסינון שמנהל את הטלפון). אפשר להוריד את הגרסה החדשה מ-yamshopping.com בדפדפן ולהתקין, או לבקש מהסינון לאשר את העדכון. האפליקציה הנוכחית ממשיכה לעבוד כרגיל',
    '🛡️ Downloaded, but the phone did not let the app start the install (probably the filter that manages the phone). Download the new version from yamshopping.com in the browser, or ask the filter to approve it. The current app keeps working');
  if(/^install_2\b|restrict|block|polic|not allowed|DISALLOW|Security|permission/i.test(m))return T('🛡️ הקובץ ירד, אבל הטלפון לא מרשה להתקין אותו. זה קורה כשיש סינון שמנהל את הטלפון (למשל הדרן) — הוא מאשר כל אפליקציה וכל גרסה בנפרד — או כש"חוסם אוטומטי" של סמסונג דלוק. מבקשים מהסינון לאשר את הגרסה החדשה של "רשימת קניות" ומנסים שוב. האפליקציה הנוכחית ממשיכה לעבוד כרגיל',
    '🛡️ The file downloaded, but the phone does not allow installing it. A filter that manages the phone (or Samsung Auto Blocker) is blocking it. Ask the filter to approve the new version and try again. The current app keeps working');
  /* 🛠️ 2.3: דרכי ההתקנה לבחירה */
  if(/^root_denied\b/.test(m))return T('🔑 אפליקציית הרוט לא אישרה. מאשרים לרשימת קניות בחלון של הרוט ומנסים שוב, או בוחרים דרך אחרת','🔑 The root app did not allow it. Allow it and try again, or pick another way');
  if(/^root_/.test(m))return T('🔑 ההתקנה דרך רוט נכשלה. אפשר לבחור דרך אחרת למטה','🔑 Installing with root failed. Pick another way below')+' ('+m.slice(5,65)+')';
  if(/^system_installer\b/.test(m))return T('📲 מסך ההתקנה של אנדרואיד לא נפתח. אפשר להוריד בדפדפן ולהתקין','📲 The Android install screen did not open. Download in the browser instead');
  if(/^install_5\b/.test(m))return T('📦 האפליקציה שבטלפון הותקנה ממקור אחר (למשל חנות של הסינון), ולכן אי אפשר לעדכן אותה מכאן. מעדכנים מאותו מקום שממנו הותקנה','📦 This app was installed from another source (e.g. the filter\'s store), so update it from there');
  if(/^install_6\b/.test(m))return T('📦 אין מספיק מקום בטלפון. מפנים קצת מקום ומנסים שוב','📦 Not enough storage on the phone. Free some space and try again');
  if(/^install_/.test(m))return T('📦 הקובץ ירד, אבל ההתקנה בטלפון נכשלה','📦 Downloaded, but installing failed')+' ('+m.slice(0,60)+')';
  return '';};
function openNatUpd66(){
  const n=nat();if(!n||!n.selfUpdate){if(window.openApkUpd56)openApkUpd56();return;}
  const b=openSheet('🔄 '+T('עדכון האפליקציה','Update the app'),'<div class="nu66 apks53"><div id="nuInfo66"></div>'+
    '<p class="muted-note">📱 '+T('הגרסה שלך: ','Your version: ')+'<b>'+esc(n.ver||'')+'</b></p>'+
    '<button type="button" class="go66" id="nuGo66">'+goTxt66(n)+'</button>'+
    '<div class="bar66" hidden><i></i></div><p class="st66" id="nuSt66" role="status" aria-live="polite"></p><p class="muted-note" id="nuDet66" dir="ltr" hidden></p><div id="nuAlt66" hidden></div><div class="saved66" hidden></div>'+
    '<p class="muted-note">'+T('הכל קורה בתוך האפליקציה. הרשימות והחשבון נשארים כמו שהם.','Everything happens inside the app. Your lists and account stay.')+'</p>'+ways66(n)+'</div>');
  savedBoxes66();
  if(window.apkInfo57)apkInfo57(b.querySelector('#nuInfo66'),true);
  const run=(way,btn)=>{if(btn)btn.disabled=true;b.querySelector('.bar66').hidden=false;$66('#nuSt66').textContent=ST.start;
    try{if(way==='auto'||typeof YamApp.installUpdateWith!=='function')YamApp.installUpdate();else YamApp.installUpdateWith(way);}catch(x){$66('#nuSt66').textContent=ST.error;if(btn)btn.disabled=false;}};
  b.querySelector('#nuGo66').onclick=e=>run(way66(n),e.currentTarget);
  b.querySelectorAll('[data-way66]').forEach(x=>x.onclick=e=>{const g=$66('#nuGo66');if(g)g.disabled=true;run(x.dataset.way66,e.currentTarget);});
}
/* 🛠️ דרכים אחרות להתקין — כל אחד בוחר מה שעובד בטלפון שלו. מגרסה 2.3 האפליקציה מדווחת אילו דרכים יש (installWays);
   "להוריד בדפדפן" עובד בכל גרסה. רוט מופיע רק בטלפון שכבר יש בו רוט */
function ways66(n){const w=Array.isArray(n.installWays)?n.installWays:[];
  const row=(way,icon,he,en,nh,ne)=>'<button type="button" class="btn sec" data-way66="'+way+'">'+icon+' '+T(he,en)+'</button><p class="muted-note">'+T(nh,ne)+'</p>';
  return '<details class="ways66"><summary>🛠️ '+T('העדכון לא עובד? דרכים אחרות להתקין','Update not working? Other ways to install')+'</summary>'+
    (w.includes('system')?row('system','📲','מסך ההתקנה של אנדרואיד','Android install screen','הקובץ יורד, ואז נפתח החלון הרגיל של אנדרואיד "לעדכן?". מתאים לטלפונים שבהם העדכון בתוך האפליקציה נתקע.','Downloads the file, then opens the regular Android "Update?" window.'):'')+
    (n.savedUpd?row('keep','📥','רק להוריד את הקובץ (בלי להתקין)','Only download the file (no install)','הקובץ נשמר באפליקציה, ואחר כך בוחרים: להתקין, לשתף לטלפון או למחשב אחר, לשמור בהורדות או למחוק.','The file is saved in the app; then install, share, save to Downloads or delete.'):'')+
    (w.includes('root')?row('root','🔑','התקנה דרך רוט','Install with root','רק לטלפון עם רוט: אפליקציית הרוט תשאל אם לאשר. מתאים למשל לשיאומי שבו רק זה עובד. האפליקציה תיסגר ותתעדכן.','Rooted phones only: your root app will ask to allow it. The app closes and updates.'):'')+
    '<a class="apkdl53" href="'+APK66+'" download="yamshopping.apk">🌐 '+T('להוריד בדפדפן ולהתקין','Download in the browser and install')+'</a>'+
    '<p class="muted-note">'+T('הקובץ יורד בדפדפן של הטלפון. פותחים אותו מההורדות ולוחצים "עדכון". עובד גם כשכל השאר לא.','The file downloads in the phone browser. Open it from downloads and tap "Update".')+'</p>'+
    '<p class="muted-note">🔌 '+T('או מהמחשב בכבל: פותחים את האתר במחשב, ⚙️ הגדרות ← האפליקציה ← 🔌 התקנה בכבל, ומחברים את הטלפון (צריך "ניפוי באגים ב-USB").','Or from a computer by cable: open the site on the computer, ⚙️ Settings → The app → 🔌 Install by cable, and connect the phone (needs USB debugging).')+'</p></details>';}
window.openNatUpd66=openNatUpd66;
/* ---------- 📦 2.3: קובץ העדכון שנשמר באפליקציה ----------
   טלפון שיכול להתקין — מתעדכן ישר כמו תמיד. טלפון שלא (סינון שמנהל את הטלפון, לא אישרו "ממקור זה", ההתקנה נכשלה) —
   הקובץ נשאר שמור, ורואים אותו כאן עם הבחירה: להתקין/לעדכן, לשתף, לשמור בהורדות, למחוק.
   ⚙️ הגדרות ← "עדכוני האפליקציה": בוחרים פעם אחת איך הכפתור "לעדכן" עובד (נשמר במכשיר הזה) */
const WAYS66=[['auto','⬇️','רגיל, בתוך האפליקציה','Regular, inside the app','מומלץ. לוחצים פעם אחת והאפליקציה מתעדכנת.','Recommended. One tap and the app updates.'],
  ['system','📲','מסך ההתקנה של אנדרואיד','Android install screen','הקובץ יורד ונפתח החלון הרגיל של אנדרואיד. לטלפונים שבהם הדרך הרגילה נתקעת.','The file downloads and Android\'s regular window opens.'],
  ['root','🔑','דרך רוט','With root','רק לטלפון עם רוט. אפליקציית הרוט תשאל אם לאשר.','Rooted phones only. Your root app will ask.'],
  ['keep','📥','רק להוריד את הקובץ','Only download the file','הקובץ נשמר באפליקציה, ואז בוחרים: להתקין, לשתף, לשמור בהורדות או למחוק.','The file is kept in the app; then install, share, save or delete.']];
const waysOk66=n=>{const w=Array.isArray(n&&n.installWays)?n.installWays:[];return WAYS66.filter(([k])=>k==='auto'||(k==='keep'?!!(n&&n.savedUpd):w.includes(k)));};
const way66=n=>{const w=prefs.updWay66||(prefs.updMode66==='keep'?'keep':'auto');return waysOk66(n).some(x=>x[0]===w)?w:'auto';};
const goTxt66=n=>way66(n)==='keep'?'📥 '+T('להוריד את הקובץ','Download the file'):'⬇️ '+T('לעדכן עכשיו','Update now');
document.addEventListener('change',e=>{if(e.target.name!=='updWay66')return;prefs.updWay66=e.target.value;delete prefs.updMode66;savePrefs();
  const g=$66('#nuGo66');if(g)g.textContent=goTxt66(nat());flash('💾 '+T('נשמר','Saved'));});
const savedUpd66=()=>{try{const j=window.YamApp&&typeof YamApp.savedUpdate==='function'?YamApp.savedUpdate():'';return j?JSON.parse(j):null;}catch(e){return null;}};
function savedBoxes66(){const f=savedUpd66();document.querySelectorAll('.saved66').forEach(box=>{box.hidden=!f;if(!f){box.innerHTML='';return;}
  const mb=(f.size/1048576).toFixed(1),d=new Date(f.time||Date.now());
  const when=d.toLocaleDateString('he-IL',{day:'numeric',month:'numeric'})+' '+d.toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'});
  box.innerHTML='<h4>📦 '+T('קובץ העדכון שמור באפליקציה','Update file saved in the app')+'</h4>'+
    '<p class="muted-note">'+T('גרסה ','Version ')+'<b>'+esc(f.ver||'')+'</b> · '+mb+' MB · '+T('ירד ב-','downloaded ')+esc(when)+'</p>'+
    '<div class="row66"><button type="button" class="btn" data-sv66="install">📲 '+T('להתקין / לעדכן','Install / update')+'</button>'+
    '<button type="button" class="btn sec" data-sv66="share">📤 '+T('לשתף','Share')+'</button>'+
    '<button type="button" class="btn sec" data-sv66="downloads">💾 '+T('לשמור בהורדות','Save to Downloads')+'</button>'+
    '<button type="button" class="btn sec" data-sv66="delete">🗑️ '+T('למחוק','Delete')+'</button></div>'+
    '<p class="muted-note">'+T('"לשתף" שולח את הקובץ לטלפון אחר, למחשב או לוואטסאפ. אם הטלפון מנוהל ע״י סינון (למשל הדרן), ההתקנה תעבוד רק אחרי שהסינון יאשר את הגרסה.','"Share" sends the file to another phone, a computer or WhatsApp. On a filter-managed phone, installing works only after the filter approves the version.')+'</p>';});}
document.addEventListener('click',e=>{const b=e.target.closest('[data-sv66]');if(!b)return;e.stopPropagation();const w=b.dataset.sv66;
  if(w==='delete'&&!b.dataset.sure){b.dataset.sure='1';b.textContent='🗑️ '+T('בטוח? ללחוץ שוב','Sure? Tap again');return;}
  try{YamApp.savedUpdateDo(w);}catch(x){flash(ST.error);}},true);
/* ⚙️ הגדרות ← "עדכוני האפליקציה": הגרסה, כפתור עדכון, הקובץ השמור, ואיך לעדכן — הכל במסך אחד ומסודר */
const cmp66=(a,b)=>{a=String(a).split('.').map(Number);b=String(b).split('.').map(Number);for(let i=0;i<Math.max(a.length,b.length);i++){const x=a[i]||0,y=b[i]||0;if(x!==y)return x<y?-1:1;}return 0;};
function openAppUpd66(){const n=nat()||{},cur=n.ver||((navigator.userAgent||'').match(/YamShoppingApp\/([0-9.]+)/)||[])[1]||'',ws=waysOk66(n),w=way66(n);
  const b=openSheet('📲 '+T('עדכוני האפליקציה','App updates'),'<div class="nu66 au66">'+
    '<div class="auv66"><div><small>'+T('הגרסה שלך','Your version')+'</small><b>'+esc(cur||'?')+'</b></div><div><small>'+T('הגרסה האחרונה','Latest version')+'</small><b id="auNew66">…</b></div></div>'+
    '<p class="auok66" id="auOk66" hidden>✅ '+T('יש לך את הגרסה העדכנית','You have the latest version')+'</p>'+
    '<button type="button" class="go66" id="auGo66" hidden></button>'+
    '<p class="st66" id="nuSt66" role="status" aria-live="polite"></p><div class="saved66" hidden></div>'+
    (ws.length>1?'<h4 class="auh66">'+T('איך לעדכן','How to update')+'</h4><div class="auw66" role="radiogroup">'+
      ws.map(([k,ic,he,en,nh,ne])=>'<label class="auo66"><input type="radio" name="updWay66" value="'+k+'"'+(k===w?' checked':'')+'><span><b>'+ic+' '+T(he,en)+'</b><small>'+T(nh,ne)+'</small></span></label>').join('')+'</div>'+
      '<p class="muted-note">'+T('נשמר במכשיר הזה.','Saved on this device.')+'</p>':'')+
    '<div class="aul66"><a href="'+APK66+'" download="yamshopping.apk">🌐 '+T('להוריד בדפדפן','Download in the browser')+'</a><a href="/#usb" data-usb101="reg">🔌 '+T('בכבל מהמחשב','By cable from a computer')+'</a></div></div>');
  savedBoxes66();
  (window.apkVer57?apkVer57():Promise.resolve(null)).then(v=>{const nw=$66('#auNew66'),go=$66('#auGo66');if(!nw||!go)return;const lv=v&&v.version||'';nw.textContent=lv||cur;
    const newer=lv&&cur&&cmp66(cur,lv)<0;$66('#auOk66').hidden=!!newer||!lv;go.hidden=!newer;if(!newer)return;nw.classList.add('new66');
    go.textContent=(way66(n)==='keep'?'📥 '+T('להוריד את גרסה ','Download version '):'⬇️ '+T('לעדכן לגרסה ','Update to version '))+lv;
    go.onclick=()=>{if(n.selfUpdate)openNatUpd66();else if(window.openApkUpd56)openApkUpd56();else location.href=APK66;};});}
window.openAppUpd66=openAppUpd66;
if(inApp&&(nat()||{}).savedUpd){
  /* "יראה למפרע שזה ירד": פעם אחת לכל קובץ שמור — הודעה קצרה בפתיחה */
  setTimeout(()=>{const f=savedUpd66();if(!f||ls66('yam_saved66')===String(f.time))return;ls66('yam_saved66',String(f.time));
    flash('📦 '+T('קובץ העדכון ('+(f.ver||'')+') ירד ושמור — ⚙️ ← עדכוני האפליקציה','Update file ('+(f.ver||'')+') is saved — ⚙️ → App updates'));},5000);}
/* 🧭 כשהעדכון מתוך האפליקציה נכשל בגלל סינון או בגלל הטלפון — דרך אחרת, בלחיצה:
   "להוריד בדפדפן" פותח את הקובץ בדפדפן של הטלפון (גם בגרסאות 2.0/2.1, שאין בהן את העקיפה של 2.2), ושם מתקינים כרגיל.
   אם הסינון חוסם — בדפדפן מופיע דף החסימה שלו, ומשם אפשר לבקש ממנו לאשר את הקובץ. "להעתיק קישור" = לשלוח לסינון בבקשת אישור */
const APK66='https://www.yamshopping.com/download/yamshopping.apk';
function altUpd66(err){const box=$66('#nuAlt66');if(!box)return;
  /* 📦 2.3: הקובץ כבר שמור באפליקציה — הבחירה (להתקין/לשתף/לשמור בהורדות) מופיעה בתיבה שלו, בלי להוריד שוב בדפדפן */
  const f=filterErr66(err),ins=!f&&!!instErr66(err)&&!/^install_(5|6)\b|^root_|^(no_file|share_failed|downloads_)/.test(String(err||''))&&!savedUpd66();
  box.hidden=!(f||ins);if(box.hidden){box.innerHTML='';return;}
  box.innerHTML='<a class="apkdl53" href="'+APK66+'" download="yamshopping.apk">⬇️ '+T('להוריד בדפדפן ולהתקין','Download in the browser and install')+'</a>'+
    '<p class="muted-note">'+(f?T('אם גם בדפדפן מופיע דף חסימה — שם אפשר לבקש מהסינון לאשר את הקובץ. או להעתיק את הקישור ולשלוח לסינון:','If the browser shows a block page, request approval there. Or copy the link and send it to your filter:')
      :T('הקובץ יירד בדפדפן של הטלפון. פותחים אותו מההורדות ולוחצים "עדכון". הרשימות והחשבון נשארים.','The file downloads in the phone browser. Open it from downloads and tap "Update".'))+'</p>'+
    (f?'<button type="button" class="btn sec" id="nuCopy66">📋 '+T('להעתיק את הקישור לקובץ','Copy the file link')+'</button>':'');
  const cp=box.querySelector('#nuCopy66');if(cp)cp.onclick=async()=>{try{await navigator.clipboard.writeText(APK66);flash('✅ '+T('הקישור הועתק','Link copied'));}catch(e){cp.outerHTML='<p class="muted-note" dir="ltr" style="user-select:all;word-break:break-all">'+APK66+'</p>';}};
  /* "מה חדש" למעלה ארוך — מגלגלים לכפתורים, שיראו אותם בלי לחפש */
  try{box.scrollIntoView({block:'end'});}catch(e){}}
/* האפליקציה מדווחת לאתר איך העדכון מתקדם, ומה ענו על ההרשאה להתראות */
window.yamNat66=function(kind,a,b,c){
  if(kind==='perm'){if(typeof window.__yamPerm66==='function')window.__yamPerm66(a);return;}
  /* 🔋 2.1: חזרו מחלון "חיסכון סוללה" */
  if(kind==='battery'){if(a==='ok')flash('✅ '+T('מעולה! ההתראות יגיעו גם כשהאפליקציה סגורה','Great! Notifications will arrive even when the app is closed'));try{renderNotif();}catch(e){}return;}
  if(kind==='release'){if(typeof window.__rel69==='function')window.__rel69(a);return;}
  if(kind!=='update')return;const st=$66('#nuSt66'),bar=document.querySelector('.nu66 .bar66 i'),go=$66('#nuGo66'),det=$66('#nuDet66');
  /* שגיאה אחרי "מתקינים…" בלי קוד install_ = ההתקנה עצמה לא נפתחה (למשל הטלפון לא מרשה) — מסמנים, כדי שלא ייראה כמו בעיית אינטרנט */
  if(a==='error'&&/^(install|confirm)$/.test(window.__updSt66||'')&&!/^install_/.test(String(c||'')))c='install_ex: '+(c||'error');
  window.__updSt66=a;
  if(det){const n=nat()||{};det.hidden=a!=='error';det.textContent=a==='error'?String(c||'error').slice(0,120)+(n.model?' · '+n.model:'')+(n.ver?' · '+n.ver:''):'';}
  altUpd66(a==='error'?c:null);
  let txt=a==='error'?(filterErr66(c)?ST.filter:instErr66(c)||ST.error):(ST[a]||'');if(a==='error'&&window.updFail61)updFail61(c);if(a==='download'&&b>=0)txt+=' · '+b+'%';if(a==='latest'&&c)txt+=' ('+c+')';
  if(st)st.textContent=txt;else if(txt&&/^(done|error|latest|cancel|confirm|perm|saved|stored|deleted)$/.test(a))flash(txt);
  if(bar){bar.style.width=(a==='download'?Math.max(3,b):/^(verify|install|confirm|done|saved)$/.test(a)?100:a==='start'?3:0)+'%';}
  if(go&&/^(error|cancel|latest|saved|deleted)$/.test(a))go.disabled=false;
  if(/^(saved|error|cancel|confirm|deleted|latest|done)$/.test(a))savedBoxes66();};
/* הפס "יש גרסה חדשה" — באפליקציה 1.3 ומעלה עם כפתור "לעדכן" שמעדכן ישר מתוך האפליקציה */
if(inApp&&nat()){const mo=new MutationObserver(()=>{const p=$66('#apkUp56');if(!p||p.querySelector('.now66'))return;const go=p.querySelector('#apkGo56');
    p.querySelector('#apkOk56').insertAdjacentHTML('beforebegin','<button type="button" class="now66">'+T('לעדכן','Update')+'</button>');
    const open=()=>{p.classList.remove('show');openNatUpd66();};p.querySelector('.now66').onclick=open;if(go)go.onclick=open;});
  mo.observe(document.body,{childList:true});}
/* קישור מהתראה בטלפון: ?appupdate=1 */
if(/[?&]appupdate=1/.test(location.search)){try{history.replaceState(null,'',location.pathname+location.hash);}catch(e){}if(inApp)setTimeout(openNatUpd66,1800);}

/* ---------- 🔔 התראות בטלפון באפליקציה (מגרסה 1.3) ---------- */
if(inApp&&nat()){
  /* הטלפון כבר מרשה התראות (באנדרואיד 12 ומטה זה ככה מההתקנה), אבל לא לחצו אף פעם "להפעיל" — הכרטיס הראה "✅ פעיל",
     ובפועל התראות הפעמון (הוזלות, מבצעים, תזכורות) לא נשלחו לטלפון. מדליקים פעם אחת; מי שכיבה בעצמו נשאר כבוי */
  {const n0=nat();if(n0&&n0.notif==='granted'&&prefs.notify===undefined){prefs.notify=true;savePrefs();}}
  /* כרטיס ההתראות בפעמון: במקום התראות הדפדפן — התראות של הטלפון */
  pushCardHtml=function(){const n=nat()||{};const on=n.notif==='granted';
    return '<div class="mecard pushcard natcard66"><h4>📲 '+T('התראות בטלפון','Phone notifications')+'</h4>'+
      (on?'<p class="muted-note">✅ '+T('פעיל. מגיעות התראות גם כשהאפליקציה סגורה, בכל שעות היממה — רק לא בשבת.'+(nightApp(n)?' '+T('(בגרסה הזו של האפליקציה עדיין בלי לילה — בגרסה הבאה גם בלילה.)','(This app version still skips nights.)'):''),'On — even when the app is closed, any time except Shabbat.')+'</p>'+
        '<label class="radio"><input type="checkbox" id="nat66bg"'+(n.bg!==false?' checked':'')+'> 🆕 '+(n.release?(n.noticesBg?T('מה חדש באתר והודעות מצוות האתר (גם כשהאפליקציה סגורה)','What\'s new & team messages (even when closed)'):T('מה חדש באתר (גם כשהאפליקציה סגורה)','What\'s new (even when closed)')):T('גרסה חדשה ומה חדש באתר (גם כשהאפליקציה סגורה)','New version & what\'s new (even when closed)'))+'</label>'+(n.release?'<p class="muted-note">🔄 '+(n.noticesBg?T('גם כשזה כבוי: על גרסה חדשה לאפליקציה מגיעה התראה אחת לכל גרסה, תשובות מהצוות בצ\'אט מגיעות כרגיל, וגם הודעות שירות חשובות (לא פרסום).','Even when off: one notice per new app version, team chat replies, and important service messages (no ads).'):T('על גרסה חדשה לאפליקציה מקבלים התראה תמיד.','You always get a notice about a new app version.'))+'</p>':'')+
        '<label class="radio"><input type="checkbox" id="nat66shb"'+(n.shabbat!==false?' checked':'')+'> 🕯️ '+T('תזכורת ביום שישי בבוקר לבדוק את הרשימה לשבת','Friday morning Shabbat list reminder')+'</label>'+batHtml(n)+bgSeenHtml()
       :'<p class="muted-note">'+T('גרסה חדשה, מה חדש, תזכורות לשבת, הוזלות ומבצעים — ישר לטלפון.','New versions, what\'s new, Shabbat reminders, price drops — straight to your phone.')+'</p><button class="btn" id="nat66on">🔔 '+T('להפעיל התראות בטלפון','Turn on phone notifications')+'</button>')+'</div>';};
  /* 🔋 2.1: בטלפונים עם חיסכון סוללה חזק (שיאומי, סמסונג, הואווי) הבדיקה ברקע נעצרת כשסוגרים את האפליקציה,
     וההתראות מגיעות רק כשנכנסים. מבקשים את הפטור רק כשהמשתמש לוחץ — חלון של הטלפון, שאפשר לאשר או לסרב */
  const batHtml=n=>{if(!n.battery||n.battery==='na')return '';
    let h='<div class="bat66">';
    /* 🔋 2.2: "blocked" — הטלפון חוסם פעילות ברקע (במסך הסוללה של הטלפון אף אפשרות לא מסומנת, נמצא ב-Qin 3 Ultra).
       batLost — היה "ללא הגבלות" והטלפון ביטל לבד. בשניהם הכפתור פותח את הגדרות האפליקציה */
    if(n.battery==='blocked'||(n.batLost&&n.battery!=='ok'))h+='<p class="muted-note">🔋 '+(n.batLost?T('הטלפון ביטל לבד את "ללא הגבלות" לאפליקציה, ולכן ההתראות נעצרות כשהיא סגורה.','Your phone removed "Unrestricted" by itself, so notifications stop while the app is closed.'):T('הטלפון חוסם לאפליקציה לפעול ברקע, ולכן ההתראות נעצרות כשהיא סגורה.','Your phone blocks the app in the background, so notifications stop while it is closed.'))+' '+T('לוחצים, ובמסך שנפתח: סוללה ← "ללא הגבלות". אם יש שם "הפעלה אוטומטית" או "הפעלה ברקע" — להדליק גם אותן.','Tap, then Battery → "Unrestricted". Also turn on "Autostart"/"Run in background" if you see them.')+'</p>'+
      '<button type="button" class="btn" id="nat66bat">⚙️ '+T('לפתוח את הגדרות האפליקציה','Open app settings')+'</button>';
    else h+=n.battery==='ok'?'<p class="muted-note">🔋 '+T('הטלפון לא עוצר את ההתראות כשהאפליקציה סגורה.','Your phone won\'t block notifications while the app is closed.')+'</p>'
      :'<p class="muted-note">🔋 '+T('כדי שההתראות יגיעו גם כשהאפליקציה סגורה, צריך לאשר לה לפעול ברקע (היא בודקת פעם ברבע שעה בלבד, וזה כמעט לא צורך סוללה).','To get notifications while the app is closed, allow it to run in the background (it checks only every 15 minutes, barely any battery).')+'</p>'+
        '<button type="button" class="btn" id="nat66bat">🔋 '+T('לאשר פעילות ברקע','Allow background activity')+'</button>';
    if(n.autostart)h+='<p class="muted-note">📱 '+T('בשיאומי צריך גם להדליק "הפעלה אוטומטית" ל"רשימת קניות". לוחצים, ובמסך שנפתח מדליקים את המתג ליד האפליקציה.','On Xiaomi, also turn on "Autostart" for the app: tap below and switch it on.')+'</p>'+
      '<button type="button" class="btn" id="nat66auto">⚙️ '+T('לפתוח "הפעלה אוטומטית"','Open "Autostart"')+'</button>';
    return h+'</div>';};
  /* 📡 האם הבדיקה ברקע באמת רצה כשהאפליקציה סגורה? השרת רושם מתי הטלפון בדק לאחרונה (app_notices_for ← bg_at).
     כך רואים מיד אם הטלפון עוצר את האפליקציה, או שפשוט עכשיו לילה/שבת (אז ההתראות מחכות ומגיעות אחר כך) */
  const quietNow=()=>{let d,h;try{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Jerusalem',weekday:'short',hour:'numeric',hour12:false}).formatToParts(new Date()).map(x=>[x.type,x.value]));d=p.weekday;h=(+p.hour)%24;}catch(e){return '';}
    if((d==='Fri'&&h>=15)||(d==='Sat'&&h<21))return 'shabbat';return (nightApp(nat()||{})&&(h>=22||h<7))?'night':'';};
  /* עד גרסה 2.1 האפליקציה לא מתריעה בלילה (22:00–07:00). מגרסה 2.2 — בכל שעות היממה, רק לא בשבת */
  const nightApp=n=>{const v=String(n.ver||'').split('.').map(Number);return !!n.ver&&((v[0]||0)<2||((v[0]||0)===2&&(v[1]||0)<2));};
  const bgSeenHtml=()=>{setTimeout(fillBgSeen,0);return '<p class="muted-note" id="bgSeen66" hidden></p>';};
  async function fillBgSeen(){const el=$66('#bgSeen66');if(!el||typeof sb==='undefined'||!sb||typeof authUser==='undefined'||!authUser)return;
    let r=null;try{const {data,error}=await sb.rpc('my_app_bg');if(error)return;r=data;}catch(e){return;}
    if(!r||!r.phones||!el.isConnected)return;
    const q=quietNow(),at=r.bg_at?Date.parse(r.bg_at):0,mins=at?Math.round((Date.now()-at)/60000):-1,linkedMins=r.linked_at?(Date.now()-Date.parse(r.linked_at))/60000:0;
    const ago=m=>m<60?T('לפני '+Math.max(1,m)+' דקות',Math.max(1,m)+' min ago'):m<48*60?T('לפני '+Math.round(m/60)+' שעות',Math.round(m/60)+' h ago'):T('לפני '+Math.round(m/1440)+' ימים',Math.round(m/1440)+' days ago');
    let t;
    if(q)t=(q==='night'?'🌙 '+T('עכשיו לילה (22:00–07:00): ההתראות לא קופצות בטלפון, ומגיעות בבוקר אחרי 07:00.','Night (22:00–07:00): notifications wait until 07:00.'):'🕯️ '+T('עכשיו שבת: ההתראות לא קופצות בטלפון, ומגיעות במוצאי שבת.','Shabbat: notifications wait until after Shabbat.'))+(at?' '+T('הבדיקה ברקע רצה לאחרונה ','Last background check ')+ago(mins)+'.':'');
    else if(at&&mins<=45)t='📡 '+T('הבדיקה ברקע עובדת — רצה לאחרונה ','Background check works — last ran ')+ago(mins)+'.';
    /* כשכבר יש פטור מחיסכון סוללה (battery==='ok') אין כפתור "פעילות ברקע" למעלה — אז לא שולחים אליו, אלא להגדרות האפליקציה.
       ככה זה ב-Qin 3 Ultra: הפטור דלוק, אבל מנהל הסוללה של הטלפון עדיין עוצר (ומבטל לבד את "ללא הגבלות") */
    else{const n=nat()||{},okBat=n.battery==='ok',fix=okBat?T('הטלפון עדיין עוצר את האפליקציה כשהיא סגורה. לוחצים על הכפתור, ובמסך שנפתח: סוללה ← "ללא הגבלות". אם יש שם "הפעלה אוטומטית" או "הפעלה ברקע" — להדליק גם אותן.','Your phone still stops the app while it is closed. Tap below, then Battery → "Unrestricted".'):(n.battery==='blocked'||n.batLost)?T('לפתוח את הגדרות האפליקציה למעלה ולבחור "ללא הגבלות".','Open the app settings above and choose "Unrestricted".'):T('לאשר "פעילות ברקע" למעלה, ובהגדרות הטלפון ← אפליקציות ← רשימת קניות ← סוללה ← "ללא הגבלה".','Allow background activity above.');
      if(at)t='⚠️ '+T('הבדיקה ברקע רצה לאחרונה ','Background check last ran ')+ago(mins)+'. '+T('כנראה הטלפון עוצר את האפליקציה כשהיא סגורה, ולכן ההתראות מגיעות רק כשנכנסים.','Your phone is probably stopping the app while it is closed.')+' '+fix;
      else if(linkedMins>60)t='⚠️ '+T('הבדיקה ברקע עוד לא רצה אף פעם כשהאפליקציה סגורה — הטלפון עוצר אותה.','The background check has never run while the app was closed.')+' '+fix;
      else return;
      el.textContent=t;el.hidden=false;
      if(okBat&&typeof YamApp!=='undefined'&&typeof YamApp.openAutostart==='function'&&!$66('#nat66set')){const b=document.createElement('button');b.type='button';b.className='btn';b.id='nat66set';b.textContent='⚙️ '+T('לפתוח את הגדרות האפליקציה','Open app settings');el.after(b);}
      return;}
    el.textContent=t;el.hidden=false;}
  document.addEventListener('click',e=>{const b=e.target.closest('#nat66bat,#nat66auto,#nat66set');if(!b)return;e.stopPropagation();
    try{if(b.id==='nat66bat')YamApp.askBattery();else YamApp.openAutostart();}catch(x){}},true);
  pushEnable=async function(){let p=Notification.permission;if(p!=='granted'){try{p=await Notification.requestPermission();}catch(e){}}
    if(p!=='granted'){flash('⚠️ '+T('ההתראות כבויות בהגדרות הטלפון — מדליקים שם ל"רשימת קניות"','Notifications are off in phone settings'));return false;}
    prefs.notify=true;savePrefs();try{updateBell(false);}catch(e){}flash('📲 '+T('מעולה! מעכשיו יגיעו התראות לטלפון','Done! Notifications are on'));return true;};
  pushDisable=async function(){prefs.notify=false;savePrefs();try{YamApp.setBg(false,false);}catch(e){}flash('🔕 '+T('ההתראות כובו','Notifications off'));};
  document.addEventListener('click',async e=>{if(!e.target.closest('#nat66on'))return;e.stopPropagation();if(await pushEnable()){try{YamApp.setBg(true,true);}catch(x){}renderNotif();}},true);
  document.addEventListener('change',e=>{if(e.target.id!=='nat66bg'&&e.target.id!=='nat66shb')return;
    try{YamApp.setBg(!!($66('#nat66bg')||{}).checked,!!($66('#nat66shb')||{}).checked);flash('💾 '+T('נשמר','Saved'));}catch(x){}},true);
  /* פעם אחת: הצעה קטנה להפעיל התראות (באנדרואיד 13 ומעלה צריך לאשר) */
  setTimeout(()=>{const n=nat();if(!n||n.notif!=='default'||ls66('yam_nask66')||!state.user||document.hidden)return;ls66('yam_nask66','1');
    const d=document.createElement('div');d.id='nAsk66';d.setAttribute('role','dialog');d.setAttribute('aria-label',T('התראות בטלפון','Phone notifications'));
    d.innerHTML='<b>🔔 '+T('לקבל התראות לטלפון?','Get phone notifications?')+'</b><p>'+T('על גרסה חדשה, מה חדש, תזכורת לפני שבת והוזלות במוצרים שלך. לא בשבת.','New versions, what\'s new, Shabbat reminders and price drops. Never on Shabbat.')+'</p>'+
      '<div class="r"><button type="button" class="y">'+T('כן, להפעיל','Yes, turn on')+'</button><button type="button" class="n">'+T('לא עכשיו','Not now')+'</button></div>';
    document.body.appendChild(d);d.querySelector('.n').onclick=()=>d.remove();
    d.querySelector('.y').onclick=async()=>{d.remove();if(await pushEnable())try{YamApp.setBg(true,true);}catch(x){}};},25000);
}
})();
