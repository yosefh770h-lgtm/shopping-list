/* 📢 פרסומות מרשת easy-click (תשלום לפי קליק).
   לא מריצים את ads.js שלהם בדף: סקריפט חיצוני היה מקבל גישה לכל האתר (הרשימות והחיבור לחשבון).
   במקום זה עושים בדיוק מה שהסקריפט שלהם עושה: מבקשים את הפרסומות, מציגים תמונה עם קישור הלחיצה שלהם,
   ומדווחים צפייה רק אחרי שהפרסומת נראתה לפחות בחצי שלה שנייה שלמה.
   איפה: באנר רחב (1800x300) מעל הרשימה · שורת ריבועים (500x500) בתחתית "הבית שלי", היסטוריה ומחירים —
   4 במחשב, 2 בטלפון ובאפליקציה, כל ריבוע פרסומת אחרת. לא במסך הרשימה בזמן קנייה, לא בסריקה ולא בצ'אט.
   מי רואה: כולם (גם מנהלים), חוץ מהאפליקציה האופליין ומי שקיבל מהבעלים "בונוס בלי פרסומות" (profiles.noads_until).
   ✕: רק ל-PRO — פעם ביום, מסתיר את כל הפרסומות לשעה. 👍/👎 מתחת לכל פרסומת: ספירה אנונימית, מוצגת רק בבק אופיס.
   שליטה מהבק אופיס (ads.ec: off / admins / all) */
(function(){
  const EC_BASE='https://easy-click.online',EC_REF='167',EC_ROTATE=15000,EC_X_AFTER=3,EC_HIDE_MS=3600e3;
  const PRO_KEY='yamh_ec_pro',BONUS_KEY='yamh_noads_seen',VOTE_KEY='yamh_ec_votes';
  const SQ_TABS=['home','hist','prices','stores'];
  const elH=document.querySelector('#ecAd');if(!elH)return;
  const elQ=document.createElement('div');elQ.id='ecSq';elQ.className='ecsq';elQ.hidden=true;elQ.setAttribute('aria-label','פרסומות');
  const camps={header:[],sidebar:[]},loaded={},loading={};let offH=0,offQ=0,rotT=null,xT=null;
  let noadsUntil=null,noadsAt=0; /* בונוס מהבעלים: null = אין · 'infinity' = לתמיד · ISO = עד מתי */
  const tab=()=>document.body.dataset.tab||'list';
  const today=()=>{const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();};
  const proState=()=>{try{return JSON.parse(localStorage.getItem(PRO_KEY)||'{}');}catch(e){return {};}};
  const isPro=()=>!!(window.pro2&&pro2.isPro());
  const proHidden=()=>isPro()&&proState().until>Date.now();
  const proCanHide=()=>isPro()&&proState().day!==today();
  const bonusActive=()=>noadsUntil==='infinity'||(!!noadsUntil&&Date.parse(noadsUntil)>Date.now());
  const mode=()=>window.ecMode||'admins';
  const okImg=u=>/^https:\/\/[^\s"'<>()\\`]+$/i.test(String(u||''))?String(u):'';
  const fmtUntil=u=>{if(u==='infinity')return 'לתמיד';try{return 'עד '+new Date(u).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});}catch(e){return '';}};
  const sqCount=()=>matchMedia('(min-width: 900px)').matches?4:2;
  const votes=()=>{try{return JSON.parse(localStorage.getItem(VOTE_KEY)||'{}');}catch(e){return {};}};
  const allowedAny=()=>!(typeof OFF_APP!=='undefined'&&OFF_APP)&&mode()!=='off'&&!(mode()==='admins'&&!(typeof isAdmin==='function'&&isAdmin()))&&!bonusActive()&&!proHidden();
  const allowedH=()=>{if(!allowedAny()||tab()!=='list')return false;const yb=document.querySelector('#ybTop');return !(yb&&!yb.hidden);}; /* פרסומת שלנו למעלה קודמת */
  const allowedQ=()=>allowedAny()&&SQ_TABS.includes(tab());
  /* 📊 ספירה אנונימית (בלי משתמש): חשיפה / 👍 / 👎 / הסתרה — לפי מודעה, מידה ומסך. רק המנהלים רואים */
  const seenStat=new Set();
  function stat(c,size,kind){if(typeof sb==='undefined'||!sb||!c)return;if(kind==='view'){const k=c.id+size+tab();if(seenStat.has(k))return;seenStat.add(k);}
    try{sb.rpc('ec_stat',{p_ad:String(c.id),p_size:size,p_screen:tab(),p_kind:kind,p_img:okImg(c.image)}).then(()=>{},()=>{});}catch(e){}}
  async function load(slot){if(loaded[slot]||loading[slot])return;loading[slot]=true;
    try{const u=EC_BASE+'/wp-json/ad-network/v1/get-ads?slot='+slot+'&ref='+EC_REF+'&domain='+encodeURIComponent(location.hostname);
      const r=await fetch(u,{credentials:'omit',cache:'no-store'});const d=await r.json();
      const a=((d&&d.campaigns)||[]).filter(c=>c&&c.id&&okImg(c.image));
      for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
      camps[slot]=a;loaded[slot]=true;}catch(e){camps[slot]=[];}/* נחסם (סינון / בלי אינטרנט) — פשוט אין פרסומת */
    loading[slot]=false;}
  /* הבונוס מהבעלים: נבדק בשרת (המשתמש לא יכול לתת לעצמו), לכל היותר פעם ב-10 דקות */
  async function loadBonus(){if(typeof sb==='undefined'||!sb||typeof authUser==='undefined'||!authUser||Date.now()-noadsAt<10*60e3)return;noadsAt=Date.now();
    try{const {data,error}=await sb.rpc('my_noads',{});if(!error)noadsUntil=data?(/^infinity$/i.test(String(data))?'infinity':String(data)):null;}catch(e){}}
  function bonusNotice(){if(!bonusActive()||tab()!=='list')return false;let seen='';try{seen=localStorage.getItem(BONUS_KEY)||'';}catch(e){}
    if(seen===noadsUntil)return false;
    elH.classList.add('ecbonus');
    elH.innerHTML='<div class="ecbn"><span class="ecbi" aria-hidden="true">🎁</span><span><b>קיבלת בונוס מהמנהל!</b><br>בלי פרסומות '+esc(fmtUntil(noadsUntil))+'. תודה שאת/ה איתנו.</span><button class="ecbx" type="button" aria-label="סגירה">✕</button></div>';
    elH.hidden=false;return true;}
  const clickUrl=c=>EC_BASE+'/ad-click/?campaign='+encodeURIComponent(c.id)+'&partner='+EC_REF+'&domain='+encodeURIComponent(location.hostname)+'&impression='+(100000000+Math.floor(Math.random()*900000000));
  function voteHtml(c,size){const v=votes()[c.id];
    return '<span class="ecvote" role="group" aria-label="מה דעתך על הפרסומת">'+(v?'<span class="ecthx">תודה!</span>':
      '<button type="button" data-ecv="up" data-ecid="'+esc(String(c.id))+'" data-ecsz="'+size+'" aria-label="פרסומת טובה">👍</button><button type="button" data-ecv="down" data-ecid="'+esc(String(c.id))+'" data-ecsz="'+size+'" aria-label="פרסומת לא מתאימה">👎</button>')+'</span>';}
  const credit='<span class="eccred">מופעל ע״י <a href="'+EC_BASE+'/?aff='+EC_REF+'" target="_blank" rel="noopener sponsored">איזיקליק</a></span>';
  function proBit(xReady){return proCanHide()?'<button class="ecx" type="button" aria-label="הסתרת הפרסומות לשעה"'+(xReady?'':' hidden')+'>✕ הסתרה לשעה</button>':
    isPro()?'<span class="ecnote">ההסתרה של היום נוצלה</span>':'<span class="ecnote">⭐ ב-PRO אפשר להסתיר</span>';}
  function card(c,size){return '<div class="eccard" data-ecid="'+esc(String(c.id))+'" data-ecsz="'+size+'"><a class="ecpic" href="'+esc(clickUrl(c))+'" target="_blank" rel="noopener sponsored"><img src="'+esc(okImg(c.image))+'" alt="פרסומת" width="'+(size==='h'?1800:500)+'" height="'+(size==='h'?300:500)+'"></a>'+
    '<div class="ecbar"><span class="ectag">פרסומת</span>'+(size==='h'?credit:'')+voteHtml(c,size)+'</div></div>';}
  function drawH(){const a=camps.header;if(!a.length){elH.hidden=true;return;}const c=a[offH%a.length];const x=elH.querySelector('.ecx');
    elH.innerHTML=card(c,'h').replace(/<\/div><\/div>$/,proBit(x&&!x.hidden)+'</div></div>');watch();}
  function drawQ(){const a=camps.sidebar,n=Math.min(sqCount(),a.length);if(!n){elQ.hidden=true;return;}const x=elQ.querySelector('.ecx');
    let h='';for(let i=0;i<n;i++)h+=card(a[(offQ+i)%a.length],'q');
    elQ.innerHTML='<div class="ecsqgrid" style="--n:'+n+'">'+h+'</div><div class="ecsqfoot">'+credit+proBit(x&&!x.hidden)+'</div>';watch();}
  /* צפייה נספרת רק כשהפרסומת באמת נראית (50% ממנה, שנייה אחת, הלשונית בחזית) — כמו בסקריפט שלהם */
  const io='IntersectionObserver' in window?new IntersectionObserver(es=>es.forEach(e=>{e.target._vis=e.isIntersecting&&e.intersectionRatio>=.5;arm(e.target);}),{threshold:[0,.5,1]}):null;
  function watch(){document.querySelectorAll('.eccard').forEach(el=>{if(el._w)return;el._w=1;el._pend=1;if(io)io.observe(el);else{el._vis=true;arm(el);}});}
  function arm(el){clearTimeout(el._t);if(!el._pend||!el._vis||document.hidden||!el.isConnected)return;
    el._t=setTimeout(()=>{if(!el._pend||!el.isConnected)return;el._pend=0;const size=el.dataset.ecsz,c=camps[size==='h'?'header':'sidebar'].find(x=>String(x.id)===el.dataset.ecid);if(!c)return;
      const b=new URLSearchParams({campaign:c.id,partner:EC_REF,domain:location.hostname});let sent=false;
      try{sent=!!(navigator.sendBeacon&&navigator.sendBeacon(EC_BASE+'/wp-json/ad-network/v1/view',b));}catch(e){}
      if(!sent)fetch(EC_BASE+'/wp-json/ad-network/v1/view',{method:'POST',body:b,mode:'no-cors',credentials:'omit',keepalive:true}).catch(()=>{});
      stat(c,size,'view');},1000);}
  document.addEventListener('visibilitychange',()=>{document.querySelectorAll('.eccard').forEach(arm);if(document.visibilityState==='visible')update();});
  /* שורת הריבועים יושבת בסוף הדף הפעיל; כשהדף מצויר מחדש היא חוזרת לסוף שלו */
  function placeQ(){let p=document.querySelector('#pane'+tab().charAt(0).toUpperCase()+tab().slice(1));
    /* בעיצוב החדש "הבית שלי" מציג רק את .r2home (חוץ ממסך המלאי) — הריבועים נכנסים לתוכו */
    const rh=p&&!p.classList.contains('r2inv')&&p.querySelector(':scope>.r2home');if(rh)p=rh;
    if(p&&(elQ.parentNode!==p||p.lastElementChild!==elQ))p.appendChild(elQ);return p;}
  new MutationObserver(()=>{if(!elQ.hidden&&allowedQ())placeQ();}).observe(document.querySelector('#paneHome').parentNode,{childList:true,subtree:true});
  function hideAll(){elH.hidden=true;elH.classList.remove('ecbonus');elQ.hidden=true;}
  function startX(){clearTimeout(xT);xT=setTimeout(()=>document.querySelectorAll('.ecad .ecx,.ecsq .ecx').forEach(x=>x.hidden=false),EC_X_AFTER*1000);}
  async function update(){
    await loadBonus();
    if(elH.classList.contains('ecbonus')&&!elH.hidden)return;
    if(bonusNotice()){elQ.hidden=true;return;}
    const wantH=allowedH(),wantQ=allowedQ();
    if(!wantH)elH.hidden=true;if(!wantQ)elQ.hidden=true;if(!wantH&&!wantQ)return;
    await load(wantH?'header':'sidebar');
    if(wantH&&allowedH()&&camps.header.length&&elH.hidden){elH.hidden=false;drawH();startX();}
    if(wantQ&&allowedQ()&&camps.sidebar.length){placeQ();if(elQ.hidden||elQ.querySelectorAll('.eccard').length!==Math.min(sqCount(),camps.sidebar.length)){elQ.hidden=false;drawQ();startX();}}
    clearInterval(rotT);rotT=setInterval(()=>{if(document.hidden)return;if(!elH.hidden&&camps.header.length>1){offH++;drawH();}
      if(!elQ.hidden&&camps.sidebar.length>sqCount()){offQ+=sqCount();drawQ();}},EC_ROTATE);}
  document.addEventListener('click',e=>{const t=e.target;if(!t.closest||!t.closest('#ecAd,#ecSq'))return;
    if(t.closest('.ecbx')){e.preventDefault();try{localStorage.setItem(BONUS_KEY,noadsUntil||'');}catch(err){}hideAll();update();return;}
    const v=t.closest('[data-ecv]');
    if(v){e.preventDefault();const id=v.dataset.ecid,size=v.dataset.ecsz,c=camps[size==='h'?'header':'sidebar'].find(x=>String(x.id)===id);const m=votes();if(m[id]||!c)return;
      m[id]=v.dataset.ecv;try{localStorage.setItem(VOTE_KEY,JSON.stringify(m));}catch(err){}stat(c,size,v.dataset.ecv==='up'?'like':'dislike');
      const g=v.closest('.ecvote');if(g)g.innerHTML='<span class="ecthx">תודה!</span>';return;}
    if(!t.closest('.ecx')||!proCanHide())return;e.preventDefault();
    /* הסתרה של פרו: כל הפרסומות יחד לשעה. נספרת לכל פרסומת שהייתה על המסך */
    document.querySelectorAll('#ecAd .eccard,#ecSq .eccard').forEach(el=>{if(el.offsetParent===null)return;const s=el.dataset.ecsz,c=camps[s==='h'?'header':'sidebar'].find(x=>String(x.id)===el.dataset.ecid);stat(c,s,'hide');});
    try{localStorage.setItem(PRO_KEY,JSON.stringify({day:today(),until:Date.now()+EC_HIDE_MS}));}catch(err){}
    hideAll();if(typeof flash==='function')flash('⭐ הפרסומות מוסתרות לשעה');});
  new MutationObserver(()=>update()).observe(document.body,{attributes:true,attributeFilter:['data-tab']});
  {const yb=document.querySelector('#ybTop');if(yb)new MutationObserver(()=>update()).observe(yb,{attributes:true,attributeFilter:['hidden']});}
  matchMedia('(min-width: 900px)').addEventListener?.('change',()=>{if(!elQ.hidden)drawQ();});
  setInterval(()=>{if(!document.hidden)update();},5*60e3); /* השעה של פרו נגמרה / הבונוס נגמר — הפרסומות חוזרות */
  window.ecAdRefresh=()=>{noadsAt=0;update();};
  setTimeout(update,2500); /* אחרי שהרשימה נטענה — לא מאט את הפתיחה */

  /* 📊 בק אופיס ← פרסומות: איך כל מודעה של easy-click מתקבלת — חשיפות, 👍/👎 והסתרות, לפי מידה ומסך. לא מוצג באתר */
  const SCR={list:'רשימה',home:'הבית שלי',hist:'היסטוריה',prices:'מחירים',stores:'חנויות'};
  window.ecStatsUI=function(box){if(!box)return;let days=30;
    const pct=(a,b)=>b?Math.round(a*100/b)+'%':'—';
    const draw=async()=>{box.innerHTML='<h2>📊 פרסומות easy-click: איך הן מתקבלות</h2><p class="muted">ספירה אנונימית (בלי שמות). 👍/👎 = מה שהמשתמשים סימנו מתחת לפרסומת. "הסתרות" = משתמשי PRO שהסתירו לשעה. המספרים מוצגים רק כאן, לא באתר.</p>'+
        '<select id="ecsDays" style="width:auto">'+[[7,'7 ימים'],[30,'30 יום'],[90,'90 יום']].map(([v,t])=>'<option value="'+v+'"'+(v===days?' selected':'')+'>'+t+'</option>').join('')+'</select><div id="ecsBody"><p class="muted">טוען...</p></div>';
      box.querySelector('#ecsDays').onchange=e=>{days=+e.target.value||30;draw();};
      const {data,error}=await sb.rpc('admin_ec_stats',{p_days:days});const b=box.querySelector('#ecsBody');
      if(error){b.innerHTML='<p class="muted">⚠️ '+esc(error.message)+(/function|schema cache/i.test(error.message)?' · צריך להריץ את קוד ה-SQL':'')+'</p>';return;}
      const r=data||[];if(!r.length){b.innerHTML='<p class="muted">עוד אין נתונים.</p>';return;}
      const T=r.reduce((t,x)=>{t.v+=+x.views;t.l+=+x.likes;t.d+=+x.dislikes;t.h+=+x.hides;return t;},{v:0,l:0,d:0,h:0});
      b.innerHTML='<p style="margin:8px 0"><b>סה״כ:</b> '+T.v+' חשיפות · 👍 '+T.l+' · 👎 '+T.d+' ('+pct(T.d,T.l+T.d)+' מהמצביעים) · הסתרות '+T.h+' ('+pct(T.h,T.v)+' מהחשיפות)</p>'+
        '<div style="overflow-x:auto"><table class="ecstab"><thead><tr><th></th><th>מודעה</th><th>מידה</th><th>מסך</th><th>חשיפות</th><th>👍</th><th>👎</th><th>% 👎</th><th>הסתרות</th><th>% הסתרה</th></tr></thead><tbody>'+
        r.map(x=>'<tr'+((+x.dislikes>=3&&+x.dislikes>+x.likes)?' class="bad"':'')+'><td>'+(okImg(x.img)?'<img src="'+esc(x.img)+'" alt="" loading="lazy">':'')+'</td><td>#'+esc(x.ad)+'</td><td>'+(x.size==='h'?'רחב':'ריבוע')+'</td><td>'+esc(SCR[x.screen]||x.screen)+'</td><td>'+(+x.views)+'</td><td>'+(+x.likes)+'</td><td>'+(+x.dislikes)+'</td><td>'+pct(+x.dislikes,+x.likes+ +x.dislikes)+'</td><td>'+(+x.hides)+'</td><td>'+pct(+x.hides,+x.views)+'</td></tr>').join('')+
        '</tbody></table></div><small class="muted">שורה אדומה = יותר 👎 מ-👍 (לפחות 3). כדאי לבדוק אותה, ואם צריך לחסום את המפרסם אצל easy-click.</small>';};
    draw();};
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
