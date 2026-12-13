/* 👤 האזור האישי — מסודר ונקי (דצמבר 2026, גרסה 48)
   1) תמונת פרופיל (רשות): לחיצה על העיגול בכרטיס הפרופיל ← העלאה / החלפה / הסרה.
      התמונה מוקטנת במכשיר ל-192×192 (JPEG, בערך 10KB) ונשמרת:
        • במכשיר: localStorage 'yam_pic104' = {u: מזהה המשתמש, p: התמונה, ts, d: עוד לא נשלחה לחשבון}
        • בחשבון: profiles.avatar (רק המשתמש עצמו קורא וכותב — ה-SQL ב-supabase/schema.sql). עד שמריצים את ה-SQL התמונה נשארת במכשיר בלבד.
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
  a.closest('.mehero').insertAdjacentHTML('afterend','<div id="pic104m" class="pic104m" role="menu"><button type="button" role="menuitem" data-p104="new">'+L('החלפת התמונה','Change photo')+'</button><button type="button" role="menuitem" data-p104="del" class="danger">'+L('הסרת התמונה','Remove photo')+'</button><small>'+L('התמונה מוצגת רק לך.','Only you see this photo.')+'</small></div>');
  const f=$('#pic104m button');if(f)f.focus();}
document.addEventListener('click',e=>{
  if(e.target.closest('#me104av')){e.preventDefault();menu();return;}
  const b=e.target.closest('[data-p104]');if(b){const k=b.dataset.p104;closeMenu();
    if(k==='new')input().click();
    if(k==='del'){setPic('');if(typeof flash==='function')flash(L('התמונה הוסרה','Photo removed'));}return;}
  if($('#pic104m')&&!e.target.closest('#pic104m'))closeMenu();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#pic104m')){closeMenu();const a=$('#me104av');if(a)a.focus();}});
/* יציאה מהחשבון: התמונה לא נשארת במכשיר למי שייכנס אחר כך */
if(typeof onLogout==='function')onLogout('reset',()=>wr(null));

/* ---------- מסך הפתיחה: רשימה מקופלת ---------- */
/* הסדר, ותקציר קצר בשורה של כל נושא */
const SEC=[
  ['me7info',()=>{const n=(typeof state!=='undefined'&&state.user&&state.user.name)||'';const c=(typeof meData==='function'&&meData().city)||'';return [n,c].filter(Boolean).join(' · ');}],
  ['me7addr',()=>{const a=(typeof meData==='function'&&meData().address)||{};return [a.street,a.city].filter(Boolean).join(', ')||L('עוד לא נשמרה','Not saved yet');}],
  ['me27alg',c=>{const p=c.querySelector('p');return p?p.textContent.trim():'';}],
  ['me8cf',()=>''],
  ['me8prof',()=>L('מה שסיפרת בשיחת ההיכרות','From your intro chat')],
  ['me26inv',()=>L('הקישור האישי שלך ומי שנרשם דרכו','Your invite link and who joined')],
  ['me9acct',()=>L('התכתבות איתנו, עסק, יציאה','Chat, business, sign out')]
];
const open104=new Set();
function layout(){if(typeof meTab==='undefined'||meTab!=='info')return;const b=$('#meBody');if(!b||b.querySelector(':scope>.mesecs'))return;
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
  /* הסדר במסך: כרטיס הפרופיל, קיצורי הדרך, הרשימה */
  b.prepend(list);[b.querySelector(':scope>.metiles'),b.querySelector(':scope>.mehero')].forEach(x=>{if(x)b.prepend(x);});
  paint();}
if(typeof renderMe==='function'){const _rm=renderMe;renderMe=function(){const r=_rm.apply(this,arguments);try{closeMenu();layout();pull();}catch(e){console.warn('me104',e);}return r;};}

/* העיגולים בראש המסך: גם בכניסה, ואחרי שהחשבון נטען */
const kick=()=>{try{paint();pull();}catch(e){}};
setTimeout(kick,2500);setTimeout(kick,12000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)kick();});
})();
