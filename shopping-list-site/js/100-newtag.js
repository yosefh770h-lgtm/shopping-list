/* 🆕 תווית "חדש" על כל דבר חדש באתר ובאפליקציה (דצמבר 2026)
   מוצגת על הכפתור/השורה החדשה עד שלוחצים עליה פעם אחת, ואז נעלמת — גם במכשירים האחרים של אותו חשבון (prefs.nw100 עובר עם ההגדרות, js/078-setsync.js).
   כשהדבר החדש מוחבא בתוך מסך אחר (למשל שורה בתוך "מה יופיע אצלי"), על הכפתור שפותח אותו (☰, לשונית) מופיעה נקודה קטנה, כדי שידעו להיכנס.
   זה בנוסף לחלון "🆕 מה חדש" (js/091-whatsnew.js) — לא במקומו.

   ➕ כשמוסיפים משהו חדש: שורה אחת ב-NEW100 למטה.
      id   — שם קבוע (לא לשנות אחרי שפורסם, כי לפיו נזכר מה כבר נלחץ)
      v    — גרסת האתר שבה נוסף (APP_VERSION של העדכון)
      sel  — איפה לשים את התווית (CSS). אם יש שם <span> ראשון (כמו בשורת הגדרות) — התווית נכנסת אליו, ליד הטקסט
      hit  — (לא חובה) לחיצה איפה מסמנת "ראו". ברירת מחדל: sel
      via  — (לא חובה) הכפתורים שפותחים את המסך שבו זה נמצא — מקבלים נקודה
      when — (לא חובה) פונקציה: מציגים רק כשהיא מחזירה true (למשל לא באפליקציה האופליין)
   התווית יורדת לבד 45 יום אחרי הגרסה (לפי התאריך שלה ב-CHANGELOG), ואז אפשר למחוק את השורה.
   גם משתמשים חדשים וגם ותיקים רואים אותה — כך כל מי שנכנס יודע מה נוסף לאחרונה. */
(function(){
const NEW100=[
  {id:'view97',   v:34, sel:'[data-v97open]', via:['#btnMenu']},
  {id:'yamitop97',v:34, sel:'[data-v97top]',  via:['#btnMenu','[data-v97open]']},
  {id:'sugg98',   v:36, sel:'[data-r2s="sugg"]', via:['#btnMenu']},
  {id:'upd95',    v:31, sel:'#upd95>h3', hit:'#upd95', via:['.tab[data-t="prices"]','.seg [data-sview="upd"]']},
  {id:'usb53',    v:35, sel:'.usb53,[data-r2s="usb"]', via:['#btnMenu']},
  {id:'apps150',  v:38, sel:'#r2s4>h4', hit:'#r2s4', via:['#btnMenu'], when:()=>!window.OFF_APP},
  {id:'devs101',  v:42, sel:'[data-r2s="devs"]', via:['#btnMenu']}
];
const DAYS=45;
const L=(he,en)=>typeof prefs!=='undefined'&&prefs.lang==='en'?en:he;
/* מתי יצאה כל גרסה — מתוך CHANGELOG */
const dayOf=v=>{const c=(typeof CHANGELOG!=='undefined'?CHANGELOG:[]).find(x=>+x[0]===v);const t=c?Date.parse(c[1]):NaN;return isNaN(t)?Date.now():t;};
function st(){let s=prefs.nw100;if(!s||typeof s!=='object'||!Array.isArray(s.s))s=prefs.nw100={s:[]};return s;}
const live=()=>{const s=st(),now=Date.now();return NEW100.filter(f=>(!f.when||f.when())&&s.s.indexOf(f.id)<0&&now-dayOf(f.v)<DAYS*864e5);};
/* כשמסנכרנים בין מכשירים: מה שנלחץ באחד — נלחץ בכולם */
window.nw100Merge=(a,b)=>{const ok=x=>x&&typeof x==='object'&&Array.isArray(x.s);if(!ok(a))return b;if(!ok(b))return a;
  const ids=NEW100.map(f=>f.id);
  return {s:Array.from(new Set(a.s.concat(b.s))).filter(i=>ids.indexOf(i)>=0)};};

const lbl=el=>{const c=el.firstElementChild;return c&&c.tagName==='SPAN'&&!c.classList.contains('r2v')?c:null;};
function draw(){let fs;try{fs=live();}catch(e){return;}
  const on=new Set(fs.map(f=>f.id));
  document.querySelectorAll('.nw100').forEach(t=>{if(!on.has(t.dataset.nw))t.remove();});
  fs.forEach(f=>document.querySelectorAll(f.sel).forEach(el=>{if(el.querySelector('.nw100'))return;
    (lbl(el)||el).insertAdjacentHTML('beforeend','<span class="nw100" data-nw="'+f.id+'">'+L('חדש','New')+'</span>');}));
  /* נקודה על מה שפותח את המסך — לא על מה שכבר יש עליו "חדש". בשורה: ליד הטקסט, בכפתור: בפינה */
  const vias=[...new Set([].concat(...fs.map(f=>f.via||[])))];
  const want=new Set();vias.forEach(v=>document.querySelectorAll(v).forEach(p=>{if(!p.querySelector('.nw100'))want.add(p);}));
  document.querySelectorAll('.nw100p').forEach(p=>{if(!want.has(p)){p.classList.remove('nw100p');p.querySelectorAll('.nw100d').forEach(d=>d.remove());}});
  want.forEach(p=>{if(p.classList.contains('nw100p'))return;p.classList.add('nw100p');const l=lbl(p);
    if(l){l.insertAdjacentHTML('beforeend','<i class="nw100d in" aria-hidden="true"></i>');return;}
    if(getComputedStyle(p).position==='static')p.style.position='relative';
    p.insertAdjacentHTML('beforeend','<i class="nw100d" aria-hidden="true"></i>');});}

let q=0;const later=()=>{if(q)return;q=requestAnimationFrame(()=>{q=0;mo.disconnect();draw();mo.observe(document.body,{childList:true,subtree:true});});};
const mo=new MutationObserver(later);
/* לחיצה על הדבר החדש = ראו אותו. התווית נעלמת ונשמר (גם בחשבון) */
document.addEventListener('click',e=>{const t=e.target;if(!t||!t.closest)return;let hit=null;
  try{hit=live().filter(f=>t.closest(f.hit||f.sel));}catch(x){return;}
  if(!hit.length)return;const s=st();hit.forEach(f=>s.s.push(f.id));try{savePrefs();}catch(x){}later();},true);
draw();mo.observe(document.body,{childList:true,subtree:true});
})();
