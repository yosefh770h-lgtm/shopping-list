/* ================= 🧾 כמה עולה הרשימה — תוך כדי שמוסיפים =================
   מי שבוחר בזה (state.runTot.on) בוחר את הסופר שלו, ואז ליד כל מוצר ברשימה רואים כמה הוא עולה שם,
   ובתחתית הרשימה פס קבוע: הסכום של כל הקנייה עד עכשיו, וכמה נשאר מהתקציב (למי שהגדיר) — כדי לדעת אם אפשר להוסיף עוד.
   המחירים מהשרת (/prices לסניף אחד), כולל מבצעים לכולם ומוצרים במשקל (js/093-weigh.js). מתעדכן אחרי כל שינוי ברשימה. */
(function(){
const $r=s=>document.querySelector(s);
const cfg=()=>(state.runTot&&typeof state.runTot==='object')?state.runTot:(state.runTot={on:false,store:null,budget:0});
const usable=()=>typeof srvShown==='function'&&srvShown();
/* מתעדכן אחרי כל שינוי ברשימה — לכן רק למחוברים (לאורח זה היה שורף את החיפושים לניסיון). אורח שלוחץ מקבל הצעה להירשם */
const member=()=>!(typeof window.srvTriesLeft==='function'&&srvTriesLeft()!==Infinity);
let last={sig:'',total:0,found:0,n:0,per:{},err:'',busy:false},tmr=0,warn=null;
const curr=()=>myCurrency();
/* הפריטים ברשימה ← אותו סדר כמו בבקשה לשרת (srvItemsParam מאחד שמות זהים) */
function keysOf(items){const ks=[];items.forEach(i=>{const k=norm(i.n);if(k&&!ks.includes(k))ks.push(k);});return ks.slice(0,60);}
function sigOf(){const c=cfg(),its=curList().items;return c.store?c.store.store+'|'+its.map(i=>norm(i.n)+'*'+(i.q||'')+(i.bc||'')).join('|'):'';}
async function refresh(){const c=cfg();if(!c.on||!c.store||!usable()||!member())return;const sig=sigOf();if(sig===last.sig&&!last.err)return;
  const its=curList().items;if(!its.length){last={sig,total:0,found:0,n:0,per:{},err:'',busy:false};paint();return;}
  last.busy=true;paint();
  try{const d=await priceApi('/prices',{store:c.store.store,items:srvItemsParam(its)});if(sig!==sigOf())return;
    const ks=keysOf(its),per={};let total=0,found=0;
    (d.items||[]).forEach((it,k)=>{const ms=it.matches||[],m=ms[0];if(!m||!ks[k])return;
      /* מוצר דומה וזול יותר באותו סניף (מתוך ההתאמות לאותו שם) — לפחות 10% ו-50 אגורות פחות */
      const alt=ms.slice(1).filter(x=>x.cost>0&&x.cost<=m.cost*0.9&&m.cost-x.cost>=0.5).sort((a,b)=>a.cost-b.cost)[0];
      per[ks[k]]={cost:m.cost,name:m.name,deal:m.deal,kg:it.kg,est:!!(window.weighParam&&it.kg&&!/ק״ג|גרם|קג|ק"ג/.test((its.find(i=>norm(i.n)===ks[k])||{}).q||'')),alt:alt?{code:alt.code,name:alt.name,cost:alt.cost}:null};total+=m.cost;found++;});
    const prev=last;total=Math.round(total*100)/100;
    last={sig,total,found,n:ks.length,per,err:'',busy:false,store:c.store.store};
    checkBudget(prev,its);}
  catch(e){last={...last,err:e.message||'',busy:false};}
  paint();}
const later=()=>{clearTimeout(tmr);tmr=setTimeout(refresh,700);};
/* ⚠️ הוסיפו מוצר והקנייה עברה את התקציב → הודעה עדינה מעל הפס, עם הצעה למוצר זול יותר באותו סופר */
function checkBudget(prev,its){const b=Number(cfg().budget)||0;
  if(!b||last.total<=b){warn=null;return;}
  if(prev.store!==last.store||!prev.per)return;/* חישוב ראשון / סופר אחר — לא "הוספה" */
  const added=its.filter(i=>!i.done&&!prev.per[norm(i.n)]&&last.per[norm(i.n)]).sort((a,c)=>(c.ts||0)-(a.ts||0))[0];
  if(!added||last.total<=prev.total)return;
  const k=norm(added.n),v=last.per[k];
  /* הצעה: קודם למוצר שהוסיפו; אם אין — החיסכון הכי גדול ברשימה */
  let sug=v.alt?{id:added.id,n:added.n,from:v.cost,...v.alt}:null;
  if(!sug)its.forEach(i=>{const x=last.per[norm(i.n)];if(i.done||!x||!x.alt)return;const save=x.cost-x.alt.cost;if(!sug||save>sug.from-sug.cost)sug={id:i.id,n:i.n,from:x.cost,...x.alt};});
  warn={id:added.id,n:added.n,cost:v.cost,over:Math.round((last.total-b)*100)/100,sug};}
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
function tagItems(){const p=$r('#paneList');if(!p)return;const its=curList().items;
  p.querySelectorAll('.rt94p').forEach(x=>x.remove());
  its.forEach(i=>{const v=last.per[norm(i.n)];if(!v)return;const host=p.querySelector('[data-tgl="'+CSS.escape(i.id)+'"]');const bub=host&&host.closest('.bub,.it');if(!bub)return;
    const tag=document.createElement('span');tag.className='rt94p'+(v.deal?' deal':'');tag.title=v.name+(v.deal?' · '+(v.deal.text||''):'');
    tag.textContent=(v.est?'≈ ':'')+fmtPrice(v.cost,curr())+(v.deal?' 🔥':'');(bub.querySelector('.bl2')||bub).appendChild(tag);});}
/* הפס בתחתית הרשימה */
function paint(){const p=$r('#paneList');if(!p)return;let bar=p.querySelector('#rt94');const c=cfg();
  if(!c.on||!usable()||!member()||!curList().items.length){if(bar)bar.remove();const wb0=p.querySelector('#rt94w');if(wb0)wb0.remove();p.querySelectorAll('.rt94p').forEach(x=>x.remove());return;}
  if(!bar){bar=document.createElement('button');bar.type='button';bar.id='rt94';bar.className='rt94';}
  let wb=p.querySelector('#rt94w');if(wb)wb.remove();
  p.appendChild(bar);/* תמיד אחרון — שיישאר בתחתית */
  if(warn&&!last.busy)bar.insertAdjacentHTML('beforebegin',warnHtml());
  const cur=curr(),b=Number(c.budget)||0,left=Math.round((b-last.total)*100)/100,over=b&&left<0;
  const pct=b?Math.min(100,Math.round(last.total/b*100)):0;
  bar.classList.toggle('over',!!over);bar.setAttribute('aria-label',T('כמה עולה הרשימה — לחיצה לשינוי הסופר או התקציב','List total — tap to change store or budget'));
  bar.innerHTML='<span class="rt94t"><span class="rt94l">🧾 '+T('בערך','About')+' <b>'+fmtPrice(last.total,cur)+'</b>'+(last.busy?' <i class="rt94s" aria-hidden="true"></i>':'')+'</span>'+
    '<small>'+esc((c.store.chain_name||'')+(c.store.name?' · '+c.store.name:''))+(last.n&&last.found<last.n?' · '+T('אין מחיר ל-'+(last.n-last.found),(last.n-last.found)+' without price'):'')+'</small></span>'+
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
    '<label class="il">'+T('הסופר שלי','My store')+'</label><div id="rtCur" class="wg93hint">'+(c.store?'🏪 <b>'+esc(c.store.chain_name||'')+'</b> '+esc([c.store.name,c.store.city].filter(Boolean).join(', ')):T('עוד לא נבחר — בוחרים למטה','Not chosen yet — pick below'))+'</div>'+
    (picks.length?'<div class="rt94picks">'+picks.map((s,i)=>'<button type="button" class="mini" data-rtpick="'+i+'">🏪 '+esc((s.chain_name||'')+(s.name?' · '+s.name:''))+'</button>').join('')+'</div>':'')+
    '<div class="wg93g"><div><label class="il" for="rtCity">'+T('חיפוש סניף לפי עיר','Find a branch by city')+'</label><input id="rtCity" maxlength="40" value="'+esc(userCity())+'"></div><div><button type="button" id="rtFind" class="wg93btn" style="margin-top:0">🔎 '+T('חיפוש','Search')+'</button></div></div>'+
    '<input id="rtFilt" maxlength="40" placeholder="'+T('סינון: שם הרשת או הרחוב','Filter by chain or street')+'" hidden><div id="rtList" class="rt94list"></div>'+
    '<label class="il" for="rtBud">'+T('התקציב שלי לקנייה (לא חובה)','My budget (optional)')+'</label><input id="rtBud" inputmode="decimal" value="'+(c.budget?esc(String(c.budget)):'')+'" placeholder="'+T('למשל 300','e.g. 300')+'">'+
    '<p class="wg93note">'+T('המחירים לפי קבצי שקיפות המחירים של הרשתות, כולל מבצעים לכל הלקוחות. מוצר במשקל לפי יחידות — משוער (≈). המחיר הקובע הוא בקופה.','From the chains\' official price files. ≈ = estimated weight. The checkout price is what counts.')+'</p>'+
    '<button id="rtSave" class="wg93btn">💾 '+T('שמירה','Save')+'</button></div>');
  let rows=[],chosen=c.store;
  const show=()=>{const f=norm(b.querySelector('#rtFilt').value);const list=rows.filter(s=>!f||norm([s.chain_name,s.name,s.address].join(' ')).includes(f)).slice(0,40);
    b.querySelector('#rtList').innerHTML=list.length?list.map(s=>'<button type="button" class="rt94st'+(chosen&&chosen.store===s.store?' on':'')+'" data-rtst="'+esc(s.store)+'"><b>'+(s.online?'🌐 ':'')+esc(s.chain_name)+'</b><small>'+esc(srvAddr(s))+'</small></button>').join(''):'<p class="muted-note">🤷 '+T('לא נמצאו סניפים','No branches found')+'</p>';};
  const setCur=s=>{chosen={store:s.store,chain_name:s.chain_name,name:s.name||'',city:s.city||'',online:!!s.online};b.querySelector('#rtCur').innerHTML='🏪 <b>'+esc(chosen.chain_name)+'</b> '+esc([chosen.name,chosen.city].filter(Boolean).join(', '));if(!b.querySelector('#rtOn').checked)b.querySelector('#rtOn').checked=true;show();};
  b.oninput=e=>{if(e.target.id==='rtFilt')show();};
  b.onclick=async e=>{if(!b.querySelector('#rtSave'))return;
    const pk=e.target.closest('[data-rtpick]');if(pk){setCur(picks[+pk.dataset.rtpick]);return;}
    const st=e.target.closest('[data-rtst]');if(st){const s=rows.find(x=>x.store===st.dataset.rtst);if(s)setCur(s);return;}
    if(e.target.closest('#rtFind')){const city=b.querySelector('#rtCity').value.trim();if(!city)return;b.querySelector('#rtList').innerHTML='<p class="muted-note">⏳ '+T('מחפשת...','Searching...')+'</p>';
      try{rows=await priceApi('/stores',{city,limit:200,exclude:srvHidden().join(',')});}catch(x){b.querySelector('#rtList').innerHTML='<p class="muted-note">⚠️ '+esc(x.message||'')+'</p>';return;}
      b.querySelector('#rtFilt').hidden=rows.length<8;show();return;}
    if(e.target.closest('#rtSave')){const on=b.querySelector('#rtOn').checked,bud=parseFloat(String(b.querySelector('#rtBud').value).replace(/[^\d.]/g,''))||0;
      if(on&&!chosen){flash(T('🏪 בוחרים סופר קודם','Pick a store first'));return;}
      Object.assign(cfg(),{on,store:chosen,budget:bud>0&&bud<100000?Math.round(bud*100)/100:0});save();closeSheet();last.sig='';render();refresh();
      flash(on?'🧾 '+T('מעכשיו רואים כמה עולה הרשימה','You will now see what your list costs'):T('כבוי','Off'));}};
}
window.openRunTotal=openSettings;
/* כפתור קטן בפס העליון של הרשימה למי שעוד לא הדליק */
function offerBtn(){const p=$r('#paneList');const bb=p&&p.querySelector('.buybar');if(!bb||(cfg().on&&member())||!usable()||bb.querySelector('[data-rt94]'))return;
  const n=curList().items.length;if(n<1)return;
  bb.insertAdjacentHTML('beforeend','<button type="button" class="sec rt94o" data-rt94="1" title="'+T('לראות כמה עולה הרשימה בסופר שלי','See what the list costs at my store')+'">🧾 '+T('כמה זה עולה?','What does it cost?')+'</button>');}
const _rl=renderList;renderList=function(){const r=_rl.apply(this,arguments);try{offerBtn();if(cfg().on){paint();later();}}catch(e){}return r;};
document.addEventListener('click',e=>{const w=e.target.closest('[data-rt94w]');if(w){e.preventDefault();warnAct(w.dataset.rt94w);return;}if(e.target.closest('#rt94,[data-rt94]')){e.preventDefault();openSettings();}});
})();
