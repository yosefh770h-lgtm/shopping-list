/* 🕐 שעות פתיחה בלייב + 🏷️ לוגו לכל רשת (דצמבר 2026)
   קבצי המחירים של הרשתות לא כוללים שעות פתיחה, אז מי שנמצא ליד החנות מדווח (טבלת store_hours, supabase/schema.sql):
     🟢/🔴 "פתוח עכשיו" / "סגור עכשיו" — מוצג כשעתיים, עם כמה אנשים אישרו
     🕐 שעות קבועות: א׳-ה׳, ו׳, מוצ״ש — ממנו מחושב "פתוח עד 23:00" / "סגור · נפתח ב-07:00" לפי שעון ישראל
     ⚠️ הודעה מיוחדת (חג, סגירה, שעות חריגות) עד תאריך — מוצגת לפני הכל
   מי דיווח לא נחשף. קוראים דרך store_hours_get (גם בלי חשבון), מדווחים רק עם חשבון.
   שימוש: hr103(s) מחזיר מקום קטן בשורת החנות (s = חנות משרת המחירים, עם s.store) — ממלאים אותו כאן, בבקשה אחת לכל הסניפים שעל המסך.
   logo103(שם) — הלוגו של הרשת (שהצוות העלה), ואם אין: עיגול צבעוני עם האות הראשונה. צוות האתר מעלה לוגו מתוך חלון השעות. */
(function(){
const L=(he,en)=>T(he,en);
const RANGE=/^([0-2]\d):([0-5]\d)-([0-2]\d):([0-5]\d)$/;
const LIVE_MS=2*3600e3;
let data={},asked=new Set(),queue=new Set(),qT=0,logos={},logosLoaded=false;

/* ---------- 🏷️ לוגו ---------- */
function loadLogos(){if(logosLoaded||typeof sb==='undefined'||!sb)return;logosLoaded=true;
  cachedLoad('chainlogos103',6*HOUR_MS,async()=>{const {data:d,error}=await sb.from('chain_logos').select('name,logo').limit(300);return error?null:(d||[]);},
    d=>{const m={};(d||[]).forEach(x=>{if(x&&x.name&&x.logo)m[x.name]=x.logo;});const ch=JSON.stringify(Object.keys(m))!==JSON.stringify(Object.keys(logos));logos=m;if(ch)paintLogos();})
    .catch(()=>{logosLoaded=false;});}
const logoSrc=n=>safeImg(logos[n])||(typeof chainLogo==='function'?chainLogo(n):'');
const hue=n=>{let h=0;for(const c of String(n))h=(h*31+c.charCodeAt(0))%360;return h;};
window.logo103=function(name){name=String(name||'').trim();if(!name)return '';
  return '<span class="lg103" data-lg103="'+esc(name)+'" aria-hidden="true">'+inner(name)+'</span>';};
function inner(name){const s=logoSrc(name);if(s)return '<img src="'+esc(s)+'" alt="" loading="lazy">';
  const ch=(name.replace(/^[^\p{L}\p{N}]+/u,'')[0]||'?');return '<i style="background:hsl('+hue(name)+',45%,42%)">'+esc(ch)+'</i>';}
function paintLogos(){document.querySelectorAll('[data-lg103]').forEach(e=>{e.innerHTML=inner(e.dataset.lg103);});}

/* ---------- 🕐 שעות ---------- */
window.hr103=function(s){if(!s||!s.store||s.online)return '';const k=String(s.store);
  if(!data[k]&&!asked.has(k)){queue.add(k);clearTimeout(qT);qT=setTimeout(fetchQ,60);}
  return '<button type="button" class="hr103" data-hr103="'+esc(k)+'" data-hr103n="'+esc((s.chain_name||'')+(s.name?' '+s.name:''))+'" data-hr103c="'+esc(s.chain_name||'')+'">'+chip(k)+'</button>';};
async function fetchQ(){const ks=[...queue].slice(0,40);queue.clear();if(!ks.length||typeof sb==='undefined'||!sb)return;ks.forEach(k=>asked.add(k));
  try{const {data:d,error}=await sb.rpc('store_hours_get',{p_stores:ks});if(error)throw error;
    ks.forEach(k=>data[k]=[]);(d||[]).forEach(r=>{(data[r.store]=data[r.store]||[]).push(r);});}
  catch(e){ks.forEach(k=>asked.delete(k));return;}
  ks.forEach(paint);}
function paint(k){document.querySelectorAll('[data-hr103="'+CSS.escape(k)+'"]').forEach(b=>{b.innerHTML=chip(k);});}

/* שעון ישראל: יום בשבוע (0=ראשון) ודקות מחצות */
function ilNow(){const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());
  const g=t=>(p.find(x=>x.type===t)||{}).value;const wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(g('weekday'));
  return {wd,min:(+g('hour')%24)*60+ +g('minute')};}
const dayKey=wd=>wd===5?'fri':wd===6?'sat':'sunthu';
const parse=r=>{const m=RANGE.exec(r||'');if(!m)return null;return {a:+m[1]*60+ +m[2],b:+m[3]*60+ +m[4],txt:r};};
function state(k){const rs=data[k]||[],now=Date.now();
  const special=rs.filter(r=>r.kind==='special')[0]||null;
  const live=rs.filter(r=>(r.kind==='open'||r.kind==='closed')&&now-Date.parse(r.created_at)<LIVE_MS);
  const last=live[0]||null,agree=last?live.filter(r=>r.kind===last.kind).length:0;
  const hours=rs.filter(r=>r.kind==='hours')[0]||null;
  let sched=null;
  if(hours){const {wd,min}=ilNow();const today=hours[dayKey(wd)],prev=hours[dayKey((wd+6)%7)];
    const t=parse(today),y=parse(prev);
    if(y&&y.b<y.a&&min<y.b)sched={open:true,until:y.txt.slice(6)};/* פתוח מאתמול אחרי חצות */
    else if(t&&(t.b>t.a?min>=t.a&&min<t.b:min>=t.a))sched={open:true,until:t.txt.slice(6)};
    else if(t&&min<t.a)sched={open:false,opens:t.txt.slice(0,5)};
    else if(today==='סגור'||t)sched={open:false};
    else sched=null;}
  return {special,last,agree,hours,sched};}
function ago(t){const m=Math.max(1,Math.round((Date.now()-Date.parse(t))/60000));return m<60?L('לפני '+m+' דק׳',m+' min ago'):L('לפני '+Math.round(m/60)+' שע׳',Math.round(m/60)+'h ago');}
function chip(k){if(!data[k])return '<i class="hr103q">🕐</i>';
  const s=state(k);let t='',cls='';
  if(s.special)return '<i class="hr103s">⚠️ '+esc(s.special.note)+'</i>';
  if(s.last){cls=s.last.kind==='open'?'ok':'no';t=(s.last.kind==='open'?L('פתוח','Open'):L('סגור','Closed'))+' · '+L('דווח ','reported ')+ago(s.last.created_at);}
  else if(s.sched){cls=s.sched.open?'ok':'no';t=s.sched.open?L('פתוח','Open')+(s.sched.until?' '+L('עד ','until ')+s.sched.until:''):L('סגור','Closed')+(s.sched.opens?' · '+L('נפתח ב-','opens ')+s.sched.opens:'');}
  else return '<i class="hr103q">🕐 '+L('שעות?','Hours?')+'</i>';
  return '<i class="hr103d '+cls+'"></i>'+esc(t);}

/* ---------- החלון: מה ידוע + דיווח ---------- */
const DAYS=[['sunthu',L('א׳–ה׳','Sun–Thu')],['fri',L('ו׳','Fri')],['sat',L('מוצ״ש','Sat night')]];
function rangeIn(key,val){const m=RANGE.exec(val||'')||[];const closed=val==='סגור';
  return '<div class="hr103row"><div class="hr103rh"><b>'+DAYS.find(d=>d[0]===key)[1]+'</b><label><input type="checkbox" data-h="'+key+'x"'+(closed?' checked':'')+'> '+L('סגור','Closed')+'</label></div><input type="time" data-h="'+key+'a" value="'+(m[1]?m[1]+':'+m[2]:'')+'"'+(closed?' disabled':'')+'><span>–</span><input type="time" data-h="'+key+'b" value="'+(m[3]?m[3]+':'+m[4]:'')+'"'+(closed?' disabled':'')+'></div>';}
function sheetHtml(k,name,chainName){const s=state(k),h=s.hours||{};const mine=(data[k]||[]).filter(r=>r.mine);
  const fmt=v=>v==='סגור'?L('סגור','Closed'):(v||'—');
  let x='<div class="hr103sh">';
  if(s.special)x+='<p class="hr103box warn">⚠️ <b>'+esc(s.special.note)+'</b><small>'+L('עד ','until ')+esc(s.special.until)+'</small></p>';
  x+='<p class="hr103box">'+chip(k)+(s.last&&s.agree>1?' · '+L(s.agree+' אנשים אישרו',s.agree+' people confirmed'):'')+'</p>';
  if(s.hours)x+='<div class="hr103tbl">'+DAYS.map(d=>'<div><span>'+d[1]+'</span><b>'+esc(fmt(h[d[0]]))+'</b></div>').join('')+'<small>'+L('עודכן ','updated ')+esc(new Date(s.hours.created_at).toLocaleDateString('he-IL'))+'</small></div>';
  x+='<h4>'+L('אתם בחנות או לידה? מה המצב עכשיו','At the store? What is it like now')+'</h4>'+
    '<div class="hr103btns"><button type="button" class="btn" data-hr103go="open">🟢 '+L('פתוח עכשיו','Open now')+'</button><button type="button" class="btn sec" data-hr103go="closed">🔴 '+L('סגור עכשיו','Closed now')+'</button></div>'+
    '<details class="hr103more"><summary>🕐 '+L('לעדכן שעות קבועות','Update regular hours')+'</summary>'+DAYS.map(d=>rangeIn(d[0],h[d[0]])).join('')+
      '<button type="button" class="btn" data-hr103go="hours" style="width:100%">'+L('לשמור שעות','Save hours')+'</button></details>'+
    '<details class="hr103more"><summary>⚠️ '+L('הודעה מיוחדת (חג, סגירה, שעות חריגות)','Special notice (holiday, closure, unusual hours)')+'</summary>'+
      '<input id="hr103note" maxlength="120" placeholder="'+L('למשל: סגור בערב חג עד 14:00','e.g. closes at 14:00 on the eve of the holiday')+'">'+
      '<label class="il">'+L('בתוקף עד','Valid until')+' <input type="date" id="hr103until" min="'+isoDay(0)+'" max="'+isoDay(60)+'" value="'+isoDay(0)+'"></label>'+
      '<button type="button" class="btn" data-hr103go="special" style="width:100%">'+L('לפרסם הודעה','Post notice')+'</button></details>'+
    (mine.length?'<p class="muted-note">'+L('הדיווחים שלך כאן: ','Your reports here: ')+mine.map(r=>'<button type="button" class="mini" data-hr103del="'+r.id+'">🗑️ '+esc(kindName(r.kind))+'</button>').join(' ')+'</p>':'')+
    (isStaff()&&chainName?'<p class="muted-note">🏷️ '+L('צוות: לוגו ל"'+esc(chainName)+'" ','Staff: logo for "'+esc(chainName)+'" ')+'<label class="btn sec mini">'+L('להעלות','Upload')+'<input type="file" accept="image/*" id="hr103logo" hidden></label></p>':'')+
    '<p class="muted-note">ℹ️ '+L('השעות מדווחות על ידי משתמשים ועלולות להשתנות. לפני נסיעה ארוכה כדאי להתקשר לחנות. מי דיווח לא מוצג לאף אחד.','Hours are reported by users and may change. Call before a long trip. Who reported is never shown.')+'</p></div>';
  return x;}
const kindName=k=>({open:L('פתוח','open'),closed:L('סגור','closed'),hours:L('שעות','hours'),special:L('הודעה','notice')})[k]||k;
const isoDay=n=>{const d=new Date(Date.now()+n*864e5);return d.toLocaleDateString('en-CA',{timeZone:'Asia/Jerusalem'});};
let cur=null;
function open(k,name,chainName){cur={k,name,chainName};const b=openSheet('🕐 '+(name||L('שעות פתיחה','Opening hours')),sheetHtml(k,name,chainName));b.dataset.hr103=k;}
function redraw(){if(!cur)return;const b=document.querySelector('#v8SheetBody');if(b&&b.dataset.hr103===cur.k)b.innerHTML=sheetHtml(cur.k,cur.name,cur.chainName);paint(cur.k);}
async function send(rec){if(!authUser){flash('🔑 '+L('כדי לדווח צריך להתחבר','Sign in to report'));closeSheet();showLogin();return false;}
  const {error}=await sb.from('store_hours').insert(Object.assign({store:cur.k,chain_name:cur.chainName||''},rec));
  if(error){flash('⚠️ '+(error.hint==='rate_limit'?error.message:L('לא נשמר, נסו שוב','Not saved, try again')));return false;}
  asked.delete(cur.k);data[cur.k]=null;queue.add(cur.k);await fetchQ();redraw();flash('✔️ '+L('תודה! הדיווח עוזר לכולם','Thanks! Your report helps everyone'));return true;}
function hoursRec(box){const rec={kind:'hours'};for(const [key] of DAYS){const x=box.querySelector('[data-h="'+key+'x"]').checked;
    const a=box.querySelector('[data-h="'+key+'a"]').value,b=box.querySelector('[data-h="'+key+'b"]').value;
    rec[key]=x?'סגור':(a&&b?a+'-'+b:'');}
  return rec;}
async function logoUp(file){if(!file||!isStaff())return;try{const img=await createImageBitmap(file);const c=document.createElement('canvas');const S=96,r=Math.min(1,S/Math.max(img.width,img.height));
    c.width=Math.round(img.width*r);c.height=Math.round(img.height*r);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    const url=c.toDataURL('image/png');if(url.length>60000){flash('⚠️ '+L('התמונה גדולה מדי','Image too large'));return;}
    const {error}=await sb.from('chain_logos').upsert({name:cur.chainName,logo:url,updated_at:new Date().toISOString()});
    if(error){flash('⚠️ '+error.message);return;}logos[cur.chainName]=url;paintLogos();flash('✔️ '+L('הלוגו עודכן','Logo updated'));}catch(e){flash('⚠️ '+L('לא הצלחתי לקרוא את התמונה','Could not read the image'));}}

document.addEventListener('click',e=>{const t=e.target;if(!t||!t.closest)return;
  const b=t.closest('[data-hr103]');if(b&&b.tagName==='BUTTON'){e.preventDefault();e.stopPropagation();open(b.dataset.hr103,b.dataset.hr103n,b.dataset.hr103c);return;}
  const body=t.closest('#v8SheetBody');if(!body||!cur||body.dataset.hr103!==cur.k)return;
  const go=t.closest('[data-hr103go]');if(go){const k=go.dataset.hr103go;
    if(k==='open'||k==='closed')send({kind:k});
    else if(k==='hours'){const r=hoursRec(body);if(!(r.sunthu||r.fri||r.sat)){flash('🕐 '+L('ממלאים לפחות יום אחד','Fill in at least one day'));return;}send(r);}
    else if(k==='special'){const note=body.querySelector('#hr103note').value.trim(),until=body.querySelector('#hr103until').value;
      if(note.length<3||!until){flash('⚠️ '+L('כותבים מה ההודעה ועד מתי','Write the notice and until when'));return;}send({kind:'special',note,until});}
    return;}
  const del=t.closest('[data-hr103del]');if(del){(async()=>{const {error}=await sb.from('store_hours').delete().eq('id',+del.dataset.hr103del);
    if(error){flash('⚠️ '+error.message);return;}asked.delete(cur.k);data[cur.k]=null;queue.add(cur.k);await fetchQ();redraw();})();}},true);
document.addEventListener('change',e=>{const t=e.target;if(!t||!t.closest||!t.closest('#v8SheetBody'))return;
  if(t.id==='hr103logo'){logoUp(t.files&&t.files[0]);return;}
  const m=/^(sunthu|fri|sat)x$/.exec(t.dataset&&t.dataset.h||'');if(m)t.closest('.hr103row').querySelectorAll('input[type=time]').forEach(i=>i.disabled=t.checked);});
/* כל דקה: "פתוח עד..." משתנה לבד, ודיווח "פתוח עכשיו" נעלם אחרי שעתיים */
setInterval(()=>{if(document.visibilityState==='visible')Object.keys(data).forEach(paint);},60000);
setTimeout(loadLogos,1500);
})();
