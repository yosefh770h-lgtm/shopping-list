/* 🪄 אשף הגדרה בפתיחה הראשונה (דצמבר 2026, הצעה של משתמש)
   מי שנכנס בפעם הראשונה בוחר בכמה צעדים קצרים איך האתר ייראה, עם צילום מסך אמיתי של כל אפשרות:
   פשוט או מלא, בהיר או כהה, איפה יאמי, וגודל הכתב. כל בחירה מוחלת מיד, והכל אפשר לשנות אחר כך ב-⚙️.
   מוצג במקום הפתיחה של הסיור (js/024.js, tryTour165), ובסוף מציע את הסיור. אפשר לפתוח שוב מ"מה יופיע אצלי".
   הצילומים: screenshots/setup98/*.webp */
(function(){
const tt=(he,en)=>typeof T==='function'?T(he,en):he;
const V=window.VIEW97;
if(!V||typeof sheet165!=='function')return;
const desk=()=>document.documentElement.classList.contains('r2d')||innerWidth>=900;
/* במחשב — צילומי מחשב (simple-pc, full-pc, dark-pc); בטלפון — צילומים מהאפליקציה */
const IMG=n=>'/screenshots/setup98/'+n+(desk()&&/^(simple|full|dark)$/.test(n)?'-pc':'')+'.webp';

function isDark(){return typeof state!=='undefined'&&!!(state&&state.dark);}
function setDark(on){if(typeof state==='undefined'||!state)return;state.dark=!!on;document.body.classList.toggle('dark',state.dark);try{save(true);}catch(e){}
  try{if(typeof th36Apply==='function')th36Apply(th36Get());}catch(e){}}
function getSize(){try{return prefs.view66||'auto';}catch(e){return 'auto';}}
function setSize(v){try{prefs.view66=v;savePrefs();applyView66();}catch(e){}}

/* כל צעד: שאלה, הסבר קצר, ואפשרויות (עם תמונה או בלי) */
function steps(){const v=V.get();const s=[
  {k:'view',h:tt('איך המסך ייראה?','How should the screen look?'),p:tt('בוחרים כמה דברים יופיעו במסך. אפשר לשנות בכל רגע.','Choose how much shows on screen. You can change it any time.'),
   cur:()=>V.get().m==='full'?'full':'simple',
   o:[['simple',tt('פשוט','Simple'),tt('רק הרשימה והכפתורים החשובים. קליל ונקי.','Just the list and the main buttons.'),'simple'],
      ['full',tt('מלא','Full'),tt('גם לוח שנה וזמנים, בחירה של כמה מוצרים, שיתוף וסנכרון.','Also calendar, multi-select, sharing and sync.'),'full']],
   set:x=>{const c=V.get();V.set({m:x,h:c.h||[],top:c.top||0});}},
  {k:'dark',h:tt('בהיר או כהה?','Light or dark?'),p:tt('מצב כהה נוח בערב ושומר על הסוללה.','Dark mode is easier at night and saves battery.'),
   cur:()=>isDark()?'dark':'light',
   o:[['light',tt('בהיר','Light'),'','simple'],['dark',tt('כהה','Dark'),'','dark']],
   set:x=>setDark(x==='dark')}];
  if(!desk())s.push({k:'yami',h:tt('איפה יאמי, העוזר החכם?','Where should Yami sit?'),p:tt('יאמי מוסיף מוצרים, עונה על שאלות ומוצא איפה הכי זול.','Yami adds items, answers questions and finds the cheapest store.'),
   cur:()=>V.get().top?'top':'bottom',tall:1,
   o:[['bottom',tt('עיגול למטה בצד','Round button at the bottom'),'','yamibot'],['top',tt('בשורה העליונה, ליד הפעמון','In the top bar, by the bell'),'','yamitop']],
   set:x=>{if(window.yamiTop97)yamiTop97(x==='top');}});
  s.push({k:'size',h:tt('גודל הכתב','Text size'),p:tt('באוטומטי הגודל מותאם למסך שלך.','Automatic fits your screen.'),
   cur:getSize,
   o:[['auto',tt('אוטומטי (מומלץ)','Automatic (recommended)'),tt('לפי גודל המסך','Fits your screen')],['normal',tt('רגיל','Normal'),''],['small',tt('קטן, נכנס יותר במסך','Small, fits more'),''],['xsmall',tt('קטן מאוד','Extra small'),tt('למסכים קטנים במיוחד','For very small screens')]],
   set:setSize});
  return s;}

function open(){let i=0;const S=steps();const N=S.length+1;
  try{localStorage.setItem('yam_tour165','1');localStorage.setItem('yam_setup98','1');}catch(e){}
  const ov=sheet165('setup98','🪄 '+tt('נגדיר את האתר בשבילך','Let\'s set things up'),'');
  const dots=()=>'<div class="dots165">'+Array.from({length:N},(_,j)=>'<i class="'+(j===i?'on':'')+'"></i>').join('')+'</div>';
  function draw(){const b=ov.querySelector('.b165');
    if(i>=S.length){b.innerHTML='<div class="t165"><div class="ic165">🎉</div><h3>'+tt('הכל מוכן!','All set!')+'</h3><p>'+
      tt('אפשר לשנות כל דבר בכל רגע: ⚙️ ← "מה יופיע אצלי" ו"גודל תצוגה".','You can change anything later in ⚙️.')+'</p></div>'+dots()+
      '<div class="row2 wrap15"><button class="btn sec" data-tour98>🧭 '+tt('סיור קצר באתר','Short tour')+'</button><button class="btn" data-x165>'+tt('בואו נתחיל','Let\'s start')+'</button></div>';return;}
    const s=S[i],c=s.cur(),pic=s.o.some(o=>o[3]);
    b.innerHTML='<div class="t165"><h3>'+s.h+'</h3><p>'+s.p+'</p></div>'+
      '<div class="'+(pic?'s98pics':'s98list')+(s.tall?' s98tall':'')+'" role="radiogroup" aria-label="'+s.h+'">'+s.o.map(o=>
        '<button type="button" class="s98o" role="radio" data-s98="'+o[0]+'" aria-checked="'+(o[0]===c)+'">'+
        (o[3]?'<img src="'+IMG(o[3])+'" alt="'+tt('צילום מסך: ','Screenshot: ')+o[1]+'" loading="lazy">':'')+
        '<b>'+o[1]+'</b>'+(o[2]?'<small>'+o[2]+'</small>':'')+'</button>').join('')+'</div>'+
      (pic?'<p class="s98cap">'+(desk()?tt('צילומי מסך אמיתיים, כך זה נראה במחשב.','Real screenshots, as on a computer.'):tt('הצילומים מתוך האפליקציה, כך זה נראה בטלפון.','Screenshots from the app, as on a phone.'))+'</p>':'')+dots()+
      '<div class="row2 wrap15">'+(i?'<button class="btn sec" data-p98>→ '+tt('הקודם','Back')+'</button>':'<button class="btn sec" data-x165>'+tt('דלג','Skip')+'</button>')+
      '<button class="btn" data-n98>'+tt('הבא','Next')+' ←</button></div>';}
  draw();
  ov.addEventListener('click',e=>{const o=e.target.closest('[data-s98]');
    if(o){S[i].set(o.dataset.s98);draw();return;}
    if(e.target.closest('[data-n98]')){i++;draw();return;}
    if(e.target.closest('[data-p98]')){i--;draw();return;}
    if(e.target.closest('[data-tour98]')){ov.remove();if(typeof openTour165==='function')openTour165();}});}
window.openSetup98=open;
})();
