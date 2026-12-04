/* 🧩 תצוגה פשוטה (דצמבר 2026)
   1. מסך הכניסה: קודם שלוש אפשרויות ברורות (מייל / גוגל / התנסות), ושדות המייל נפתחים רק אחרי "התחברות עם מייל".
   2. "מה יופיע אצלי" בהגדרות: פשוט / מלא / שלי, ומתג לכל כפתור. מי שחדש מתחיל ב"פשוט", מי שכבר השתמש — ב"מלא".
      שום דבר לא נמחק ולא ננעל: מה שמכבים רק לא מוצג, וזמין בתפריט. ההחלה עצמה ב-js/boot.js (לפני הציור). */
(function(){
const $=s=>document.querySelector(s),tt=(he,en)=>typeof T==='function'?T(he,en):he;
const V=window.VIEW97;

/* ---------- 1. מסך הכניסה ---------- */
const lg=$('#login'),card=$('#login .lcard');
if(lg&&card&&document.body.classList.contains('r2')&&!$('#lMail97')){
  card.insertAdjacentHTML('beforeend',
    '<button type="button" id="lMail97">'+tt('התחברות עם מייל','Sign in with email')+'</button>'+
    '<div id="lOr97">'+tt('או','or')+'</div>'+
    '<button type="button" class="linkbtn" id="lUp97">'+tt('עדיין אין לך חשבון? <b>להרשמה</b>','No account yet? <b>Sign up</b>')+'</button>'+
    '<button type="button" class="linkbtn" id="lBack97">'+tt('חזרה','Back')+'</button>');
  const open=m=>{lg.classList.remove('lc97');if(typeof setLoginMode==='function')setLoginMode(m);
    setTimeout(()=>{const f=m==='signup'?$('#inName'):$('#inMail');try{f&&f.focus();}catch(e){}},50);};
  lg.classList.add('lc97');
  $('#lMail97').onclick=()=>open('login');
  $('#lUp97').onclick=()=>open('signup');
  $('#lBack97').onclick=()=>{if(typeof setLoginMode==='function')setLoginMode('login');lg.classList.add('lc97');};
  /* הרשמה מקישור (#signup), הודעת שגיאה או "שכחתי סיסמה" — מציגים את השדות */
  if(typeof setLoginMode==='function'){const _m=setLoginMode;setLoginMode=function(m){const r=_m.apply(this,arguments);if(m==='signup')lg.classList.remove('lc97');return r;};}
  const er=$('#loginErr');if(er)new MutationObserver(()=>{if((er.textContent||'').trim())lg.classList.remove('lc97');}).observe(er,{childList:true,characterData:true,subtree:true});
}

/* ---------- 2. "מה יופיע אצלי" ---------- */
if(!V)return;
const ITEMS=[
  ['list',tt('ברשימה','In the list'),[['cal',tt('לוח שנה, זמנים ופרשה מעל הרשימה','Hebrew calendar above the list')],['favs',tt('שורת המוצרים הקבועים','Favorite items row')],['sel',tt('כפתור "בחירה" של כמה מוצרים','"Select" button')]]],
  ['top',tt('למעלה במסך','Top of the screen'),[['sharesite',tt('שיתוף האתר','Share the site')],['off',tt('סנכרון בלי אינטרנט','Offline sync')],['chat',tt('צ\'אט עם הצוות','Chat with us')]]],
  ['help',tt('עזרה','Help'),[['yami',tt('יאמי, העוזר החכם','Yami, the smart helper')],['tips',tt('טיפים קופצים של יאמי','Yami pop-up tips')]]]];
const MODES={simple:tt('פשוט','Simple'),full:tt('מלא','Full'),custom:tt('שלי','Mine')};
const label=()=>MODES[V.get().m]||MODES.full;
function body(){const v=V.get(),h=V.hidden(v);
  return '<div class="v97seg" role="group" aria-label="'+tt('סוג תצוגה','View')+'">'+['simple','full','custom'].map(m=>'<button type="button" data-v97m="'+m+'" aria-pressed="'+(v.m===m)+'">'+MODES[m]+'</button>').join('')+'</div>'+
    '<p class="v97note">'+tt('בוחרים מה מוצג במסך. מה שמכבים לא נמחק: הוא נשאר בתפריט, ואפשר להחזיר אותו בכל רגע.','Choose what shows on screen. Nothing is deleted: hidden items stay in the menu and can come back any time.')+'</p>'+
    ITEMS.map(g=>'<div class="r2st"><h4>'+g[1]+'</h4>'+g[2].map(it=>'<button type="button" class="r2row" role="switch" data-v97k="'+it[0]+'" aria-checked="'+(h.indexOf(it[0])<0)+'"><span>'+it[1]+'</span><span class="r2sw2" aria-hidden="true"></span></button>').join('')+'</div>').join('')+
    '<p class="v97a11y">'+tt('כפתור הנגישות מוצג תמיד.','The accessibility button always shows.')+'</p>';}
function openView(){if(typeof openSheet!=='function')return;openSheet(tt('מה יופיע אצלי','What I see'),body());}
window.openView97=openView;
function redraw(){const b=$('#v8SheetBody');if(b&&b.querySelector('.v97seg'))b.innerHTML=body();const r=$('[data-v97open] .r2v');if(r)r.textContent=label();}
document.addEventListener('click',e=>{
  const mb=e.target.closest('[data-v97m]');
  if(mb){const v=V.get(),m=mb.dataset.v97m;V.set({m:m,h:m==='custom'?(v.m==='custom'?(v.h||[]):V.hidden(v)):(v.h||[])});redraw();return;}
  const kb=e.target.closest('[data-v97k]');
  if(kb){const v=V.get(),k=kb.dataset.v97k,h=V.hidden(v),i=h.indexOf(k);if(i>=0)h.splice(i,1);else h.push(k);V.set({m:'custom',h:h});redraw();return;}
  if(e.target.closest('[data-v97open]')){e.stopPropagation();openView();}
},true);
/* שורה בראש ההגדרות */
const m=$('#hMenu');
function addRow(){if(!m||$('[data-v97open]'))return;const s1=$('#r2s1');if(!s1)return;
  s1.insertAdjacentHTML('beforebegin','<div class="r2st" id="r2s97"><button type="button" class="r2row" data-v97open="1"><span>'+tt('מה יופיע אצלי','What I see')+'</span><span class="r2v">'+label()+'</span></button></div>');}
addRow();if(m)new MutationObserver(()=>{if(m.classList.contains('open'))addRow();redraw();}).observe(m,{attributes:true,attributeFilter:['class']});
/* מי שנכנס לחשבון שנפתח לפני השינוי — הוא משתמש ותיק: מקבל "מלא" כמו שהיה (רק אם לא בחר בעצמו) */
let tries=0;const vet=setInterval(()=>{tries++;const v=V.get();if(!v.auto||v.m!=='simple'){clearInterval(vet);return;}
  const u=typeof authUser!=='undefined'&&authUser;if(u&&u.created_at){clearInterval(vet);if(new Date(u.created_at)<new Date('2026-12-05T00:00:00Z'))V.set({m:'full',h:[],auto:1});}
  if(tries>60)clearInterval(vet);},2000);
})();
