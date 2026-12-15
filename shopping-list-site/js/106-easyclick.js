/* 📢 פרסומות מרשת easy-click (תשלום לפי קליק) — באנר רחב אחד מעל הרשימה.
   לא מריצים את ads.js שלהם בדף: סקריפט חיצוני היה מקבל גישה לכל האתר (הרשימות והחיבור לחשבון).
   במקום זה עושים בדיוק מה שהסקריפט שלהם עושה: מבקשים את הפרסומות, מציגים תמונה עם קישור הלחיצה שלהם,
   ומדווחים צפייה רק אחרי שהבאנר נראה לפחות בחצי שלו שנייה שלמה.
   כללים: מסומן "פרסומת" · ✕ אמיתי (מחוץ לקישור) שמופיע אחרי 3 שניות וסוגר עד מחר · לא אצל פרו · לא באפליקציה האופליין ·
   רק בלשונית הרשימה · לא כשיש פרסומת שלנו למעלה · שליטה מהבק אופיס (ads.ec: off / admins / all) */
(function(){
  const EC_BASE='https://easy-click.online',EC_REF='167',EC_SLOT='header',EC_ROTATE=15000,EC_X_AFTER=3,EC_KEY='yamh_ec_closed';
  const el=document.querySelector('#ecAd');if(!el)return;
  let camps=[],idx=-1,rotT=null,xT=null,viewT=null,onScreen=false,pending=null,loaded=false,loading=false;
  const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();};
  const closedToday=()=>{try{return localStorage.getItem(EC_KEY)===today();}catch(e){return false;}};
  const mode=()=>window.ecMode||'admins';
  const okImg=u=>/^https:\/\/[^\s"'<>()\\`]+$/i.test(String(u||''))?String(u):'';
  const allowed=()=>{
    if(typeof OFF_APP!=='undefined'&&OFF_APP)return false;
    if(mode()==='off'||(mode()==='admins'&&!(typeof isAdmin==='function'&&isAdmin())))return false;
    if(window.pro2&&pro2.isPro())return false;
    if(closedToday()||document.body.dataset.tab!=='list')return false;
    const yb=document.querySelector('#ybTop');if(yb&&!yb.hidden)return false; /* פרסומת שלנו קודמת */
    return true;};
  function hide(){el.hidden=true;clearInterval(rotT);rotT=null;clearTimeout(viewT);pending=null;}
  async function load(){if(loaded||loading)return;loading=true;
    try{const u=EC_BASE+'/wp-json/ad-network/v1/get-ads?slot='+EC_SLOT+'&ref='+EC_REF+'&domain='+encodeURIComponent(location.hostname);
      const r=await fetch(u,{credentials:'omit',cache:'no-store'});const d=await r.json();
      camps=((d&&d.campaigns)||[]).filter(c=>c&&c.id&&okImg(c.image));
      for(let i=camps.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[camps[i],camps[j]]=[camps[j],camps[i]];}
      loaded=true;}catch(e){camps=[];}/* נחסם (סינון / בלי אינטרנט) — פשוט אין באנר */
    loading=false;}
  function draw(){if(!camps.length)return hide();idx=(idx+1)%camps.length;const c=camps[idx];
    const click=EC_BASE+'/ad-click/?campaign='+encodeURIComponent(c.id)+'&partner='+EC_REF+'&domain='+encodeURIComponent(location.hostname)+'&impression='+(100000000+Math.floor(Math.random()*900000000));
    const x=el.querySelector('.ecx');const xReady=x&&!x.hidden;
    el.innerHTML='<a class="ecpic" href="'+esc(click)+'" target="_blank" rel="noopener sponsored"><img src="'+esc(okImg(c.image))+'" alt="פרסומת" width="1800" height="300"></a>'+
      '<div class="ecbar"><span class="ectag">פרסומת</span><span class="eccred">מופעל ע״י <a href="'+EC_BASE+'/?utm_source=powered" target="_blank" rel="noopener">איזיקליק</a></span>'+
      '<button class="ecx" type="button" aria-label="סגירת הפרסומת"'+(xReady?'':' hidden')+'>✕ סגירה</button></div>';
    pending=c;arm();}
  /* צפייה נספרת רק כשהבאנר באמת נראה (50% ממנו, שנייה אחת, הלשונית בחזית) — כמו בסקריפט שלהם */
  function arm(){clearTimeout(viewT);if(!pending||!onScreen||document.hidden||el.hidden)return;const c=pending;
    viewT=setTimeout(()=>{if(pending!==c)return;pending=null;const b=new URLSearchParams({campaign:c.id,partner:EC_REF,domain:location.hostname});
      try{if(navigator.sendBeacon&&navigator.sendBeacon(EC_BASE+'/wp-json/ad-network/v1/view',b))return;}catch(e){}
      fetch(EC_BASE+'/wp-json/ad-network/v1/view',{method:'POST',body:b,mode:'no-cors',credentials:'omit',keepalive:true}).catch(()=>{});},1000);}
  if('IntersectionObserver' in window)new IntersectionObserver(es=>{const e=es[es.length-1];onScreen=e.isIntersecting&&e.intersectionRatio>=.5;arm();},{threshold:[0,.5,1]}).observe(el);else onScreen=true;
  document.addEventListener('visibilitychange',arm);
  async function update(){
    if(!allowed())return hide();
    await load();if(!allowed()||!camps.length)return hide();
    if(!el.hidden)return;
    el.hidden=false;idx=-1;draw();
    if(camps.length>1){clearInterval(rotT);rotT=setInterval(()=>{if(!document.hidden)draw();},EC_ROTATE);}
    /* ✕ מופיע אחרי 3 שניות, כדי שהבאנר לא ייסגר בטעות לפני שראו אותו. הוא לא חלק מהקישור — לחיצה עליו רק סוגרת */
    clearTimeout(xT);xT=setTimeout(()=>{const x=el.querySelector('.ecx');if(x)x.hidden=false;},EC_X_AFTER*1000);}
  el.addEventListener('click',e=>{if(!e.target.closest('.ecx'))return;e.preventDefault();e.stopPropagation();
    try{localStorage.setItem(EC_KEY,today());}catch(err){}hide();});
  new MutationObserver(()=>update()).observe(document.body,{attributes:true,attributeFilter:['data-tab']});
  {const yb=document.querySelector('#ybTop');if(yb)new MutationObserver(()=>update()).observe(yb,{attributes:true,attributeFilter:['hidden']});}
  window.ecAdRefresh=update;
  setTimeout(update,2500); /* אחרי שהרשימה נטענה — לא מאט את הפתיחה */
})();
