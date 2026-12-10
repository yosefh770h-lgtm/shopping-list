/* 📱 מכשירים מחוברים לחשבון (דצמבר 2026, אתר 42) — לכל משתמש רשום, רק על החשבון של עצמו
   הגדרות ← "מכשירים מחוברים": כל טלפון/מחשב/דפדפן שמחובר עכשיו לחשבון, אתר או אפליקציה, מתי היה פעיל לאחרונה, ו"המכשיר הזה".
   אפשר לנתק מכשיר אחד או את כל האחרים. מכשיר שנותק יוצא מהחשבון בבקשה הבאה שלו (yam_pre_request → device_off, js/006.js).
   כל מכשיר מציג את עצמו לשרת (my_device_hello) בכניסה ופעם ב-10 דקות כשהוא פתוח: שם קצר בלבד (סוג, מערכת, דפדפן; באפליקציה דגם הטלפון).
   בלי מיקום ובלי IP. כניסה חדשה כשיש כבר מכשירים אחרים → התראה לחשבון (נשלחת מהשרת). */
(function(){
const L=(he,en)=>typeof T==='function'?T(he,en):he;
const inapp=()=>document.documentElement.classList.contains('inapp')||/YamShoppingApp\//.test(navigator.userAgent||'');
const signed=()=>typeof sb!=='undefined'&&!!sb&&typeof authUser!=='undefined'&&!!authUser;

/* שם קצר למכשיר מתוך ה-User-Agent (גם של מכשירים אחרים ברשימה) */
function uaName(ua){ua=String(ua||'');if(!ua)return {kind:'',name:L('מכשיר לא ידוע','Unknown device')};
  const app=/YamShoppingApp\//.test(ua),tab=/iPad|Tablet/i.test(ua)||(/Android/.test(ua)&&!/Mobile/.test(ua)&&!app);
  const kind=tab?'tab':/Mobi|iPhone|Android/.test(ua)?'phone':'pc';
  const os=/Android/.test(ua)?'Android':/iPhone|iPad|iPod/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Mac OS X/.test(ua)?'Mac':/CrOS/.test(ua)?'ChromeOS':/Linux/.test(ua)?'Linux':'';
  const br=app?'':/SamsungBrowser/.test(ua)?'Samsung':/Edg\//.test(ua)?'Edge':/OPR\//.test(ua)?'Opera':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'';
  const m=ua.match(/Android [0-9.]*;\s*([^;)]+?)(?: Build\/[^;)]*)?[;)]/);let md=m?m[1].replace(/[^A-Za-z0-9 ._()-]/g,'').trim().slice(0,30):'';if(/^(K|wv|Linux)$/.test(md))md='';
  const k={tab:L('טאבלט','Tablet'),phone:L('טלפון','Phone'),pc:L('מחשב','Computer')}[kind];
  return {kind,app,name:[md||k,os,br].filter(Boolean).join(' · ')};}
/* השם שהמכשיר הזה שולח על עצמו. באפליקציה — דגם הטלפון מהאפליקציה עצמה (כרום מסתיר אותו באתר) */
function myLabel(){let n=uaName(navigator.userAgent).name;
  try{if(inapp()&&window.YamApp&&typeof YamApp.appInfo==='function'){const a=JSON.parse(YamApp.appInfo()||'{}');if(a.model)n=[String(a.model).slice(0,30),'Android'].join(' · ');}}catch(e){}
  return n.slice(0,60);}

let helloAt=0;
async function hello(force){if(!signed()||window.OFF_APP)return;if(!force&&Date.now()-helloAt<10*60e3)return;helloAt=Date.now();
  try{await sb.rpc('my_device_hello',{p_kind:inapp()?'app':'site',p_label:myLabel()});}catch(e){}}
if(typeof onSignedIn==='function'){const _s=onSignedIn;onSignedIn=async function(){const r=await _s.apply(this,arguments);setTimeout(()=>hello(true),1500);return r;};}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')hello(false);});
setTimeout(()=>hello(false),4000);

const ago=t=>{const s=(Date.now()-Date.parse(t))/1e3;if(!(s>=0))return '';
  if(s<300)return L('פעיל עכשיו','Active now');if(s<3600)return L('לפני '+Math.round(s/60)+' דקות','Active '+Math.round(s/60)+' min ago');
  if(s<86400){const h=Math.round(s/3600);return L(h===1?'לפני שעה':'לפני '+h+' שעות',h+'h ago');}
  const d=Math.round(s/86400);return L(d===1?'אתמול':'לפני '+d+' ימים',d+'d ago');};
const day=t=>{try{return new Date(t).toLocaleDateString(L('he-IL','en-GB'),{day:'numeric',month:'numeric',year:'2-digit'});}catch(e){return '';}};
const ICON={phone:'📱',tab:'📱',pc:'💻'};

function rowHtml(d){const u=uaName(d.ua),app=d.kind==='app'||u.app,name=d.label||u.name;
  const kind=/^(מחשב|Computer)/.test(d.label)?'pc':/^(טאבלט|Tablet)/.test(d.label)?'tab':d.label?'phone':u.kind;
  return '<div class="dv101'+(d.current?' cur':'')+'" data-dv="'+esc(d.id)+'"><span class="dvi" aria-hidden="true">'+(ICON[kind]||'📱')+'</span>'+
    '<div class="dvt"><b>'+esc(name)+(d.current?' <span class="dvme">'+L('המכשיר הזה','This device')+'</span>':'')+'</b>'+
    '<small>'+(app?L('באפליקציה','In the app'):L('באתר','On the website'))+' · '+esc(d.current?L('פעיל עכשיו','Active now'):ago(d.last_at))+' · '+L('נכנס ב-','Signed in ')+esc(day(d.first_at))+'</small></div>'+
    (d.current?'':'<button type="button" class="btn sec dvoff" data-off="'+esc(d.id)+'">'+L('ניתוק','Sign out')+'</button>')+'</div>';}

async function openDevices(){
  if(!signed()){flash('🔐 '+L('צריך להיכנס לחשבון','Please sign in first'));return;}
  const b=openSheet('📱 '+L('מכשירים מחוברים','Signed-in devices'),'<div class="dvs101"><p class="lead">'+L('כל המכשירים שמחוברים עכשיו לחשבון שלך, באתר ובאפליקציה. מכשיר שמנתקים יוצא מהחשבון מיד, ויוכל להיכנס שוב רק עם פרטי הכניסה שלך.','Every device signed in to your account. A device you sign out is logged out right away.')+'</p><div id="dvl101" class="muted">'+L('טוען...','Loading...')+'</div></div>');
  hello(true);
  async function load(){const box=b.querySelector('#dvl101');if(!box)return;
    let rows;try{const {data,error}=await sb.rpc('my_devices');if(error)throw error;rows=data||[];}
    catch(e){box.innerHTML='<div class="empty">⚠️ '+L('עוד לא זמין — צריך להריץ את קוד ה-SQL המעודכן','Not available yet')+'</div>';return;}
    const others=rows.filter(r=>!r.current).length;
    box.className='';box.innerHTML=rows.map(rowHtml).join('')+
      (others?'<button type="button" class="btn sec dvall" data-offall>🔌 '+L('ניתוק כל המכשירים האחרים ('+others+')','Sign out all other devices ('+others+')')+'</button>':'<p class="muted-note">✅ '+L('רק המכשיר הזה מחובר לחשבון.','Only this device is signed in.')+'</p>')+
      '<p class="tip101">🛡️ '+L('מכשיר שלא מוכר לך? נתקו אותו, ואם נכנסים לחשבון עם סיסמה — כדאי גם להחליף אותה. כשמישהו נכנס לחשבון ממכשיר חדש, תקבלו התראה.','Don\'t recognize a device? Sign it out, and change your password if you use one. You get a notification when a new device signs in.')+'<br>'+
      L('מיקום לא מוצג: אנחנו לא שומרים איפה המכשירים נמצאים. האפליקציה האופליין לא מתחברת לחשבון, ולכן לא מופיעה כאן.','Location isn\'t shown: we don\'t keep where devices are. The offline app has no account, so it isn\'t listed.')+'</p>';}
  /* לחיצה ראשונה מבקשת אישור על אותו כפתור (בלי חלון קופץ), השנייה מנתקת */
  const sure=(btn,txt)=>{if(btn.dataset.sure)return true;btn.dataset.sure='1';btn._t0=btn.textContent;btn.textContent=txt;btn.classList.add('dvsure');
    setTimeout(()=>{if(document.contains(btn)){delete btn.dataset.sure;btn.textContent=btn._t0;btn.classList.remove('dvsure');}},4000);return false;};
  b.onclick=async e=>{const one=e.target.closest('[data-off]'),all=e.target.closest('[data-offall]');if(!one&&!all)return;
    const btn=one||all;if(!sure(btn,one?L('לנתק? לחצו שוב','Sure? Tap again'):L('לנתק את כולם? לחצו שוב','Sure? Tap again')))return;
    btn.disabled=true;
    try{const r=one?await sb.rpc('my_device_off',{p_id:one.dataset.off}):await sb.rpc('my_devices_off_others');if(r.error)throw r.error;
      const n=+r.data||0;flash(n?'🔌 '+(n===1?L('המכשיר נותק','Device signed out'):L(n+' מכשירים נותקו',n+' devices signed out')):L('המכשיר כבר לא היה מחובר','It was already signed out'));}
    catch(x){flash('⚠️ '+(x.message||x));}
    load();};
  load();}
window.openDevices101=openDevices;

/* קישור מההתראה: yamshopping.com/#devices */
function route(){if(location.hash!=='#devices')return;history.replaceState(null,'',location.pathname+location.search);
  const go=(n)=>{if(signed())openDevices();else if(n<20)setTimeout(()=>go(n+1),500);};setTimeout(()=>go(0),600);}
window.addEventListener('hashchange',route);route();
})();
