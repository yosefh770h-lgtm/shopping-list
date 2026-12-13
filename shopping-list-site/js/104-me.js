/* 👤 האזור האישי — מסודר ונקי (דצמבר 2026, גרסה 48)
   1) תמונת פרופיל (רשות): לחיצה על העיגול בכרטיס הפרופיל ← העלאה / החלפה / הסרה.
      התמונה מוקטנת במכשיר ל-192×192 (JPEG, בערך 10KB) ונשמרת:
        • במכשיר: localStorage 'yam_pic104' = {u: מזהה המשתמש, p: התמונה, ts, d: עוד לא נשלחה לחשבון}
        • בחשבון: profiles.avatar (המשתמש עצמו קורא וכותב; מנהלים רואים ויכולים להסיר בבק אופיס ← משתמשים — js/016.js). עד שמריצים את ה-SQL התמונה נשארת במכשיר בלבד.
      מוצגת רק למשתמש עצמו: בכרטיס הפרופיל, בעיגול שבראש המסך במחשב (#r2av) ובכרטיס שבראש ההגדרות (.r2pc .r2pa).
   2) מסך הפתיחה של האזור האישי (לשונית "פרטים וכתובת"): כרטיס פרופיל, קיצורי דרך, ואז כל הכרטיסים כרשימה מקופלת —
      שורה אחת לכל נושא (כותרת + תקציר), נפתחת בלחיצה. מה שנפתח נשאר פתוח גם כששומרים (המסך נבנה מחדש). */
(function(){
const $=s=>document.querySelector(s);
const L=(he,en)=>typeof T==='function'?T(he,en):he;
const me=()=>(typeof authUser!=='undefined'&&authUser)||null;
const uid=()=>{const a=me();return (a&&a.id)||'';};

/* ---------- תמונת פרופיל ---------- */
const K='yam_pic104';
const rd=()=>{try{const r=JSON.parse(localStorage.getItem(K)||'null');return r&&typeof r==='object'?r:null;}catch(e){return null;}};
const wr=r=>{try{if(r)localStorage.setItem(K,JSON.stringify(r));else localStorage.removeItem(K);}catch(e){}};
function pic(){const r=rd(),u=uid();if(!r||!r.p)return '';
  /* תמונה שהועלתה לפני ההרשמה/הכניסה — עוברת לחשבון */
  if(!r.u&&u){r.u=u;r.d=true;wr(r);setTimeout(push,0);}
  return (r.u||'')===u?r.p:'';}
const okPic=p=>typeof p==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p)&&p.length<=40000;
function initial(){const n=(typeof state!=='undefined'&&state.user&&state.user.name)||'';return n.trim().slice(0,1)||'·';}
/* ממלא עיגול: תמונה אם יש, אחרת האות הראשונה של השם */
function paintOne(el){if(!el)return;const p=pic();
  if(p){let i=el.querySelector('img.av104');if(!i){el.textContent='';i=document.createElement('img');i.className='av104';i.alt='';el.appendChild(i);}if(i.getAttribute('src')!==p)i.src=p;el.classList.add('hasimg');}
  else{if(el.classList.contains('hasimg')||!el.textContent.trim()){el.textContent=initial();}el.classList.remove('hasimg');}}
function paint(){paintOne($('#me104av'));paintOne($('#r2av'));paintOne($('.r2pc .r2pa'));}
window.meAv104=paintOne;

let pullAt=0;
async function push(){const r=rd(),u=uid();if(!r||!r.d||!u||r.u!==u||typeof sb==='undefined'||!sb)return;
  try{const {error}=await sb.from('profiles').update({avatar:r.p||null}).eq('id',u);
    if(!error){const n=rd();if(n&&n.ts===r.ts){n.d=false;wr(n);}}}catch(e){}}
/* מהחשבון: אם במכשיר יש שינוי שעוד לא נשלח — שולחים אותו; אחרת מה שבחשבון גובר */
async function pull(force){const u=uid();if(!u||typeof sb==='undefined'||!sb)return;const now=Date.now();if(!force&&now-pullAt<60000)return;pullAt=now;
  const r=rd();if(r&&r.u===u&&r.d){push();return;}
  let res;try{res=await sb.from('profiles').select('avatar').eq('id',u).maybeSingle();}catch(e){return;}
  if(!res||res.error||!res.data)return;/* אין עמודה עדיין (לפני ה-SQL) — נשאר מה שבמכשיר */
  const p=okPic(res.data.avatar)?res.data.avatar:'';const cur=r&&r.u===u?r.p||'':'';
  if(p!==cur){wr(p?{u,p,ts:Date.now(),d:false}:null);paint();}}
function setPic(p){const u=uid();wr(p?{u,p,ts:Date.now(),d:!!u}:(u?{u,p:'',ts:Date.now(),d:true}:null));paint();push();}

/* מקטינים במכשיר: ריבוע מהמרכז, 192 פיקסלים, JPEG — עד ~40 אלף תווים */
function shrink(file){return new Promise((ok,no)=>{const url=URL.createObjectURL(file);const im=new Image();
  im.onload=()=>{try{const S=192,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d');
      const w=im.naturalWidth,h=im.naturalHeight,m=Math.min(w,h);x.fillStyle='#fff';x.fillRect(0,0,S,S);
      x.drawImage(im,(w-m)/2,(h-m)/2,m,m,0,0,S,S);let q=.85,d=c.toDataURL('image/jpeg',q);
      while(d.length>40000&&q>.35){q-=.15;d=c.toDataURL('image/jpeg',q);}
      URL.revokeObjectURL(url);okPic(d)?ok(d):no(new Error('big'));}catch(e){URL.revokeObjectURL(url);no(e);}};
  im.onerror=()=>{URL.revokeObjectURL(url);no(new Error('img'));};im.src=url;});}
function input(){let i=$('#pic104in');if(!i){i=document.createElement('input');i.type='file';i.accept='image/*';i.id='pic104in';i.hidden=true;document.body.appendChild(i);
    i.addEventListener('change',async()=>{const f=i.files&&i.files[0];i.value='';if(!f)return;
      if(!/^image\//.test(f.type||'image/')){if(typeof flash==='function')flash(L('צריך לבחור תמונה','Please pick an image'));return;}
      try{setPic(await shrink(f));if(typeof flash==='function')flash('✅ '+L('תמונת הפרופיל נשמרה','Profile photo saved'));}
      catch(e){if(typeof flash==='function')flash(L('לא הצלחנו לפתוח את התמונה. אפשר לנסות תמונה אחרת.','Could not open this image. Try another one.'));}});}
  return i;}
function closeMenu(){const m=$('#pic104m');if(m)m.remove();const a=$('#me104av');if(a)a.setAttribute('aria-expanded','false');}
function menu(){const a=$('#me104av');if(!a)return;if($('#pic104m')){closeMenu();return;}
  if(!pic()){input().click();return;}
  a.setAttribute('aria-expanded','true');
  a.closest('.mehero').insertAdjacentHTML('afterend','<div id="pic104m" class="pic104m" role="menu"><button type="button" role="menuitem" data-p104="new">'+L('החלפת התמונה','Change photo')+'</button><button type="button" role="menuitem" data-p104="del" class="danger">'+L('הסרת התמונה','Remove photo')+'</button><small>'+L('התמונה מוצגת רק לך ולצוות האתר (לתמיכה ולשמירה על תוכן הולם), לא למשתמשים אחרים.','Only you and the site staff (for support and moderation) see this photo, not other users.')+'</small></div>');
  const f=$('#pic104m button');if(f)f.focus();}
document.addEventListener('click',e=>{
  if(e.target.closest('#me104av')){e.preventDefault();menu();return;}
  const b=e.target.closest('[data-p104]');if(b){const k=b.dataset.p104;closeMenu();
    if(k==='new')input().click();
    if(k==='del'){setPic('');if(typeof flash==='function')flash(L('התמונה הוסרה','Photo removed'));}return;}
  if($('#pic104m')&&!e.target.closest('#pic104m'))closeMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#pic104m')){closeMenu();const a=$('#me104av');if(a)a.focus();}});
/* יציאה מהחשבון: התמונה והטלפון לא נשארים במכשיר למי שייכנס אחר כך */
if(typeof onLogout==='function')onLogout('reset',()=>{wr(null);try{localStorage.removeItem('yam_tel104');}catch(e){}});

/* ---------- 📱 הטלפון שלי (רשות) ----------
   נשמר בחשבון: profiles.phone בצורה אחידה 972XXXXXXXXX (נייד, כשר או קווי). בעתיד הקו הטלפוני של האתר יזהה לפיו את המתקשר
   ויסנכרן את הרשימות — אחרי אימות (phone_verified_at, ממלא רק השרת). לא מוצג לאף משתמש אחר ולא לפרסום. במכשיר: עותק ב-yam_tel104 */
const KT='yam_tel104';
function normTel(v){let d=String(v||'').replace(/[^\d+]/g,'');if(d.startsWith('+'))d=d.slice(1);if(d.startsWith('00'))d=d.slice(2);
  if(d.startsWith('972'))d=d.slice(3);if(d.startsWith('0'))d=d.slice(1);
  return /^(5\d{8}|7\d{8}|[2-489]\d{7})$/.test(d)?'972'+d:'';}
function fmtTel(n){const d='0'+String(n||'').replace(/^972/,'');return d.length===10?d.slice(0,3)+'-'+d.slice(3):d.slice(0,2)+'-'+d.slice(2);}
function tel(){try{const r=JSON.parse(localStorage.getItem(KT)||'null');return r&&r.u===uid()?r.t||'':'';}catch(e){return '';}}
function setTelLocal(t){try{localStorage.setItem(KT,JSON.stringify({u:uid(),t:t||''}));}catch(e){}}
let telAt=0;
async function pullTel(){const u=uid();if(!u||typeof sb==='undefined'||!sb||Date.now()-telAt<60000)return;telAt=Date.now();
  let res;try{res=await sb.from('profiles').select('phone').eq('id',u).maybeSingle();}catch(e){return;}
  if(!res||res.error||!res.data)return;const t=normTel(res.data.phone||'')||'';if(t!==tel()){setTelLocal(t);const i=$('#meTel');if(i&&document.activeElement!==i)i.value=t?fmtTel(t):'';const s=$('.mesec[data-k="me104tel"] .mess');if(s)s.textContent=t?fmtTel(t):L('עוד לא הוזן','Not added yet');}}
async function saveTel(t){const u=uid();if(!u||typeof sb==='undefined'||!sb)return false;
  try{const {error}=await sb.from('profiles').update({phone:t||null}).eq('id',u);if(error)return false;}catch(e){return false;}
  setTelLocal(t);return true;}
function telCard(b){if(!uid()||b.querySelector('#me104tel'))return;const t=tel();
  const html='<div class="mecard" id="me104tel"><h4>📱 '+L('הטלפון שלי','My phone')+'</h4>'+
    '<label class="il" for="meTel">'+L('מספר טלפון (נייד, כשר או בבית)','Phone number')+'</label>'+
    '<input id="meTel" type="tel" inputmode="tel" dir="ltr" style="text-align:right" maxlength="16" autocomplete="tel" placeholder="050-1234567" value="'+(t?fmtTel(t):'')+'">'+
    '<p class="muted-note">'+L('לא חובה. בקרוב יהיה לאתר קו טלפוני שיזהה אותך לפי המספר הזה ויסנכרן את הרשימות שלך. המספר נשמר רק בחשבון שלך, לא מוצג לאף אחד ולא משמש לפרסום. אפשר למחוק בכל רגע.','Optional. Soon a phone line will recognize you by this number and sync your lists. Saved only in your account, never shown or used for ads. Delete any time.')+'</p>'+
    '<div class="row2"><button type="button" id="meTelSave">💾 '+L('שמירה','Save')+'</button>'+(t?'<button type="button" class="btn sec" id="meTelDel">'+L('מחיקת המספר','Remove number')+'</button>':'')+'</div></div>';
  const info=b.querySelector(':scope>#me7info');if(info)info.insertAdjacentHTML('afterend',html);else b.insertAdjacentHTML('beforeend',html);}
document.addEventListener('click',async e=>{const s=e.target.closest('#meTelSave'),d=e.target.closest('#meTelDel');if(!s&&!d)return;
  const fl=m=>{if(typeof flash==='function')flash(m);};
  let t='';if(s){const v=($('#meTel')||{}).value||'';t=normTel(v);if(!t){fl(L('המספר לא נראה תקין. למשל: 050-1234567 או 02-1234567','Please enter a valid Israeli number'));return;}}
  (s||d).disabled=true;const ok=await saveTel(t);(s||d).disabled=false;
  if(!ok){fl(L('לא הצלחנו לשמור עכשיו. נסו שוב בעוד רגע.','Could not save. Try again soon.'));return;}
  fl(t?'✅ '+L('המספר נשמר','Number saved'):L('המספר נמחק','Number removed'));if(typeof renderMe==='function')renderMe();});

/* ---------- מסך הפתיחה: רשימה מקופלת ---------- */
/* הסדר, ותקציר קצר בשורה של כל נושא */
const SEC=[
  ['me7info',()=>{const n=(typeof state!=='undefined'&&state.user&&state.user.name)||'';const c=(typeof meData==='function'&&meData().city)||'';return [n,c].filter(Boolean).join(' · ');}],
  ['me104tel',()=>tel()?fmtTel(tel()):L('עוד לא הוזן','Not added yet')],
  ['me7addr',()=>{const a=(typeof meData==='function'&&meData().address)||{};return [a.street,a.city].filter(Boolean).join(', ')||L('עוד לא נשמרה','Not saved yet');}],
  ['me27alg',c=>{const p=c.querySelector('p');return p?p.textContent.trim():'';}],
  ['me8cf',()=>''],
  ['me8prof',()=>L('מה שסיפרת בשיחת ההיכרות','From your intro chat')],
  ['me26inv',()=>L('הקישור האישי שלך ומי שנרשם דרכו','Your invite link and who joined')],
  ['me9acct',()=>L('התכתבות, עסק, מכשירים, הרשאות ויציאה','Chat, business, devices, sign out')]
];
/* כל מה שקשור לחשבון — כאן בלבד (דצמבר 2026): מה שהיה בהגדרות תחת "החשבון שלי" ו"מכשירים מחוברים" עבר לכרטיס "החשבון".
   הכפתורים בהגדרות נשארים מוסתרים (site.css) ויאמי ושאר הקוד עדיין לוחצים עליהם — כאן לוחצים עליהם במקום לשכפל את הפעולה */
const ACCT=[['devs','📱',['מכשירים מחוברים','Signed-in devices']],['miMembers','👥',['משתמשים משניים והרשאות','Secondary users']],
  ['miMerge20','🔗',['איחוד חשבונות','Merge accounts']],['miAcct','🔁',['סוג החשבון (לקוח / עסק)','Account type']],['miDelete','🗑️',['מחיקת החשבון שלי','Delete my account']]];
function acctRows(b){const c=b.querySelector(':scope>#me9acct');if(!c||c.querySelector('.me104acct')||window.OFF_APP)return;
  const rows=ACCT.filter(([k])=>k==='devs'?!!me()&&!!window.openDevices101:!!document.getElementById(k));if(!rows.length)return;
  const box=document.createElement('div');box.className='me104acct';
  rows.forEach(([k,ic,t])=>{const r=document.createElement('button');r.type='button';r.className='btn sec';r.dataset.me104acct=k;r.textContent=ic+' '+L(t[0],t[1]);box.appendChild(r);});
  const out=c.querySelector('[data-q9="logout"]');c.insertBefore(box,out||null);}
document.addEventListener('click',e=>{const r=e.target.closest('#meBody [data-me104acct]');if(!r)return;const k=r.dataset.me104acct,o=$('#meOverlay');if(o)o.classList.remove('open');
  if(k==='devs'){window.openDevices101();return;}const btn=document.getElementById(k);if(btn)btn.click();});
const open104=new Set();
function layout(){if(typeof meTab==='undefined'||meTab!=='info')return;const b=$('#meBody');if(!b||b.querySelector(':scope>.mesecs'))return;
  telCard(b);acctRows(b);
  const list=document.createElement('div');list.className='mesecs';
  const cards=[...b.children].filter(c=>c.classList.contains('mecard'));
  const known=SEC.map(s=>s[0]);
  /* כרטיס שעוד לא ברשימה (נוסף בעתיד) — לפני "החשבון", כדי שלא ייעלם */
  const order=SEC.slice(0,-1).concat(cards.filter(c=>!known.includes(c.id)).map(c=>[c,()=>''])).concat([SEC[SEC.length-1]]);
  order.forEach(([id,sum],i)=>{const c=typeof id==='string'?b.querySelector('#'+id):id;if(!c||c.parentNode!==b)return;
    const h=c.querySelector('h4');const key=c.id||('x'+i);
    const d=document.createElement('details');d.className='mesec';d.dataset.k=key;if(open104.has(key))d.open=true;
    let s='';try{s=sum(c)||'';}catch(e){}
    d.innerHTML='<summary><span class="mesw"><span class="mest">'+(h?h.innerHTML:'')+'</span>'+(s?'<small class="mess"></small>':'')+'</span></summary>';
    if(s)d.querySelector('.mess').textContent=s;
    d.addEventListener('toggle',()=>{if(d.open)open104.add(key);else open104.delete(key);});
    d.appendChild(c);list.appendChild(d);});
  /* בטלפון אין שורת לשוניות (היא כפלה את קיצורי הדרך): לשונית שאין לה קיצור דרך מקבלת כאן שורה משלה */
  const links=document.createElement('div');links.className='mesecs melinks';
  const covered={budget:'[data-bdgo]',rep:'[data-q9="rep"]',purchases:'[data-q="purchases"]',providers:'[data-q="providers"]'};
  document.querySelectorAll('#meSeg [data-metab]').forEach(t=>{const k=t.dataset.metab;if(k==='info'||(covered[k]&&b.querySelector(covered[k])))return;
    const r=document.createElement('button');r.type='button';r.className='mesec melink';r.dataset.golink=k;
    r.innerHTML='<span class="mesw"><span class="mest">'+t.innerHTML+'</span>'+(LSUB[k]?'<small class="mess"></small>':'')+'</span>';
    if(LSUB[k])r.querySelector('.mess').textContent=L(LSUB[k][0],LSUB[k][1]);links.appendChild(r);});
  /* הסדר במסך: כרטיס הפרופיל, קיצורי הדרך, הדפים האחרים, הרשימה */
  b.prepend(list);if(links.children.length)b.prepend(links);[b.querySelector(':scope>.metiles'),b.querySelector(':scope>.mehero')].forEach(x=>{if(x)b.prepend(x);});
  paint();}
const LSUB={products:['המוצרים שאני קונה','Products I buy'],stores:['איפה אני קונה','Where I shop'],orders:['מתי מזמינים כל שבוע','Regular order times'],habits:['מה קונים ובאיזה קצב','What and how often']};
/* לחיצה על שורה כזו — עוברים לדף, ובראש החלון מופיע חץ חזרה לאזור האישי */
document.addEventListener('click',e=>{const g=e.target.closest('#meBody [data-golink]');if(g){e.preventDefault();meTab=g.dataset.golink;renderMe();const b=$('#meBody');if(b)b.scrollTop=0;return;}
  if(e.target.closest('#me104back')){meTab='info';renderMe();const b=$('#meBody');if(b)b.scrollTop=0;}});
function backBtn(){const h=$('#meOverlay .phead');if(!h)return;let k=$('#me104back');
  if(!k){h.insertAdjacentHTML('afterbegin','<button type="button" id="me104back" class="me104back" aria-label="'+L('חזרה לאזור האישי','Back to my area')+'">→</button>');k=$('#me104back');}
  k.hidden=typeof meTab==='undefined'||meTab==='info';}
if(typeof renderMe==='function'){const _rm=renderMe;renderMe=function(){const r=_rm.apply(this,arguments);try{closeMenu();backBtn();layout();pull();pullTel();}catch(e){console.warn('me104',e);}return r;};}

/* העיגולים בראש המסך: גם בכניסה, ואחרי שהחשבון נטען */
const kick=()=>{try{paint();pull();}catch(e){}};
setTimeout(kick,2500);setTimeout(kick,12000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick();});
})();
