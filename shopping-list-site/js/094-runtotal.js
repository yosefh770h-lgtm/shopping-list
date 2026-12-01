/* ================= 🧾 כמה עולה הרשימה — תוך כדי שמוסיפים =================
   מי שבוחר בזה (state.runTot.on) בוחר את הסופר שלו, ואז ליד כל מוצר ברשימה רואים כמה הוא עולה שם,
   ובתחתית הרשימה פס קבוע: הסכום של כל הקנייה עד עכשיו, וכמה נשאר מהתקציב (למי שהגדיר) — כדי לדעת אם אפשר להוסיף עוד.
   המחירים מהשרת (/prices לסניף אחד), כולל מבצעים לכולם ומוצרים במשקל (js/093-weigh.js). מתעדכן אחרי כל שינוי ברשימה.
   🏪 לחלק בין סופרים: משווים עם עד 3 סופרים שבוחרים (state.runTot.more, /compare?stores=), או עם כל הסופרים בעיר של הסופר הראשי
   (state.runTot.all, /compare?city= — עד CITY_MAX סניפים, בלי אתרי משלוחים). ליד מוצר שזול יותר בסופר אחר
   מופיע "💡 שופרסל ₪5.90" — לחיצה מעבירה אותו לשם (state.runTot.where). "⚡ הכי זול" מחלק הכול בבת אחת, רק כשלוחצים,
   ולכל היותר ל-SPLIT_MAX סופרים (כדי שלא ישלח אתכם ל-8 סופרים בשביל 20 אגורות).
   📱 מסך קטן: בפס התחתון רק הסכום והתקציב; הפירוט לפי סופר בשורה מעליו, שנשברת לשורות ולא נחתכת. */
(function(){
const $r=s=>document.querySelector(s);
const cfg=()=>{const c=(state.runTot&&typeof state.runTot==='object')?state.runTot:(state.runTot={on:false,store:null,budget:0});
  if(!Array.isArray(c.more))c.more=[];if(!c.where||typeof c.where!=='object')c.where={};return c;};
const MORE_MAX=3,CITY_MAX=30,SPLIT_MAX=3;
/* עם מי משווים: כל העיר, או הסופרים שבחרו */
const cityMode=c=>!!(c.all&&c.store&&c.store.city&&!c.store.online);
const stShort=s=>s?(s.chain_name||'')+(s.name?' · '+s.name:''):'';
const curHtml=s=>s?'🏪 <b>'+esc(s.chain_name||'')+'</b> '+esc([s.name,s.city].filter(Boolean).join(', ')):T('עוד לא נבחר — בוחרים למטה','Not chosen yet — pick below');
const usable=()=>typeof srvShown==='function'&&srvShown();
/* מתעדכן אחרי כל שינוי ברשימה — לכן רק למחוברים (לאורח זה היה שורף את החיפושים לניסיון). אורח שלוחץ מקבל הצעה להירשם */
const member=()=>!(typeof window.srvTriesLeft==='function'&&srvTriesLeft()!==Infinity);
let last={sig:'',total:0,found:0,n:0,per:{},oth:{},eff:{},err:'',busy:false},tmr=0,warn=null;
const curr=()=>myCurrency();
/* הפריטים ברשימה ← אותו סדר כמו בבקשה לשרת (srvItemsParam מאחד שמות זהים) */
function keysOf(items){const ks=[];items.forEach(i=>{const k=norm(i.n);if(k&&!ks.includes(k))ks.push(k);});return ks.slice(0,60);}
function sigOf(){const c=cfg(),its=curList().items;return c.store?c.store.store+'+'+(cityMode(c)?'city:'+c.store.city:c.more.map(x=>x.store).join(','))+'|'+its.map(i=>norm(i.n)+'*'+(i.q||'')+(i.bc||'')).join('|'):'';}
async function refresh(){const c=cfg();if(!c.on||!c.store||!usable()||!member())return;const sig=sigOf();if(sig===last.sig&&!last.err)return;
  const its=curList().items;if(!its.length){last={sig,total:0,found:0,n:0,per:{},oth:{},eff:{},err:'',busy:false};paint();return;}
  last.busy=true;paint();
  try{const ip=srvItemsParam(its),more=c.more.filter(x=>x&&x.store&&x.store!==c.store.store).slice(0,MORE_MAX);
    const q=cityMode(c)?{city:c.store.city,items:ip,limit:CITY_MAX,online:0,exclude:srvHidden().join(',')}:more.length?{stores:more.map(x=>x.store).join(','),items:ip,limit:MORE_MAX}:null;
    const [d,cmp]=await Promise.all([priceApi('/prices',{store:c.store.store,items:ip}),q?priceApi('/compare',q).catch(()=>null):null]);
    if(sig!==sigOf())return;
    const ks=keysOf(its),per={},sub={};let total=0,found=0;
    (d.items||[]).forEach((it,k)=>{const ms=it.matches||[],m=ms[0];if(!m||!ks[k])return;
      /* המוצר המדויק שנבחר לא נמכר בסופר הזה ← לא מחליפים בלי שהמשתמש מאשר: רק מציעים את הכי דומה, והוא לא נכנס לסכום */
      if(m.similar){sub[ks[k]]={code:m.code,name:m.name,cost:m.cost};return;}
      /* מוצר דומה וזול יותר באותו סניף (מתוך ההתאמות לאותו שם) — לפחות 10% ו-50 אגורות פחות */
      const alt=ms.slice(1).filter(x=>x.cost>0&&x.cost<=m.cost*0.9&&m.cost-x.cost>=0.5).sort((a,b)=>a.cost-b.cost)[0];
      per[ks[k]]={cost:m.cost,name:m.name,deal:m.deal,kg:it.kg,est:!!m.per_kg_guess||!!(window.weighParam&&it.kg&&!/ק״ג|גרם|קג|ק"ג/.test((its.find(i=>norm(i.n)===ks[k])||{}).q||'')),alt:alt?{code:alt.code,name:alt.name,cost:alt.cost}:null};total+=m.cost;found++;});
    /* המחירים בסופרים האחרים, לפי אותו סדר מוצרים */
    const oth={},sts=((cmp&&cmp.stores)||[]).filter(st=>st.store!==c.store.store);
    sts.forEach(st=>(st.lines||[]).forEach((l,k)=>{if(!l.found||!ks[k]||!(l.cost>0))return;
      (oth[ks[k]]=oth[ks[k]]||[]).push({store:st.store,chain_name:st.chain_name,name:l.name,cost:l.cost,deal:l.deal});}));
    const prev=last;last={sig,total:0,found,n:ks.length,per,sub,oth,eff:{},err:'',busy:false,store:c.store.store,cmpN:sts.length};split();
    total=last.total;
    void found;checkBudget(prev,its);}
  catch(e){last={...last,err:e.message||'',busy:false};}
  paint();redrawPrices();}
const later=()=>{clearTimeout(tmr);tmr=setTimeout(refresh,700);};
/* איפה קונים כל מוצר: בסופר הראשי, או בסופר שהמשתמש העביר אליו. מחשב גם את הסכום, הפירוט לפי סופר, וכמה אפשר לחסוך */
function split(){const c=cfg(),eff={},by={},opt={};let total=0,found=0;
  const main={store:c.store.store,chain_name:c.store.chain_name,name:c.store.name||''};
  curList().items.forEach(i=>{const k=norm(i.n);if(!k||eff[k])return;const m=last.per[k],os=last.oth[k]||[];
    const opts=(m?[{...main,cost:m.cost,deal:m.deal,name:m.name,est:m.est}]:[]).concat(os.map(o=>({...o,est:m&&m.est})));
    if(!opts.length)return;opt[k]=opts;
    const want=c.where[k],pick=opts.find(o=>o.store===want)||opts[0];
    const low=opts.reduce((a,o)=>o.cost<a.cost?o:a,opts[0]);
    eff[k]={...pick,main:pick.store===main.store,low:(low.store!==pick.store&&pick.cost-low.cost>=0.5&&low.cost<=pick.cost*0.95)?low:null,home:!m||pick.store===main.store?null:{...main,cost:m.cost}};
    total+=pick.cost;found++;
    const b=by[pick.store]||(by[pick.store]={chain_name:pick.chain_name,total:0,n:0});b.total+=pick.cost;b.n++;});
  /* ⚡ התוכנית: מתחילים מהסופר הראשי ומוסיפים כל פעם את הסופר שחוסך הכי הרבה — עד SPLIT_MAX סופרים, ורק כשזה חוסך לפחות שקל */
  const ks=Object.keys(opt),lowIn=(k,S)=>opt[k].reduce((a,o)=>S.has(o.store)&&(!a||o.cost<a.cost)?o:a,null);
  const sumIn=S=>ks.reduce((a,k)=>{const o=lowIn(k,S);return a+(o?o.cost:eff[k].cost);},0);
  const S=new Set([main.store]),cands=[...new Set(ks.flatMap(k=>opt[k].map(o=>o.store)))].filter(s=>s!==main.store);let best=sumIn(S);
  while(S.size<SPLIT_MAX){let add=null,v0=best-1;cands.forEach(s=>{if(S.has(s))return;S.add(s);const v=sumIn(S);S.delete(s);if(v<=v0){v0=v;add=s;}});if(!add)break;S.add(add);best=v0;}
  const plan={};ks.forEach(k=>{const o=lowIn(k,S);plan[k]=o?o.store:eff[k].store;});
  last.eff=eff;last.by=by;last.plan=plan;last.total=Math.round(total*100)/100;last.found=found;last.save=Math.round((total-best)*100)/100;}
/* העברת מוצר לסופר אחר (או חזרה לראשי) — רק בלחיצה של המשתמש */
function moveTo(k,store){const c=cfg();if(!store||store===c.store.store)delete c.where[k];else c.where[k]=store;save();split();paint();redrawPrices();}
function cheapestAll(){const c=cfg();Object.keys(last.plan||{}).forEach(k=>{const s=last.plan[k];if(s===c.store.store)delete c.where[k];else c.where[k]=s;});
  save();const was=last.save;split();paint();redrawPrices();flash('⚡ '+T('חולק לפי הכי זול — חוסכים בערך ','Split by cheapest — you save about ')+fmtPrice(was,curr()));}
function allHome(){cfg().where={};save();split();paint();redrawPrices();}
/* ⚠️ הוסיפו מוצר והקנייה עברה את התקציב → הודעה עדינה מעל הפס, עם הצעה למוצר זול יותר באותו סופר */
function checkBudget(prev,its){const b=Number(cfg().budget)||0;
  if(!b||last.total<=b){warn=null;return;}
  if(prev.store!==last.store||!prev.per)return;/* חישוב ראשון / סופר אחר — לא "הוספה" */
  const added=its.filter(i=>!i.done&&!(prev.eff||{})[norm(i.n)]&&last.eff[norm(i.n)]).sort((a,c)=>(c.ts||0)-(a.ts||0))[0];
  if(!added||last.total<=prev.total)return;
  const k=norm(added.n),v=last.per[k]||{cost:last.eff[k].cost};
  /* הצעה: קודם למוצר שהוסיפו; אם אין — החיסכון הכי גדול ברשימה */
  let sug=v.alt&&last.eff[k].main?{id:added.id,n:added.n,from:v.cost,...v.alt}:null;
  if(!sug)its.forEach(i=>{const x=last.per[norm(i.n)],e=last.eff[norm(i.n)];if(i.done||!x||!x.alt||!e||!e.main)return;const save=x.cost-x.alt.cost;if(!sug||save>sug.from-sug.cost)sug={id:i.id,n:i.n,from:x.cost,...x.alt};});
  warn={id:added.id,n:added.n,cost:last.eff[k].cost,over:Math.round((last.total-b)*100)/100,sug};}
function warnHtml(){if(!warn)return '';const cur=curr(),s=warn.sug;
  return '<div class="rt94w" id="rt94w" role="status"><button type="button" class="rt94wx" data-rt94w="x" aria-label="'+T('סגירה','Close')+'">✕</button>'+
    '<b>⚠️ '+esc(T('עם '+warn.n+' הקנייה עוברת את התקציב ב-','With '+warn.n+' you are over budget by '))+fmtPrice(warn.over,cur)+'</b>'+
    (s?'<p>💡 '+esc(T('זול יותר באותו סופר: ','Cheaper at the same store: '))+'<b>'+esc(s.name)+'</b> '+fmtPrice(s.cost,cur)+' '+esc(T('במקום '+s.n,'instead of '+s.n))+' · '+T('חוסכים ','save ')+fmtPrice(Math.round((s.from-s.cost)*100)/100,cur)+'</p>':'')+
    '<div class="rt94wb">'+(s?'<button type="button" class="rt94sw" data-rt94w="swap">🔄 '+T('להחליף','Swap')+'</button>':'')+
    '<button type="button" class="sec" data-rt94w="del">🗑️ '+esc(T('להוריד את '+warn.n,'Remove '+warn.n))+'</button><button type="button" class="sec" data-rt94w="x">'+T('להשאיר','Keep')+'</button></div></div>';}
function warnAct(a){const w=warn;warn=null;if(!w){paint();return;}
  if(a==='swap'&&w.sug){const it=curList().items.find(i=>i.id===w.sug.id);if(it){it.bc=w.sug.code;it.bn=String(w.sug.name||'').slice(0,80);it.bq=it.n;it.ts=Date.now();save();render();flash('🔄 '+T('הוחלף ל','Swapped to ')+w.sug.name);}return;}
  if(a==='del'){removeItem(w.id);return;}
  paint();}
/* 💬 ליד כל מוצר: "≈ ‏6.90 ₪" (משוער כשהמשקל לפי יחידות) */
function tagItems(){const p=$r('#paneList');if(!p)return;const its=curList().items,cur=curr(),multi=hasCmp();
  p.querySelectorAll('.rt94p,.rt94mv').forEach(x=>x.remove());
  its.forEach(i=>{const k=norm(i.n),v=last.eff[k],sb=!v&&last.sub&&last.sub[k];if(!v&&!sb)return;const host=p.querySelector('[data-tgl="'+CSS.escape(i.id)+'"]');const bub=host&&host.closest('.bub,.it');if(!bub)return;
    const box=bub.querySelector('.bl2')||bub;
    if(sb){box.insertAdjacentHTML('beforeend',subHtml(k,sb));return;}
    const tag=document.createElement('span');tag.className='rt94p'+(v.deal?' deal':'')+(v.main?'':' away');
    tag.title=v.name+(v.deal?' · '+(v.deal.text||''):'');
    tag.textContent=(v.est?'≈ ':'')+fmtPrice(v.cost,cur)+(v.deal?' 🔥':'')+(multi&&!v.main?' · '+v.chain_name:'');box.appendChild(tag);
    /* זול יותר בסופר אחר → הצעה; מוצר שהועבר → אפשר להחזיר */
    const mv=v.low;
    if(mv){const b=document.createElement('button');b.type='button';b.className='rt94mv';b.dataset.rt94mv=k+'|'+mv.store;
      b.title=T('להעביר את '+i.n+' ל'+mv.chain_name,'Move to '+mv.chain_name);b.textContent='💡 '+mv.chain_name+' '+fmtPrice(mv.cost,cur);box.appendChild(b);}
    else if(v.home){const b=document.createElement('button');b.type='button';b.className='rt94mv back';b.dataset.rt94mv=k+'|';
      b.title=T('להחזיר ל'+v.home.chain_name,'Back to '+v.home.chain_name);b.textContent='↩️ '+v.home.chain_name;box.appendChild(b);}});}
/* רמז "לחיצה — כל המחירים" על הפס, עד שפותחים פעם אחת */
const seenPrices=()=>{try{return localStorage.getItem('yam_rt94_seen')==='1';}catch(e){return true;}};
const hasCmp=()=>{const c=cfg();return cityMode(c)||c.more.length>0;};
/* שורה מעל הפס: כמה יוצא בכל סופר (נשברת לשורות — לא נחתכת במסך קטן), מול כמה סופרים השווינו, ולחלק לפי הכי זול / הכול בסופר הראשי */
function actsHtml(){const c=cfg();if(!hasCmp()||last.busy)return '';const cur=curr(),moved=Object.values(last.eff).some(e=>!e.main),by=Object.entries(last.by||{});
  const n=new Set(Object.values(last.plan||{})).size;
  const city=cityMode(c)&&last.cmpN?'<small class="rt94c">🏙️ '+esc(T('השוואה מול '+last.cmpN+' סופרים ב'+c.store.city,'Compared with '+last.cmpN+' stores in '+c.store.city))+'</small>':'';
  if(!(last.save>=1)&&!moved&&!city)return '';
  return '<div class="rt94a" id="rt94a">'+city+
    (by.length>1?'<div class="rt94by">'+by.map(([s,x])=>'<span class="rt94bys'+(s===c.store.store?' main':'')+'">🏪 '+esc(x.chain_name)+' · '+T(x.n+' מוצרים',x.n+' items')+' · <b>'+fmtPrice(Math.round(x.total*100)/100,cur)+'</b></span>').join('')+'</div>':'')+
    (last.save>=1?'<button type="button" class="rt94sw" data-rt94a="best">⚡ '+(n>1?T('לחלק בין '+n+' סופרים — חוסכים ','Split between '+n+' stores — save '):T('הכי זול — חוסכים ','Cheapest — save '))+fmtPrice(last.save,cur)+'</button>':'')+
    (moved?'<button type="button" class="sec" data-rt94a="home">↩️ '+esc(T('הכול ב'+c.store.chain_name,'All at '+c.store.chain_name))+'</button>':'')+'</div>';}
/* הפס בתחתית הרשימה */
function paint(){const p=$r('#paneList');if(!p)return;let bar=p.querySelector('#rt94');const c=cfg();
  if(!c.on||!usable()||!member()||!curList().items.length){if(bar)bar.remove();p.querySelectorAll('#rt94w,#rt94a,.rt94p,.rt94mv').forEach(x=>x.remove());return;}
  if(!bar){bar=document.createElement('button');bar.type='button';bar.id='rt94';bar.className='rt94';}
  p.querySelectorAll('#rt94w,#rt94a').forEach(x=>x.remove());
  p.appendChild(bar);/* תמיד אחרון — שיישאר בתחתית */
  if(warn&&!last.busy)bar.insertAdjacentHTML('beforebegin',warnHtml());
  bar.insertAdjacentHTML('beforebegin',actsHtml());
  const cur=curr(),b=Number(c.budget)||0,left=Math.round((b-last.total)*100)/100,over=b&&left<0;
  const pct=b?Math.min(100,Math.round(last.total/b*100)):0;
  bar.classList.toggle('over',!!over);bar.setAttribute('aria-label',T('כמה עולה הרשימה — לחיצה לכל המחירים','List total — tap for all prices'));
  bar.innerHTML='<span class="rt94t"><span class="rt94l">🧾 '+T('בערך','About')+' <b>'+fmtPrice(last.total,cur)+'</b>'+(last.busy?' <i class="rt94s" aria-hidden="true"></i>':'')+'</span>'+
    '<small>'+(Object.keys(last.by||{}).length>1?esc(T('מחולק בין '+Object.keys(last.by).length+' סופרים','Split between '+Object.keys(last.by).length+' stores')):esc(c.store.chain_name||'')+(c.store.name?'<span class="rt94br"> · '+esc(c.store.name)+'</span>':''))+(last.n&&last.found<last.n?' · '+T('אין מחיר ל-'+(last.n-last.found),(last.n-last.found)+' without price'):'')+'</small>'+(seenPrices()?'':'<small class="rt94hint">👆 '+T('לחיצה — כל המחירים','Tap for all prices')+'</small>')+'</span>'+
    (b?'<span class="rt94b"><b>'+(over?T('חורגים ב-','Over by ')+fmtPrice(-left,cur):T('נשארו ','Left ')+fmtPrice(left,cur))+'</b><small>'+T('מתוך ','of ')+fmtPrice(b,cur)+'</small><i class="rt94g"><i style="width:'+pct+'%"></i></i></span>'
      :'<span class="rt94b"><small>'+T('+ תקציב','+ budget')+'</small></span>')+
    (last.err?'<small class="rt94e">⚠️ '+esc(last.err)+'</small>':'');
  tagItems();}
/* ---------- ⚙️ הגדרה: להדליק, לבחור סופר, תקציב ---------- */
function signup(){const b=openSheet('🧾 '+T('כמה עולה הרשימה','What my list costs'),'<div class="wg93f" style="text-align:center"><div style="font-size:42px">🧾</div>'+
  '<p class="wg93lead">'+T('בוחרים את הסופר שלכם, ורואים ליד כל מוצר כמה הוא עולה ובתחתית הרשימה את הסכום — עם תקציב וכמה נשאר.','Pick your store and see each price and the total as you add.')+'</p>'+
  '<p class="wg93note">'+T('זה מתעדכן אחרי כל מוצר שמוסיפים, ולכן זמין למי שנרשם לאתר. ההרשמה חינם, בחצי דקה.','It updates after every item, so it is for members. Sign up free.')+'</p>'+
  '<button type="button" id="rtSign" class="wg93btn">'+T('הרשמה חינם','Sign up free')+'</button></div>');
  b.querySelector('#rtSign').onclick=()=>{closeSheet();if(typeof showLogin==='function')showLogin();};}
async function openSettings(){if(!member()){signup();return;}const c=cfg();const picks=(typeof window.myStores==='function'?window.myStores():[]);
  const b=openSheet('🧾 '+T('כמה עולה הרשימה','What my list costs'),
    '<div class="wg93f"><p class="wg93lead">'+T('בוחרים את הסופר שקונים בו — ואז ליד כל מוצר ברשימה רואים כמה הוא עולה שם, ובתחתית הרשימה את הסכום של כל הקנייה. אפשר גם לכתוב תקציב ולראות כמה נשאר.','Pick your store — see each item\'s price and the list total as you add.')+'</p>'+
    '<label class="radio"><input type="checkbox" id="rtOn"'+(c.on?' checked':'')+'> '+T('להציג מחירים וסכום ברשימה','Show prices and total on my list')+'</label>'+
    '<label class="il">'+T('הסופר שלי','My store')+'</label><div class="rt94cur"><div id="rtCur" class="wg93hint">'+curHtml(c.store)+'</div><button type="button" class="mini" id="rtChg">✏️ '+T('להחליף','Change')+'</button></div>'+
    (picks.length?'<div class="rt94picks">'+picks.map((s,i)=>'<button type="button" class="mini" data-rtpick="'+i+'">🏪 '+esc((s.chain_name||'')+(s.name?' · '+s.name:''))+'</button>').join('')+'</div>':'')+
    '<div class="wg93g"><div><label class="il" for="rtCity">'+T('חיפוש סניף לפי עיר','Find a branch by city')+'</label><input id="rtCity" maxlength="40" value="'+esc(userCity())+'"></div><div><button type="button" id="rtFind" class="wg93btn" style="margin-top:0">🔎 '+T('חיפוש','Search')+'</button></div></div>'+
    '<input id="rtFilt" maxlength="40" placeholder="'+T('סינון: שם הרשת או הרחוב','Filter by chain or street')+'" hidden><div id="rtList" class="rt94list"></div>'+
    '<label class="il">🏪 '+T('להשוות גם עם (לא חובה)','Also compare with (optional)')+'</label>'+
    '<label class="radio"><input type="radio" name="rtCmp" id="rtAll" value="all"'+(c.all?' checked':'')+'> <span id="rtAllL"></span></label>'+
    '<label class="radio"><input type="radio" name="rtCmp" id="rtPick" value="pick"'+(c.all?'':' checked')+'> '+T('רק סופרים שאני בוחר (עד '+MORE_MAX+')','Only stores I pick (up to '+MORE_MAX+')')+'</label>'+
    '<p class="wg93note" style="margin-top:0">'+T('ליד מוצר שזול יותר בסופר אחר תראו איפה, ותוכלו להעביר אותו לשם — או לחלק את הקנייה לפי הכי זול, בין '+SPLIT_MAX+' סופרים לכל היותר.','Items cheaper elsewhere get a tip; move them or split the list (up to '+SPLIT_MAX+' stores).')+'</p><div id="rtMore" class="rt94picks"></div>'+
    '<label class="il" for="rtBud">'+T('התקציב שלי לקנייה (לא חובה)','My budget (optional)')+'</label><input id="rtBud" inputmode="decimal" value="'+(c.budget?esc(String(c.budget)):'')+'" placeholder="'+T('למשל 300','e.g. 300')+'">'+
    '<p class="wg93note">'+T('המחירים לפי קבצי שקיפות המחירים של הרשתות, כולל מבצעים לכל הלקוחות. מוצר במשקל לפי יחידות — משוער (≈). המחיר הקובע הוא בקופה.','From the chains\' official price files. ≈ = estimated weight. The checkout price is what counts.')+'</p>'+
    '<button id="rtSave" class="wg93btn">💾 '+T('שמירה','Save')+'</button></div>');
  let rows=[],chosen=c.store,more=c.more.slice(0,MORE_MAX);
  /* כל העיר: לפי העיר של הסופר הראשי. אתר משלוחים (בלי עיר) — רק בחירה ידנית */
  const drawMode=()=>{const ok=!!(chosen&&chosen.city&&!chosen.online),all=b.querySelector('#rtAll');all.disabled=!ok;if(!ok&&all.checked)b.querySelector('#rtPick').checked=true;
    b.querySelector('#rtAllL').textContent='🏙️ '+(ok?T('כל הסופרים ב'+chosen.city,'All stores in '+chosen.city):T('כל הסופרים בעיר (בוחרים קודם סופר עם כתובת)','All stores in the city (pick a store with an address first)'));
    const pickOn=b.querySelector('#rtPick').checked;b.querySelector('#rtMore').hidden=!pickOn;b.querySelector('#rtList').classList.toggle('noX',!pickOn);};
  const drawMore=()=>{b.querySelector('#rtMore').innerHTML=more.length?more.map((s,i)=>'<button type="button" class="mini" data-rtxdel="'+i+'" aria-label="'+esc(T('להסיר את '+stShort(s),'Remove '+stShort(s)))+'">🏪 '+esc(stShort(s))+' ✕</button>').join(''):'<small class="muted-note">'+T('לוחצים "➕ להשוות" ליד סניף ברשימה למעלה','Tap "➕ Compare" next to a branch above')+'</small>';};
  const show=()=>{const f=norm(b.querySelector('#rtFilt').value);const list=rows.filter(s=>!f||norm([s.chain_name,s.name,s.address].join(' ')).includes(f)).slice(0,40);
    b.querySelector('#rtList').innerHTML=list.length?list.map(s=>{const isX=more.some(x=>x.store===s.store);return '<div class="rt94row"><button type="button" class="rt94st'+(chosen&&chosen.store===s.store?' on':'')+'" data-rtst="'+esc(s.store)+'"><b>'+(s.online?'🌐 ':'')+esc(s.chain_name)+'</b><small>'+esc(srvAddr(s))+'</small></button>'+
      '<button type="button" class="rt94x'+(isX?' on':'')+'" data-rtx="'+esc(s.store)+'" aria-pressed="'+isX+'">'+(isX?'✓ '+T('בהשוואה','Comparing'):'➕ '+T('להשוות','Compare'))+'</button></div>';}).join(''):'<p class="muted-note">🤷 '+T('לא נמצאו סניפים','No branches found')+'</p>';};
  const setCur=s=>{chosen={store:s.store,chain_name:s.chain_name,name:s.name||'',city:s.city||'',online:!!s.online};b.querySelector('#rtCur').innerHTML=curHtml(chosen);if(!b.querySelector('#rtOn').checked)b.querySelector('#rtOn').checked=true;show();drawMode();};
  drawMore();drawMode();
  b.oninput=e=>{if(e.target.id==='rtFilt')show();};
  b.onchange=e=>{if(e.target.name==='rtCmp')drawMode();};
  b.onclick=async e=>{if(!b.querySelector('#rtSave'))return;
    const pk=e.target.closest('[data-rtpick]');if(pk){setCur(picks[+pk.dataset.rtpick]);return;}
    const xd=e.target.closest('[data-rtxdel]');if(xd){more.splice(+xd.dataset.rtxdel,1);drawMore();show();return;}
    const xa=e.target.closest('[data-rtx]');if(xa){const s=rows.find(x=>x.store===xa.dataset.rtx);if(!s)return;const i=more.findIndex(x=>x.store===s.store);
      if(i>=0)more.splice(i,1);else if(more.length>=MORE_MAX){flash(T('עד '+MORE_MAX+' סופרים להשוואה','Up to '+MORE_MAX+' stores'));return;}else more.push({store:s.store,chain_name:s.chain_name,name:s.name||'',city:s.city||''});drawMore();show();return;}
    if(e.target.closest('#rtChg')){const ci=b.querySelector('#rtCity');ci.focus();ci.select();if(ci.value.trim())b.querySelector('#rtFind').click();return;}
    const st=e.target.closest('[data-rtst]');if(st){const s=rows.find(x=>x.store===st.dataset.rtst);if(s)setCur(s);return;}
    if(e.target.closest('#rtFind')){const city=b.querySelector('#rtCity').value.trim();if(!city)return;b.querySelector('#rtList').innerHTML='<p class="muted-note">⏳ '+T('מחפשת...','Searching...')+'</p>';
      try{rows=await priceApi('/stores',{city,limit:200,exclude:srvHidden().join(',')});}catch(x){b.querySelector('#rtList').innerHTML='<p class="muted-note">⚠️ '+esc(x.message||'')+'</p>';return;}
      b.querySelector('#rtFilt').hidden=rows.length<8;show();return;}
    if(e.target.closest('#rtSave')){const on=b.querySelector('#rtOn').checked,bud=parseFloat(String(b.querySelector('#rtBud').value).replace(/[^\d.]/g,''))||0;
      if(on&&!chosen){flash(T('🏪 בוחרים סופר קודם','Pick a store first'));return;}
      const all=b.querySelector('#rtAll').checked&&!b.querySelector('#rtAll').disabled,keep=more.filter(x=>!chosen||x.store!==chosen.store),ks=new Set(keep.map(x=>x.store)),wh=cfg().where;
      /* מוצרים שהועברו לסופר שכבר לא בהשוואה — חוזרים לראשי (בכל העיר — נשארים; אם הסופר לא יחזור בתוצאות, הם פשוט בראשי) */
      if(!all)Object.keys(wh).forEach(k=>{if(!ks.has(wh[k]))delete wh[k];});
      Object.assign(cfg(),{on,store:chosen,more:keep,all,budget:bud>0&&bud<100000?Math.round(bud*100)/100:0});save();closeSheet();last.sig='';render();refresh();
      flash(on?'🧾 '+T('מעכשיו רואים כמה עולה הרשימה','You will now see what your list costs'):T('כבוי','Off'));}};
}
window.openRunTotal=openSettings;
/* ⚠️ המוצר המדויק שנבחר לא נמכר בסופר: "לא נמכר כאן" + הצעה למוצר הכי דומה (אותו גודל), שמוחלף רק בלחיצה */
function subHtml(k,sb){return '<span class="rt94p miss">⚠️ '+T('מה שבחרת לא נמכר כאן','Your pick is not sold here')+'</span>'+
  '<button type="button" class="rt94mv" data-rt94sub="'+esc(k)+'" title="'+esc(T('להחליף ל','Swap to ')+sb.name)+'">🔄 '+esc(sb.name)+' '+fmtPrice(sb.cost,curr())+'?</button>';}
function takeSub(k){const sb=last.sub&&last.sub[k];if(!sb)return;
  curList().items.forEach(i=>{if(norm(i.n)!==k)return;i.bc=sb.code;i.bn=String(sb.name||'').slice(0,80);i.bq=i.n;delete i.bimg;i.ts=Date.now();});
  save();render();flash('🔄 '+T('הוחלף ל','Swapped to ')+sb.name);}
/* 📋 לחיצה על הפס: כל המחירים של הרשימה בחלון אחד — בטלפון קטן קשה לראות את התגיות ליד כל מוצר.
   מה זול יותר בסופר אחר, להעביר / להחזיר, ומשם גם להגדרות */
function pricesHtml(){const c=cfg(),cur=curr(),its=curList().items,seen=new Set();
  const rows=its.filter(i=>{const k=norm(i.n);if(!k||seen.has(k))return false;seen.add(k);return true;}).map(i=>{const k=norm(i.n),v=last.eff[k];
    const mv=v&&v.low?'<button type="button" class="rt94mv" data-rt94mv="'+esc(k+'|'+v.low.store)+'">💡 '+esc(v.low.chain_name)+' '+fmtPrice(v.low.cost,cur)+'</button>':v&&v.home?'<button type="button" class="rt94mv back" data-rt94mv="'+esc(k+'|')+'">↩️ '+esc(v.home.chain_name)+'</button>':'';
    return '<div class="rt94r'+(i.done?' done':'')+'"><span class="rt94rn"><b>'+esc(i.n)+(i.q?' <small>'+esc(i.q)+'</small>':'')+'</b>'+(v?'<small>'+esc(v.name||'')+(v.deal?' · 🔥 '+esc(v.deal.text||''):'')+'</small>':'')+mv+(!v&&last.sub&&last.sub[k]?subHtml(k,last.sub[k]):'')+'</span>'+
      (v?'<span class="rt94rp'+(v.main?'':' away')+'"><b>'+(v.est?'≈ ':'')+fmtPrice(v.cost,cur)+'</b>'+(hasCmp()?'<small>'+esc(v.chain_name||'')+'</small>':'')+'</span>':'<span class="rt94rp none"><small>'+T('אין מחיר','No price')+'</small></span>')+'</div>';}).join('');
  return '<div class="wg93f" id="rt94sheet"><div class="rt94sum">🧾 '+T('בערך','About')+' <b>'+fmtPrice(last.total,cur)+'</b>'+(Number(c.budget)?' · '+T('תקציב ','budget ')+fmtPrice(Number(c.budget),cur):'')+'</div>'+
    actsHtml().replace(' id="rt94a"','')+'<div class="rt94rows">'+rows+'</div>'+
    '<p class="wg93note">'+T('המחיר הקובע הוא בקופה.','The checkout price is what counts.')+'</p><button type="button" class="wg93btn sec" data-rt94set="1">⚙️ '+T('סופר, השוואה ותקציב','Store, compare & budget')+'</button></div>';}
function openPrices(){if(!member()||!cfg().store||!Object.keys(last.eff).length){openSettings();return;}
  if(!seenPrices()){try{localStorage.setItem('yam_rt94_seen','1');}catch(e){}paint();}
  const b=openSheet('🧾 '+T('המחירים ברשימה','Prices on my list'),pricesHtml());
  b.onclick=e=>{if(e.target.closest('[data-rt94set]')){e.preventDefault();openSettings();}};}
/* אחרי העברה / חלוקה — החלון הפתוח מתעדכן */
function redrawPrices(){const sh=document.getElementById('rt94sheet');if(sh)sh.outerHTML=pricesHtml();}
/* כפתור קטן בפס העליון של הרשימה למי שעוד לא הדליק */
function offerBtn(){const p=$r('#paneList');const bb=p&&p.querySelector('.buybar');if(!bb||(cfg().on&&member())||!usable()||bb.querySelector('[data-rt94]'))return;
  const n=curList().items.length;if(n<1)return;
  bb.insertAdjacentHTML('beforeend','<button type="button" class="sec rt94o" data-rt94="1" title="'+T('לראות כמה עולה הרשימה בסופר שלי','See what the list costs at my store')+'">🧾 '+T('כמה זה עולה?','What does it cost?')+'</button>');}
const _rl=renderList;renderList=function(){const r=_rl.apply(this,arguments);try{offerBtn();if(cfg().on){paint();later();}}catch(e){}return r;};
document.addEventListener('click',e=>{const sw=e.target.closest('[data-rt94sub]');if(sw){e.preventDefault();takeSub(sw.dataset.rt94sub);return;}
  const mv=e.target.closest('[data-rt94mv]');if(mv){e.preventDefault();const [k,st]=mv.dataset.rt94mv.split('|');moveTo(k,st);return;}
  const ac=e.target.closest('[data-rt94a]');if(ac){e.preventDefault();if(ac.dataset.rt94a==='best')cheapestAll();else allHome();return;}
  const w=e.target.closest('[data-rt94w]');if(w){e.preventDefault();warnAct(w.dataset.rt94w);return;}if(e.target.closest('#rt94')){e.preventDefault();openPrices();return;}if(e.target.closest('[data-rt94]')){e.preventDefault();openSettings();}});
})();
