/* 📢 פרסומות מרשת easy-click (תשלום לפי קליק) — באנר רחב אחד מעל הרשימה.
   לא מריצים את ads.js שלהם בדף: סקריפט חיצוני היה מקבל גישה לכל האתר (הרשימות והחיבור לחשבון).
   במקום זה עושים בדיוק מה שהסקריפט שלהם עושה: מבקשים את הפרסומות, מציגים תמונה עם קישור הלחיצה שלהם,
   ומדווחים צפייה רק אחרי שהבאנר נראה לפחות בחצי שלו שנייה שלמה.
   מי רואה: כולם (גם מנהלים — כל קליק הוא הכנסה), חוץ מהאפליקציה האופליין ומי שקיבל מהבעלים "בונוס בלי פרסומות" (profiles.noads_until).
   ✕: רק למשתמשי PRO — פעם ביום, מסתיר לשעה (מופיע אחרי 3 שניות, בפס נפרד מתחת לתמונה, לא על הפרסומת).
   רק בלשונית הרשימה, לא כשיש באנר שלנו למעלה. שליטה מהבק אופיס (ads.ec: off / admins / all) */
(function(){
  const EC_BASE='https://easy-click.online',EC_REF='167',EC_SLOT='header',EC_ROTATE=15000,EC_X_AFTER=3,EC_HIDE_MS=3600e3;
  const PRO_KEY='yamh_ec_pro',BONUS_KEY='yamh_noads_seen';
  const el=document.querySelector('#ecAd');if(!el)return;
  let camps=[],idx=-1,rotT=null,xT=null,viewT=null,onScreen=false,pending=null,loaded=false,loading=false;
  let noadsUntil=null,noadsAt=0; /* בונוס מהבעלים: null = אין · 'infinity' = לתמיד · ISO = עד מתי */
  const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();};
  const proState=()=>{try{return JSON.parse(localStorage.getItem(PRO_KEY)||'{}');}catch(e){return {};}};
  const isPro=()=>!!(window.pro2&&pro2.isPro());
  const proHidden=()=>{const s=proState();return isPro()&&s.until>Date.now();};
  const proCanHide=()=>isPro()&&proState().day!==today();
  const bonusActive=()=>noadsUntil==='infinity'||(!!noadsUntil&&Date.parse(noadsUntil)>Date.now());
  const mode=()=>window.ecMode||'admins';
  const okImg=u=>/^https:\/\/[^\s"'<>()\\`]+$/i.test(String(u||''))?String(u):'';
  const fmtUntil=u=>{if(u==='infinity')return 'לתמיד';try{return 'עד '+new Date(u).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});}catch(e){return '';}};
  const allowed=()=>{
    if(typeof OFF_APP!=='undefined'&&OFF_APP)return false;
    if(mode()==='off'||(mode()==='admins'&&!(typeof isAdmin==='function'&&isAdmin())))return false;
    if(bonusActive()||proHidden()||document.body.dataset.tab!=='list')return false;
    const yb=document.querySelector('#ybTop');if(yb&&!yb.hidden)return false; /* פרסומת שלנו קודמת */
    return true;};
  function hide(){el.hidden=true;el.classList.remove('ecbonus');clearInterval(rotT);rotT=null;clearTimeout(viewT);pending=null;}
  async function load(){if(loaded||loading)return;loading=true;
    try{const u=EC_BASE+'/wp-json/ad-network/v1/get-ads?slot='+EC_SLOT+'&ref='+EC_REF+'&domain='+encodeURIComponent(location.hostname);
      const r=await fetch(u,{credentials:'omit',cache:'no-store'});const d=await r.json();
      camps=((d&&d.campaigns)||[]).filter(c=>c&&c.id&&okImg(c.image));
      for(let i=camps.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[camps[i],camps[j]]=[camps[j],camps[i]];}
      loaded=true;}catch(e){camps=[];}/* נחסם (סינון / בלי אינטרנט) — פשוט אין באנר */
    loading=false;}
  /* הבונוס מהבעלים: נבדק בשרת (המשתמש לא יכול לתת לעצמו), לכל היותר פעם ב-10 דקות */
  async function loadBonus(){if(typeof sb==='undefined'||!sb||typeof authUser==='undefined'||!authUser||Date.now()-noadsAt<10*60e3)return;noadsAt=Date.now();
    try{const {data,error}=await sb.rpc('my_noads',{});if(!error)noadsUntil=data?(/^infinity$/i.test(String(data))?'infinity':String(data)):null;}catch(e){}}
  /* "קיבלת בונוס" — פעם אחת לכל בונוס חדש, במקום הבאנר */
  function bonusNotice(){if(!bonusActive()||document.body.dataset.tab!=='list')return false;let seen='';try{seen=localStorage.getItem(BONUS_KEY)||'';}catch(e){}
    if(seen===noadsUntil)return false;
    clearInterval(rotT);el.classList.add('ecbonus');
    el.innerHTML='<div class="ecbn"><span class="ecbi" aria-hidden="true">🎁</span><span><b>קיבלת בונוס מהמנהל!</b><br>בלי פרסומות '+esc(fmtUntil(noadsUntil))+'. תודה שאת/ה איתנו.</span><button class="ecbx" type="button" aria-label="סגירה">✕</button></div>';
    el.hidden=false;return true;}
  function draw(){if(!camps.length)return hide();idx=(idx+1)%camps.length;const c=camps[idx];
    const click=EC_BASE+'/ad-click/?campaign='+encodeURIComponent(c.id)+'&partner='+EC_REF+'&domain='+encodeURIComponent(location.hostname)+'&impression='+(100000000+Math.floor(Math.random()*900000000));
    const x=el.querySelector('.ecx');const xReady=x&&!x.hidden;
    const side=proCanHide()?'<button class="ecx" type="button" aria-label="הסתרת הפרסומת לשעה"'+(xReady?'':' hidden')+'>✕ הסתרה לשעה</button>':
      isPro()?'<span class="ecnote">ההסתרה של היום נוצלה</span>':'<span class="ecnote">⭐ ב-PRO אפשר להסתיר</span>';
    el.innerHTML='<a class="ecpic" href="'+esc(click)+'" target="_blank" rel="noopener sponsored"><img src="'+esc(okImg(c.image))+'" alt="פרסומת" width="1800" height="300"></a>'+
      '<div class="ecbar"><span class="ectag">פרסומת</span><span class="eccred">מופעל ע״י <a href="'+EC_BASE+'/?aff='+EC_REF+'" target="_blank" rel="noopener sponsored">איזיקליק</a></span>'+side+'</div>';
    pending=c;arm();}
  /* צפייה נספרת רק כשהבאנר באמת נראה (50% ממנו, שנייה אחת, הלשונית בחזית) — כמו בסקריפט שלהם */
  function arm(){clearTimeout(viewT);if(!pending||!onScreen||document.hidden||el.hidden)return;const c=pending;
    viewT=setTimeout(()=>{if(pending!==c)return;pending=null;const b=new URLSearchParams({campaign:c.id,partner:EC_REF,domain:location.hostname});
      try{if(navigator.sendBeacon&&navigator.sendBeacon(EC_BASE+'/wp-json/ad-network/v1/view',b))return;}catch(e){}
      fetch(EC_BASE+'/wp-json/ad-network/v1/view',{method:'POST',body:b,mode:'no-cors',credentials:'omit',keepalive:true}).catch(()=>{});},1000);}
  if('IntersectionObserver' in window)new IntersectionObserver(es=>{const e=es[es.length-1];onScreen=e.isIntersecting&&e.intersectionRatio>=.5;arm();},{threshold:[0,.5,1]}).observe(el);else onScreen=true;
  document.addEventListener('visibilitychange',()=>{arm();if(document.visibilityState==='visible')update();});
  async function update(){
    await loadBonus();
    if(el.classList.contains('ecbonus')&&!el.hidden)return;
    if(bonusNotice())return;
    if(!allowed())return hide();
    await load();if(!allowed()||!camps.length)return hide();
    if(!el.hidden)return;
    el.hidden=false;idx=-1;draw();
    if(camps.length>1){clearInterval(rotT);rotT=setInterval(()=>{if(!document.hidden)draw();},EC_ROTATE);}
    /* ✕ (רק פרו) מופיע אחרי 3 שניות, כדי שלא ייסגר בטעות לפני שראו. הוא לא חלק מהקישור — לחיצה עליו רק מסתירה */
    clearTimeout(xT);xT=setTimeout(()=>{const x=el.querySelector('.ecx');if(x)x.hidden=false;},EC_X_AFTER*1000);}
  el.addEventListener('click',e=>{
    if(e.target.closest('.ecbx')){e.preventDefault();try{localStorage.setItem(BONUS_KEY,noadsUntil||'');}catch(err){}hide();return;}
    if(!e.target.closest('.ecx')||!proCanHide())return;e.preventDefault();e.stopPropagation();
    try{localStorage.setItem(PRO_KEY,JSON.stringify({day:today(),until:Date.now()+EC_HIDE_MS}));}catch(err){}
    hide();if(typeof flash==='function')flash('⭐ הפרסומת מוסתרת לשעה');});
  new MutationObserver(()=>update()).observe(document.body,{attributes:true,attributeFilter:['data-tab']});
  {const yb=document.querySelector('#ybTop');if(yb)new MutationObserver(()=>update()).observe(yb,{attributes:true,attributeFilter:['hidden']});}
  setInterval(()=>{if(!document.hidden&&el.hidden)update();},5*60e3); /* השעה של פרו נגמרה / הבונוס נגמר — הבאנר חוזר */
  window.ecAdRefresh=()=>{noadsAt=0;update();};
  setTimeout(update,2500); /* אחרי שהרשימה נטענה — לא מאט את הפתיחה */

  /* 🎁 בק אופיס ← פרסומות: הבעלים נותן "בונוס בלי פרסומות" למשתמש (שעות / ימים / לתמיד). המשתמש מקבל התראה ורואה הודעה באתר */
  const DUR=[[1,'שעה'],[3,'3 שעות'],[24,'יום'],[72,'3 ימים'],[168,'שבוע'],[720,'חודש'],[-1,'לתמיד']];
  window.ecBonusUI=function(box){if(!box)return;let q='';
    const owner=typeof isOwner==='function'&&isOwner();
    box.innerHTML='<h2>🎁 בונוס: בלי פרסומות</h2><p class="muted">מתנה מהמנהל למשתמש מסוים: לא יראה את באנר הפרסומות לזמן שתבחר. הוא מקבל התראה ורואה באתר "קיבלת בונוס מהמנהל". רק הבעלים יכול לתת או לבטל.</p>'+
      '<div id="ecbActive"><p class="muted">טוען...</p></div>'+
      (owner?'<label style="margin-top:10px">לתת בונוס למשתמש</label><input id="ecbQ" style="width:100%" placeholder="🔍 חיפוש משתמש (שם או מייל)"><div id="ecbRes"></div>':'');
    const row=(u,act)=>'<div class="ecbrow"><div class="grow"><b>'+esc(u.name||u.email||'—')+'</b><small>'+esc(u.email||'')+(u.until?' · 🎁 '+esc(fmtUntil(/^infinity$/i.test(u.until)?'infinity':u.until)):'')+'</small></div>'+act+'</div>';
    const pick=id=>'<select data-ecbdur="'+esc(id)+'" style="width:auto">'+DUR.map(([h,t])=>'<option value="'+h+'"'+(h===24?' selected':'')+'>'+t+'</option>').join('')+'</select><button class="btn sm" type="button" data-ecbgive="'+esc(id)+'">🎁 לתת</button>';
    const loadActive=async()=>{const b=box.querySelector('#ecbActive');const {data,error}=await sb.rpc('admin_noads_list');
      if(error){b.innerHTML='<p class="muted">⚠️ '+esc(error.message)+(/function|schema cache/i.test(error.message)?' · צריך להריץ את קוד ה-SQL':'')+'</p>';return;}
      b.innerHTML=(data||[]).length?'<b style="display:block;margin:6px 0">יש להם עכשיו בונוס ('+data.length+')</b>'+data.map(u=>row(u,owner?'<button class="btn sm sec" type="button" data-ecbstop="'+esc(u.user_id)+'">ביטול</button>':'')).join(''):'<p class="muted">אין כרגע משתמשים עם בונוס.</p>';};
    const search=async()=>{const r=box.querySelector('#ecbRes');if(!r)return;if(!q){r.innerHTML='';return;}
      const {data,error}=await sb.rpc('admin_pro_users',{p_q:q,p_filter:''});
      r.innerHTML=error?'<p class="muted">⚠️ '+esc(error.message)+'</p>':(data||[]).slice(0,20).map(u=>row(u,pick(u.user_id))).join('')||'<p class="muted">לא נמצאו משתמשים.</p>';};
    loadActive();
    let tm;const qi=box.querySelector('#ecbQ');if(qi)qi.oninput=e=>{clearTimeout(tm);q=e.target.value.trim();tm=setTimeout(search,350);};
    box.addEventListener('click',async e=>{const g=e.target.closest('[data-ecbgive]'),s=e.target.closest('[data-ecbstop]');if(!g&&!s)return;e.stopPropagation();
      const id=(g||s).dataset.ecbgive||(g||s).dataset.ecbstop;
      const h=g?+box.querySelector('[data-ecbdur="'+CSS.escape(id)+'"]').value:0;
      const {error}=await sb.rpc('admin_noads_set',{p_user:id,p_hours:h});
      if(typeof flash==='function')flash(error?'⚠️ '+error.message:g?'🎁 הבונוס ניתן (ונשלחה לו התראה)':'הבונוס בוטל');
      loadActive();search();});};
})();
