/* 📲 כניסה ראשונה מטלפון: "להוריד את האפליקציה (מומלץ)" או "להמשיך באתר" (דצמבר 2026, הצעה של משתמש)
   מי שקיבל קישור ונכנס בפעם הראשונה — לפני מסך הכניסה, האשף וההגדרות — נשאל פעם אחת אם להוריד את האפליקציה.
   מי שיש לו אפליקציה משתמש בה הרבה יותר מאשר נכנס לאתר.
   אנדרואיד: חלון ההורדה הרגיל (openApk53, js/058.js). אייפון: איך מוסיפים את האתר למסך הבית.
   לא מוצג: בתוך האפליקציה (רגילה או אופליין), במחשב, למי שכבר השתמש באתר במכשיר הזה, למי שפתח את האתר מהאייקון,
   ובקישור שנועד למשהו מסוים (#join, ?apk, הרשמה וכו') — כדי לא להפריע לו.
   אין כאן שום עקיפה של סינון: בטלפון מסונן שלא מאפשר התקנה ממשיכים באתר כרגיל. */
(function(){
const ua=navigator.userAgent||'',tt=(he,en)=>typeof T==='function'?T(he,en):he;
const KEY='yam_app105';
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v);}catch(e){return null;}};
const and=/Android/i.test(ua),ios=/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1);
let pwa=false;try{pwa=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;}catch(e){}
if(/YamShopping(App|Offline)\//.test(ua)||pwa||!(and||ios)||ls(KEY))return;
/* מי שכבר השתמש כאן — לא שואלים, ולא ישאלו לעולם */
if(!window.__fresh105||ls('yam_tour165')){ls(KEY,'old');return;}
/* קישור עם מטרה (הצטרפות לרשימה, הרשמה, הורדה ישירה, איפוס) — לא מפריעים */
if(window.__link105)return; /* נבדק ב-js/boot.js לפני שהכתובת מתנקה */
if(typeof sheet165!=='function'||(and&&typeof window.openApk53!=='function'))return;

function show(){
  if(ls(KEY))return;
  /* חלון אחר כבר פתוח (למשל הודעת מערכת) — מחכים שייסגר */
  if(document.querySelector('.qp15.open,#v8Sheet.open')){setTimeout(show,1500);return;}
  const ov=sheet165('app105',tt('ברוכים הבאים לרשימת קניות','Welcome to Shopping List'),
    '<div class="a105">'+
    '<img src="/icons/app-192.png" alt="" width="72" height="72" class="a105i">'+
    '<h3>'+(and?tt('יש לנו אפליקציה לאנדרואיד','We have an Android app'):tt('אפשר לשים אותנו במסך הבית','Put us on your home screen'))+'</h3>'+
    '<p>'+(and?tt('אותה רשימה ואותו חשבון, באייקון על המסך. נפתחת בלחיצה, סורקת ברקוד, ושולחת תזכורות.','Same list and account, one tap from your home screen.')
              :tt('אייקון על המסך שפותח את האתר כמו אפליקציה, בלחיצה אחת.','An icon that opens the site like an app.'))+'</p>'+
    '<button class="btn a105go" data-go105>'+(and?tt('להוריד את האפליקציה (מומלץ)','Download the app (recommended)'):tt('להוסיף למסך הבית (מומלץ)','Add to home screen (recommended)'))+'</button>'+
    '<button class="btn sec" data-x165>'+tt('להמשיך באתר','Continue on the site')+'</button>'+
    '<div class="a105ios" hidden><ol><li>'+tt('לוחצים על כפתור השיתוף בתחתית ספארי (ריבוע עם חץ למעלה).','Tap the Share button at the bottom of Safari.')+'</li>'+
      '<li>'+tt('בוחרים "הוספה למסך הבית" ולוחצים "הוסף".','Choose "Add to Home Screen" and tap Add.')+'</li>'+
      '<li>'+tt('מעכשיו נכנסים מהאייקון שעל המסך.','From now on open it from the icon.')+'</li></ol>'+
      '<button class="btn" data-x165>'+tt('הבנתי, להמשיך','Got it, continue')+'</button></div>'+
    '<p class="muted-note">'+tt('אפשר גם אחר כך: ⚙️ הגדרות ← האפליקציה.','You can also do it later: ⚙️ Settings → The app.')+'</p></div>');
  
  ls(KEY,'asked');
  ov.addEventListener('click',e=>{
    if(e.target.closest('[data-go105]')){ls(KEY,'app');
      if(and){ov.remove();openApk53('first');}
      else{ov.querySelector('[data-go105]').hidden=true;ov.querySelector('.a105 [data-x165]').hidden=true;ov.querySelector('.a105ios').hidden=false;}
      return;}
    if(e.target.closest('[data-x165]')&&ls(KEY)==='asked')ls(KEY,'site');});
}
/* אחרי שהדף נחשף — לפני מסך הכניסה והאשף */
setTimeout(show,700);
})();
