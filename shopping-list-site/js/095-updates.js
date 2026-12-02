/* ================= 🕘 עדכוני מחירים: מה כל רשת העלתה לאחרונה, החדשים קודם =================
   מקבצי שקיפות המחירים שהשרת אוסף כל שעה (השרת: /updates). כל אחד בוחר מה לראות (עיר / החנויות שלי / כל הארץ, רשת, מוצר,
   כמה זמן אחורה, רק הוזלות או רק התייקרויות, ואיך לסדר), וזה נשמר אצלו. "🔔 לעקוב" שומר את התצוגה, ובכל בדיקה (כל חצי שעה
   כשהאתר או האפליקציה פתוחים) מה שהשתנה מאז נכנס לפעמון. שינוי זהה בכמה סניפים של אותה רשת מוצג פעם אחת, עם מספר הסניפים. */
(function(){
const $u=s=>storesPane.querySelector(s);
const DEF={place:'city',city:'',chain:'',q:'',hours:24,dir:'all',sort:'new'};
const MAXW=10,PAGE=40;
function U(){const m=meData();if(!m.upd95||typeof m.upd95!=='object')m.upd95={};const u=m.upd95;
  u.p=Object.assign({},DEF,u.p&&typeof u.p==='object'?u.p:{});if(!Array.isArray(u.watch))u.watch=[];u.watch=u.watch.filter(w=>w&&w.id&&w.p);return u;}
const homeCity=()=>((meData().address||{}).city)||state.geoCity||(typeof userCity==='function'?userCity():'')||'';
const cityOf=p=>(p.city||'').trim()||homeCity();
const nowS=()=>Math.floor(Date.now()/1000);
function ago95(sec){const m=Math.max(0,Math.round((Date.now()/1000-sec)/60));
  if(m<1)return T('עכשיו','now');if(m<60)return T('לפני '+m+' דק׳',m+' min ago');const h=Math.round(m/60);if(h<24)return T(h===1?'לפני שעה':'לפני '+h+' שעות',h+'h ago');
  const d=Math.round(h/24);return T(d===1?'אתמול':'לפני '+d+' ימים',d+'d ago');}
function apiParams(p){const o={hours:p.hours,dir:p.dir,sort:p.sort,exclude:srvHidden().join(','),limit:PAGE};
  const ps=window.myStores?myStores():[];
  if(p.place==='mine'&&ps.length)o.store=ps.map(s=>s.store).join(',');
  else if(p.place==='store'&&p.store)o.store=p.store;
  else if(p.place!=='all'&&cityOf(p))o.city=cityOf(p);
  if(p.chain)o.chain=p.chain;if(p.code)o.code=p.code;else if(p.q)o.q=p.q;return o;}
let chainsP=null,chainNames={};
function chains(){if(!chainsP)chainsP=priceApi('/chains').then(cs=>{cs=(Array.isArray(cs)?cs:[]).filter(c=>c&&c.chain&&c.name&&!srvHidden().includes(c.chain)).sort((a,b)=>String(a.name).localeCompare(String(b.name),'he'));cs.forEach(c=>{chainNames[c.chain]=c.name;});return cs;},()=>{chainsP=null;return [];});return chainsP;}
function placeLabel(p){const ps=window.myStores?myStores():[];
  const where=p.place==='all'?T('כל הארץ','all of Israel'):p.place==='mine'&&ps.length?T('החנויות שלי','my stores'):p.place==='store'?(p.storeName||T('סניף','branch')):cityOf(p)||T('כל הארץ','all of Israel');
  return [p.code?p.codeName:p.q,p.chain?(chainNames[p.chain]||p.chain):'',where,p.dir==='down'?'📉':p.dir==='up'?'📈':''].filter(Boolean).join(' · ');}
const sameP=(a,b)=>['place','chain','q','dir','code','store'].every(k=>String(a[k]||'')===String(b[k]||''))&&(a.place!=='city'||cityOf(a)===cityOf(b));
let V={items:[],chains:[],total:0,capped:false,loading:false,err:'',key:''};

function boxHtml(){const u=U(),p=u.p,ps=window.myStores?myStores():[];
  const opt=(v,l,cur)=>'<option value="'+v+'"'+(String(cur)===String(v)?' selected':'')+'>'+l+'</option>';
  const watched=u.watch.find(w=>sameP(w.p,p));
  let h='<div class="rank upd95" id="upd95"><h3>🕘 '+T('עדכוני מחירים מהרשתות','Latest price updates')+'</h3>'+
    '<div class="sub">'+T('מה כל רשת העלתה לאחרונה בקבצי שקיפות המחירים (לפי החוק), החדשים קודם. מתעדכן כל שעה. המחיר הקובע הוא המחיר בקופה.','What each chain published lately in its official price files, newest first. Updated hourly. The checkout price is what counts.')+'</div>'+
    '<div class="row18 upd95f">'+
      '<select id="u95Place" aria-label="'+T('איפה','Where')+'">'+opt('city','🏙️ '+T('בעיר','In a city'),p.place)+(ps.length?opt('mine','🏬 '+T('החנויות שלי','My stores')+' ('+ps.length+')',p.place):'')+opt('all','🇮🇱 '+T('כל הארץ','All of Israel'),p.place)+(p.place==='store'?opt('store','🏪 '+esc(p.storeName||T('סניף','Branch')),p.place):'')+'</select>'+
      (p.place==='city'?'<input id="u95City" list="u95Cities" autocomplete="off" maxlength="40" value="'+esc(cityOf(p))+'" placeholder="'+T('עיר','City')+'" aria-label="'+T('עיר','City')+'"><datalist id="u95Cities"></datalist>':'')+
      '<select id="u95Chain" aria-label="'+T('רשת','Chain')+'"><option value="">'+T('כל הרשתות','All chains')+'</option>'+(p.chain?'<option value="'+esc(p.chain)+'" selected>'+esc(chainNames[p.chain]||p.chain)+'</option>':'')+'</select>'+
    '</div><div class="row18 upd95f">'+
      (p.code?'<span class="mystchip"><b>'+esc(p.codeName||p.code)+'</b><button type="button" id="u95NoCode" aria-label="'+T('כל המוצרים','All products')+'">✕</button></span>':
        '<input id="u95Q" maxlength="60" value="'+esc(p.q)+'" placeholder="'+T('מוצר (לא חובה) — למשל: חלב','Product (optional)')+'" aria-label="'+T('מוצר','Product')+'">')+
      '<select id="u95Hours" aria-label="'+T('כמה זמן אחורה','How far back')+'">'+[[3,T('3 שעות','3 hours')],[24,T('היום (24 שעות)','Last 24 hours')],[72,T('3 ימים','3 days')],[168,T('שבוע','A week')]].map(([v,l])=>opt(v,'🕘 '+l,p.hours)).join('')+'</select>'+
      '<select id="u95Dir" aria-label="'+T('איזה שינויים','Which changes')+'">'+opt('all','↕️ '+T('כל השינויים','All changes'),p.dir)+opt('down','📉 '+T('רק הוזלות','Price drops only'),p.dir)+opt('up','📈 '+T('רק התייקרויות','Price rises only'),p.dir)+'</select>'+
      '<select id="u95Sort" aria-label="'+T('סידור','Sort')+'">'+opt('new','🆕 '+T('החדשים קודם','Newest first'),p.sort)+opt('down','📉 '+T('הכי הוזל קודם','Biggest drop first'),p.sort)+opt('up','📈 '+T('הכי התייקר קודם','Biggest rise first'),p.sort)+'</select>'+
    '</div><div class="row18"><button id="u95Go">🔎 '+T('הצגה','Show')+'</button>'+
      '<button class="sec" id="u95Watch" aria-pressed="'+!!watched+'">'+(watched?'🔕 '+T('להפסיק לעקוב','Stop following'):'🔔 '+T('לעקוב אחרי התצוגה הזו','Follow this view'))+'</button></div>'+
    watchHtml(u)+'<div id="u95Out" aria-live="polite">'+outHtml()+'</div></div>';
  return h;}
function watchHtml(u){if(!u.watch.length)return '<p class="muted-note">🔔 '+T('"לעקוב" שומר את התצוגה, ועדכוני מחיר חדשים בה יגיעו לפעמון 🔔 — גם על מוצר אחד: לוחצים 🔔 ליד המוצר.','"Follow" saves this view and new price updates in it reach your bell 🔔.')+'</p>';
  return '<details class="grp upd95w"'+(u.watch.some(w=>w.n)?' open':'')+'><summary>🔔 '+T('המעקבים שלי','Following')+' ('+u.watch.length+')</summary>'+u.watch.map(w=>'<div class="merow"><span class="grow">'+esc(w.label||placeLabel(w.p))+(w.n?' <span class="tbadge in">'+(w.n>99?'99+':w.n)+' '+T('חדשים','new')+'</span>':'')+'</span>'+
    '<button class="mini pri" data-u95open="'+esc(w.id)+'">👀 '+T('לראות','Show')+'</button><button class="mini" data-u95del="'+esc(w.id)+'" aria-label="'+T('להפסיק לעקוב אחרי ','Unfollow ')+esc(w.label||'')+'">✕</button></div>').join('')+'</details>';}
function rowHtml(g){const cur=myCurrency(),down=g.new<g.old;
  const where=g.store?(g.store.online?'🌐 '+T('אתר ההזמנות','online store'):[g.store.name,g.store.city].filter(Boolean).join(', ')):T('ב-'+g.stores+' סניפים','in '+g.stores+' branches')+(g.cities&&g.cities.length&&U().p.place!=='city'?' ('+g.cities.join(', ')+(g.stores>g.cities.length?T(' ועוד',' and more'):'')+')':'');
  return '<div class="merow upd95r">'+thumb53(g.code,g.name,'','xs')+'<span class="grow"><b>'+esc(g.name)+'</b><small>'+esc(g.chain_name)+' · '+esc(where)+' · '+ago95(g.at)+'</small></span>'+
    '<span class="upd95p"><s class="was18">'+fmtPrice(g.old,cur)+'</s> <b>'+fmtPrice(g.new,cur)+'</b> <i class="'+(down?'dn':'up')+'">'+(down?'▼':'▲')+' '+Math.abs(g.pct)+'%</i></span>'+
    '<span class="upd95a"><button class="mini" data-u95add="'+esc(g.name)+'" title="'+T('להוסיף לרשימה','Add to list')+'" aria-label="'+T('להוסיף לרשימה: ','Add to list: ')+esc(g.name)+'">➕</button>'+
    '<button class="mini" data-u95code="'+esc(g.code)+'" data-u95name="'+esc(g.name)+'" title="'+T('לעקוב אחרי המוצר','Follow this product')+'" aria-label="'+T('לעקוב אחרי המחיר של ','Follow the price of ')+esc(g.name)+'">🔔</button></span></div>';}
function outHtml(){if(V.loading&&!V.items.length)return '<p class="muted-note">'+T('טוענת עדכונים... ⏳','Loading updates... ⏳')+'</p>';
  if(V.err)return '<p class="muted-note">⚠️ '+esc(V.err)+'</p>';
  if(!V.key)return '';
  let h='';
  if(V.chains.length)h+='<div class="upd95c" role="list">'+V.chains.map(c=>'<button type="button" role="listitem" class="upd95chip'+(U().p.chain===c.chain?' on':'')+'" data-u95chain="'+esc(c.chain)+'"><b>'+esc(c.name)+'</b><small>'+(c.updated?T('קובץ אחרון ','last file ')+ago95(c.updated):'')+'</small><small>'+c.changes+' '+T('שינויים','changes')+' · 📉'+c.down+' 📈'+c.up+'</small></button>').join('')+'</div>';
  if(!V.items.length)return h+'<p class="muted-note">🤷 '+T('אין שינויי מחיר כאן בזמן שבחרת. אפשר לבחור זמן ארוך יותר, או את כל הארץ.','No price changes here in that time. Try a longer time or all of Israel.')+'</p>';
  h+='<p class="muted-note">'+T(V.total+' שינויים'+(V.capped?' (מהאחרונים)':''),V.total+' changes'+(V.capped?' (latest)':''))+'</p>'+V.items.map(rowHtml).join('');
  if(V.items.length<V.total)h+='<button class="sec" id="u95More" style="width:100%">⬇️ '+T('עוד','More')+'</button>';
  return h;}
async function load(more){const u=U(),p=u.p;const o=apiParams(p);if(more)o.offset=V.items.length;
  const key=JSON.stringify(o);if(!more){V={items:[],chains:[],total:0,capped:false,loading:true,err:'',key};draw();}else V.loading=true;
  try{const d=await priceApi('/updates',o);if(V.key!==key&&!more)return;
    V.items=more?V.items.concat(d.items||[]):(d.items||[]);V.chains=d.chains||[];V.total=d.total||0;V.capped=!!d.capped;V.err='';}
  catch(e){V.err=e.message||'';}
  V.loading=false;draw();
  const w=u.watch.find(x=>sameP(x.p,p));if(w&&w.n){w.n=0;save();badge();}}
function draw(){const o=$u('#u95Out');if(o)o.innerHTML=outHtml();}
async function fillChains(){const sel=$u('#u95Chain');if(!sel||sel.dataset.filled)return;sel.dataset.filled='1';const cs=await chains();const c=U().p.chain;
  sel.innerHTML='<option value="">'+T('כל הרשתות','All chains')+'</option>'+cs.map(x=>'<option value="'+esc(x.chain)+'"'+(x.chain===c?' selected':'')+'>'+esc(x.name)+'</option>').join('');}
function mount(){const box=$u('#upd95');if(box)box.outerHTML=boxHtml();else storesPane.insertAdjacentHTML('beforeend',boxHtml());fillChains();
  const k=JSON.stringify(apiParams(U().p));if(V.key!==k&&!V.loading)load();}
function setP(ch,reload){const u=U();Object.assign(u.p,ch);save();mount();if(reload!==false)load();}

/* ---- המקום בלשונית החנויות: כפתור "🕘 עדכוני מחירים" אחרי "איפה הכי זול" (רק כשמחירי השרת מוצגים; המנהל יכול להסתיר בבק אופיס) ---- */
STORE_SEGS.splice(Math.max(1,STORE_SEGS.findIndex(s=>s[0]==='feed')),0,['upd','🕘 '+T('עדכוני מחירים','Price updates')]);
const _segsOn=storeSegsOn;
storeSegsOn=function(){const on=_segsOn();const off=srvCfg&&Array.isArray(srvCfg.stores_off)?srvCfg.stores_off:[];return on.filter(k=>k!=='upd'||(srvShown()&&!off.includes('upd')));};
const _render=renderStores;
renderStores=function(){
  if(storesView!=='upd'||!storeSegsOn().includes('upd'))return _render.apply(this,arguments);
  storesPane.innerHTML=mgSegHtml('upd');mount();try{doodleBg(storesPane);}catch(e){}badge();};
function unseen(){return U().watch.reduce((a,w)=>a+(w.n||0),0);}
function badge(){const b=storesPane.querySelector('.seg [data-sview="upd"]');if(!b)return;const n=unseen();let s=b.querySelector('.tbadge');
  if(!n){if(s)s.remove();return;}if(!s){s=document.createElement('span');s.className='tbadge in';b.appendChild(document.createTextNode(' '));b.appendChild(s);}s.textContent=n>9?'9+':n;}
const _badgeRender=renderStores;
renderStores=function(){const r=_badgeRender.apply(this,arguments);try{badge();}catch(e){}return r;};

storesPane.addEventListener('change',e=>{if(storesView!=='upd')return;const id=e.target.id;
  if(id==='u95Place')setP({place:e.target.value});
  else if(id==='u95Chain')setP({chain:e.target.value});
  else if(id==='u95Hours')setP({hours:+e.target.value||24});
  else if(id==='u95Dir')setP({dir:e.target.value});
  else if(id==='u95Sort')setP({sort:e.target.value});
  else if(id==='u95City'&&e.target.value.trim())setP({city:e.target.value.trim()});});
let cityT=0;
storesPane.addEventListener('input',e=>{if(e.target.id!=='u95City')return;clearTimeout(cityT);const q=e.target.value.trim();if(q.length<2)return;
  cityT=setTimeout(async()=>{try{const cs=await priceApi('/cities',{q});const dl=$u('#u95Cities');if(dl)dl.innerHTML=cs.map(c=>'<option value="'+esc(c.city)+'">'+c.stores+' '+T('סניפים','branches')+'</option>').join('');}catch(err){}},300);});
storesPane.addEventListener('keydown',e=>{if(e.key!=='Enter'||storesView!=='upd')return;
  if(e.target.id==='u95Q'||e.target.id==='u95City'){e.preventDefault();go();}});
function go(){const q=$u('#u95Q'),c=$u('#u95City');const ch={};if(q)ch.q=q.value.trim().replace(/[|*\n]/g,' ');if(c&&c.value.trim())ch.city=c.value.trim();setP(ch);}
storesPane.addEventListener('click',e=>{if(storesView!=='upd')return;const t=e.target;
  if(t.closest('#u95Go')){go();return;}
  if(t.closest('#u95More')){load(true);return;}
  if(t.closest('#u95NoCode')){setP({code:'',codeName:''});return;}
  const ch=t.closest('[data-u95chain]');if(ch){const c=ch.dataset.u95chain;setP({chain:U().p.chain===c?'':c});return;}
  const a=t.closest('[data-u95add]');if(a){addItem(a.dataset.u95add,'');return;}
  if(t.closest('#u95Watch')){toggleWatch(Object.assign({},U().p));return;}
  const pc=t.closest('[data-u95code]');if(pc){const p=Object.assign({},U().p,{code:pc.dataset.u95code,codeName:pc.dataset.u95name,q:'',dir:'all'});
    if(U().watch.some(w=>sameP(w.p,p))){flash('🔔 '+T('כבר במעקב','Already following'));return;}toggleWatch(p);return;}
  const op=t.closest('[data-u95open]');if(op){const w=U().watch.find(x=>x.id===op.dataset.u95open);if(w){const u=U();u.p=Object.assign({},DEF,w.p);w.n=0;save();mount();load();}return;}
  const dl=t.closest('[data-u95del]');if(dl){const u=U();u.watch=u.watch.filter(x=>x.id!==dl.dataset.u95del);save();mount();badge();return;}});
function toggleWatch(p){const u=U();const ex=u.watch.find(w=>sameP(w.p,p));
  if(ex){u.watch=u.watch.filter(w=>w!==ex);save();mount();flash('🔕 '+T('הפסקת לעקוב','Unfollowed'));return;}
  if(u.watch.length>=MAXW){flash('⚠️ '+T('אפשר לעקוב עד '+MAXW+' תצוגות. מורידים אחת ומוסיפים','Up to '+MAXW+' follows'));return;}
  if(p.place==='city')p.city=cityOf(p);
  const ps=window.myStores?myStores():[];if(p.place==='mine'){if(!ps.length)p.place='city';else{p.place='store';p.store=ps.map(s=>s.store).join(',');p.storeName=T('החנויות שלי','My stores');}}
  const w={id:'w'+Date.now().toString(36),p,label:placeLabel(p),seen:nowS(),n:0};u.watch.push(w);save();mount();
  flash('🔔 '+T('במעקב: ','Following: ')+w.label+T(' — עדכונים חדשים יגיעו לפעמון',' — new updates reach your bell'));
  if(typeof prefs!=='undefined'&&!prefs.notify&&('Notification' in window)&&Notification.permission==='default')setTimeout(()=>{try{openNotif();}catch(err){}},1200);}

/* ---- 🔔 בדיקת המעקבים: מה השתנה מאז הבדיקה הקודמת ← לפעמון (וכהתראה במכשיר למי שהדליק התראות) ---- */
NCATS.upd=['🕘','עדכוני מחירים במה שאני עוקב/ת','Price updates I follow'];
let checking=false,checkAt=0;
async function checkWatch(force){const u=U();if(checking||!u.watch.length||!srvShown())return;if(!force&&Date.now()-checkAt<25*60000)return;
  checking=true;checkAt=Date.now();const cur=myCurrency();let any=false;
  try{for(const w of u.watch.slice(0,MAXW)){
    const since=Math.max(w.seen||0,nowS()-14*86400);
    let d;try{d=await priceApi('/updates',Object.assign(apiParams(Object.assign({},DEF,w.p)),{since,hours:336,sort:'new',limit:3}));}catch(e){continue;}
    const n=d&&d.total||0;w.seen=nowS();any=true;if(!n)continue;
    w.n=(w.n||0)+n;const top=d.items[0];
    notify('upd:'+w.id+':'+top.at,'upd',T(n+' עדכוני מחיר חדשים: ',n+' new price updates: ')+(w.label||placeLabel(w.p)),
      top.name+' · '+top.chain_name+': '+fmtPrice(top.old,cur)+' ← '+fmtPrice(top.new,cur)+(n>1?T(' ועוד '+(n-1),' and '+(n-1)+' more'):''),'stores');}
  }finally{checking=false;}
  if(any){save();badge();if(tab==='stores'&&storesView==='upd'&&!storesPane.contains(document.activeElement))mount();}}
setTimeout(()=>checkWatch(true),20000);
setInterval(()=>{if(document.visibilityState==='visible')checkWatch();},5*60000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(checkWatch,3000);});
/* לחיצה על התראה של עדכוני מחירים בפעמון ← ישר לתצוגה הזו */
document.addEventListener('click',e=>{const it=e.target.closest&&e.target.closest('#notifBody [data-nid^="upd:"]');if(!it)return;
  const id=it.dataset.nid.split(':')[1];const w=U().watch.find(x=>x.id===id);storesView='upd';
  if(w){const u=U();u.p=Object.assign({},DEF,w.p);w.n=0;save();}},true);
/* "?tab=stores&view=upd" (קישור מהתראה במכשיר או משיתוף) */
try{if(new URLSearchParams(location.search).get('view')==='upd')storesView='upd';}catch(e){}
})();
