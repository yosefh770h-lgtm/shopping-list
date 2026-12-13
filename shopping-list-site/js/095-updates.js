/* ================= 🕘 עדכוני מחירים: מה כל רשת העלתה לאחרונה, החדשים קודם =================
   מקבצי שקיפות המחירים שהשרת אוסף כל שעה (השרת: /updates). למעלה: איפה (עיר / החנויות שלי / כל הארץ) וכמה זמן אחורה,
   ואז כרטיס לכל רשת (לחיצה = רק הרשת הזו) עם 🔔 לעקוב אחריה, ואז רשימת השינויים. הכל נשמר אצל כל אחד (state.me.upd95).
   מעקב הוא אחרי רשת (באותו מקום שבחרת): כשהיא מעלה מחירים חדשים זה נכנס לפעמון — בבדיקה כל חצי שעה כשהאתר או האפליקציה פתוחים.
   שינוי זהה בכמה סניפים של אותה רשת מוצג פעם אחת, עם מספר הסניפים. קפיצות של פי 3 ויותר (טעויות בקבצים) השרת לא מחזיר. */
(function(){
const $u=s=>storesPane.querySelector(s);
const DEF={place:'city',city:'',chain:'',cname:'',q:'',hours:24,dir:'all',sort:'new'};
const MAXW=10,PAGE=40;
function U(){const m=meData();if(!m.upd95||typeof m.upd95!=='object')m.upd95={};const u=m.upd95;
  u.p=Object.assign({},DEF,u.p&&typeof u.p==='object'?u.p:{});
  if(Array.isArray(u.watch)){/* מעקבים מהגרסה הקודמת (תצוגות ומוצרים): נשאר רק מה שהיה מעקב אחרי רשת */
    u.follow=(Array.isArray(u.follow)?u.follow:[]).concat(u.watch.filter(w=>w&&w.p&&w.p.chain&&!w.p.code&&!w.p.q).map(w=>({id:w.id,chain:w.p.chain,name:'',place:w.p.place==='all'?'all':w.p.place==='city'?'city':'all',city:w.p.city||'',seen:w.seen||0,n:0})));delete u.watch;}
  if(!Array.isArray(u.follow))u.follow=[];u.follow=u.follow.filter(f=>f&&f.id&&f.chain);return u;}
const homeCity=()=>((meData().address||{}).city)||state.geoCity||(typeof userCity==='function'?userCity():'')||'';
const cityOf=p=>(p.city||'').trim()||homeCity();
const nowS=()=>Math.floor(Date.now()/1000);
function ago95(sec){const m=Math.max(0,Math.round((Date.now()/1000-sec)/60));
  if(m<1)return T('עכשיו','now');if(m<60)return T('לפני '+m+' דק׳',m+' min ago');const h=Math.round(m/60);if(h<24)return T(h===1?'לפני שעה':'לפני '+h+' שעות',h+'h ago');
  const d=Math.round(h/24);return T(d===1?'אתמול':'לפני '+d+' ימים',d+'d ago');}
const myKeys=()=>(window.myStores?myStores():[]).map(s=>s.store);
function whereParams(p){const o={},ks=myKeys();
  if(p.place==='mine'&&ks.length)o.store=ks.join(',');else if(p.place!=='all'&&cityOf(p))o.city=cityOf(p);return o;}
function apiParams(p){const o=Object.assign({hours:p.hours,dir:p.dir,sort:p.sort,exclude:srvHidden().join(','),limit:PAGE},whereParams(p));
  if(p.chain)o.chain=p.chain;if(p.cname)o.cname=p.cname;if(p.q)o.q=p.q;
  if(only95&&lv95){o.since=lv95;o.hours=Math.min(336,Math.max(p.hours,Math.ceil((nowS()-lv95)/3600)));}return o;}
const placeName=f=>f.place==='all'?T('כל הארץ','all of Israel'):f.place==='mine'?T('החנויות שלי','my stores'):(f.city||T('העיר שלי','my city'));
/* מעקב = רשת (קוד + השם שמוצג, למשל "שופרסל דיל") באותו מקום שבחרת */
const followOf=(chain,name,p)=>({chain,name:name||'',place:p.place==='mine'&&myKeys().length?'mine':p.place==='all'?'all':'city',city:p.place==='city'?cityOf(p):''});
const sameF=(a,b)=>a.chain===b.chain&&(a.name||'')===(b.name||'')&&a.place===b.place&&(a.place!=='city'||(a.city||'')===(b.city||''));
let V={items:[],chains:[],total:0,capped:false,loading:false,err:'',key:''},allChains=[];
/* ✨ מה חדש מאז הביקור הקודם: lv95 = מתי נכנסת לכאן בפעם הקודמת (נשמר ב-upd95.lv, עובר בין המכשירים). שינוי שהגיע אחריו מסומן "חדש",
   ואפשר להציג רק אותם. בכניסה הבאה הסימון מתחיל מחדש — מה שכבר ראית לא מסומן שוב */
let lv95=0,only95=false,in95=false;
const isNew95=g=>!!lv95&&g.at>lv95;
function enter95(){if(in95)return;in95=true;const u=U();lv95=+u.lv||0;u.lv=nowS();only95=false;save();}

function boxHtml(){const u=U(),p=u.p,ps=window.myStores?myStores():[];
  const opt=(v,l,cur)=>'<option value="'+v+'"'+(String(cur)===String(v)?' selected':'')+'>'+l+'</option>';
  const dirBtn=(v,l)=>'<button type="button" data-u95dir="'+v+'" class="'+(p.dir===v?'on':'')+'" aria-pressed="'+(p.dir===v)+'">'+l+'</button>';
  return '<div class="rank upd95" id="upd95"><h3>🕘 '+T('עדכוני מחירים','Price updates')+'</h3>'+
    '<div class="sub">'+T('מה הרשתות העלו לאחרונה בקבצי המחירים שלהן. מתעדכן כל שעה.','What the chains published lately in their price files. Updated hourly.')+'</div>'+
    '<div class="upd95bar">'+
      '<select id="u95Place" aria-label="'+T('איפה','Where')+'">'+opt('city',T('בעיר','In a city'),p.place)+(ps.length?opt('mine',T('בחנויות שלי','My stores'),p.place):'')+opt('all',T('בכל הארץ','All of Israel'),p.place)+'</select>'+
      (p.place==='city'?'<input id="u95City" list="u95Cities" autocomplete="off" maxlength="40" value="'+esc(cityOf(p))+'" placeholder="'+T('עיר','City')+'" aria-label="'+T('עיר','City')+'"><datalist id="u95Cities"></datalist>':'')+
      '<select id="u95Hours" aria-label="'+T('כמה זמן אחורה','How far back')+'">'+[[3,T('3 שעות אחרונות','Last 3 hours')],[24,T('היום','Today')],[72,T('3 ימים','3 days')],[168,T('שבוע','A week')]].map(([v,l])=>opt(v,l,p.hours)).join('')+'</select>'+
    '</div>'+
    followsHtml(u)+
    '<div id="u95Chains">'+chainsHtml()+'</div>'+
    '<div id="u95Board">'+boardHtml()+'</div>'+
    '<div class="upd95tools"><div class="upd95d" role="group" aria-label="'+T('איזה שינויים','Which changes')+'">'+dirBtn('all',T('הכל','All'))+dirBtn('down','▼ '+T('הוזלות','Drops'))+dirBtn('up','▲ '+T('התייקרויות','Rises'))+'</div>'+
      '<input id="u95Q" type="search" maxlength="60" value="'+esc(p.q)+'" placeholder="🔎 '+T('חיפוש מוצר','Find a product')+'" aria-label="'+T('חיפוש מוצר','Find a product')+'"></div>'+
    '<div id="u95Out" aria-live="polite">'+outHtml()+'</div></div>';}
function followsHtml(u){if(!u.follow.length)return '';
  return '<div class="upd95fw"><span class="upd95lbl">🔔 '+T('במעקב','Following')+'</span>'+u.follow.map(f=>'<span class="upd95fc'+(f.n?' new':'')+'">'+
    '<button type="button" class="upd95fo" data-u95open="'+esc(f.id)+'">'+esc(f.name||chainLabel(f.chain))+' <small>'+esc(placeName(f))+'</small>'+(f.n?' <b class="tbadge in">'+(f.n>99?'99+':f.n)+'</b>':'')+'</button>'+
    '<button type="button" class="upd95fx" data-u95del="'+esc(f.id)+'" aria-label="'+T('להפסיק לעקוב אחרי ','Unfollow ')+esc(f.name||chainLabel(f.chain))+'">✕</button></span>').join('')+'</div>';}
function chainLabel(code){const c=allChains.concat(V.chains).find(x=>x.chain===code);return c?c.name:code;}
/* כשרשת נבחרה מציגים את כל הרשתות של המקום והזמן (לא רק אותה), כדי שתמיד אפשר לעבור רשת או לבטל */
function chainsHtml(){const p=U().p;let list=p.chain?allChains:V.chains;
  if(p.chain&&!list.some(c=>c.chain===p.chain&&(!p.cname||c.name===p.cname)))list=[{chain:p.chain,name:p.cname||chainLabel(p.chain),changes:0}].concat(list);
  if(p.chain)list=list.filter(c=>c.chain===p.chain&&(!p.cname||c.name===p.cname)).concat(list.filter(c=>!(c.chain===p.chain&&(!p.cname||c.name===p.cname))));/* הנבחרת ראשונה */
  if(!list.length)return '';
  const u=U();
  return '<div class="upd95c">'+list.map(c=>{const on=p.chain===c.chain&&(!p.cname||p.cname===c.name);
    const f=followOf(c.chain,c.name,p),fol=u.follow.some(x=>sameF(x,f));
    return '<div class="upd95chip'+(on?' on':'')+(lv95&&c.updated>lv95?' new':'')+'"><button type="button" class="upd95cn" data-u95chain="'+esc(c.chain)+'" data-u95cname="'+esc(c.name)+'" aria-pressed="'+on+'"><b>'+(window.logo103?logo103(c.name):'')+esc(c.name)+'</b>'+
      '<small>'+(c.updated?ago95(c.updated)+' · ':'')+c.changes+' '+T('שינויים','changes')+(on?' · ✕':'')+'</small></button>'+
      '<button type="button" class="upd95bell'+(fol?' on':'')+'" data-u95fol="'+esc(c.chain)+'" data-u95fname="'+esc(c.name)+'" aria-pressed="'+fol+'" title="'+(fol?T('במעקב — לחיצה מפסיקה','Following — tap to stop'):T('לקבל התראה כשהרשת מעלה מחירים חדשים','Get notified when this chain posts new prices'))+'" aria-label="'+(fol?T('להפסיק לעקוב אחרי ','Unfollow '):T('לעקוב אחרי ','Follow '))+esc(c.name)+'">'+(fol?'🔔':'🔕')+'</button></div>';}).join('')+'</div>'+
    (u.follow.length?'':'<p class="upd95hint">'+T('לוחצים 🔕 ליד רשת כדי לקבל התראה כשהיא מעלה מחירים חדשים.','Tap 🔕 next to a chain to get notified when it posts new prices.')+'</p>');}
/* ---- 📊 לוח מחירים (תוספת לפרו): כמה הוזל וכמה התייקר, פילוח לפי רשת, והמוצרים שזזו הכי הרבה. לכל השאר — שורת היכרות קטנה ---- */
let B={key:'',down:[],up:[]};
const pro95=()=>!!(window.pro2&&pro2.isPro());
function boardHtml(){if(!V.key||V.err)return '';
  if(!pro95())return '<button type="button" class="upd95tz" data-u95pro="1">📊 <b>'+T('לוח מחירים','Price board')+'</b> <span class="pro2tag">PRO</span><small>'+T('כמה התייקר וכמה הוזל בכל סופר, והמוצרים שזזו הכי הרבה','What rose and dropped in each chain, and the biggest movers')+'</small></button>';
  const p=U().p,list=(p.chain?(allChains.length?allChains:V.chains):V.chains).filter(c=>!p.chain||(c.chain===p.chain&&(!p.cname||c.name===p.cname)));
  const dn=list.reduce((a,c)=>a+(c.down||0),0),up=list.reduce((a,c)=>a+(c.up||0),0),all=dn+up;if(!all)return '';
  const pd=Math.round(100*dn/all),top=list.slice().sort((a,b)=>b.changes-a.changes).slice(0,8),cur=myCurrency();
  const mover=(g)=>'<li><span>'+esc(g.name)+'<small>'+esc(g.chain_name)+' · <s>'+fmtPrice(g.old,cur)+'</s> ← '+fmtPrice(g.new,cur)+'</small></span><i class="'+(g.new<g.old?'dn':'up')+'">'+(g.new<g.old?'▼':'▲')+Math.abs(g.pct)+'%</i></li>';
  const col=(arr,h)=>arr.length?'<div class="upd95mv"><h4>'+h+'</h4><ol>'+arr.map(mover).join('')+'</ol></div>':'';
  return '<section class="upd95brd" aria-label="'+T('לוח מחירים','Price board')+'"><div class="upd95bh"><b>📊 '+T('לוח מחירים','Price board')+'</b><span class="pro2tag">PRO</span></div>'+
    '<div class="upd95k"><div class="dn"><b>'+dn.toLocaleString()+'</b><small>▼ '+T('הוזלות','drops')+'</small></div><div class="up"><b>'+up.toLocaleString()+'</b><small>▲ '+T('התייקרויות','rises')+'</small></div>'+
      '<div><b>'+pd+'%</b><small>'+T('יחס הוזלות','share of drops')+'</small></div></div>'+
    '<div class="upd95split" role="img" aria-label="'+T(pd+'% הוזלות, '+(100-pd)+'% התייקרויות',pd+'% drops, '+(100-pd)+'% rises')+'"><span class="dn" style="width:'+pd+'%"></span><span class="up" style="width:'+(100-pd)+'%"></span></div>'+
    (top.length>1?'<div class="upd95bars">'+'<h4>'+T('לפי סופר: חלק ההוזלות וההתייקרויות','By supermarket: drops vs rises')+'</h4>'+top.map(c=>{const t=Math.max(1,(c.down||0)+(c.up||0)),w=(100*(c.down||0)/t).toFixed(1);
      return '<div class="upd95br"><span class="nm">'+esc(c.name)+'</span><span class="tr"><span class="dn" style="width:'+w+'%"></span><span class="up" style="width:'+(100-w).toFixed(1)+'%"></span></span>'+
      '<small><i class="dn">▼'+(c.down||0)+'</i> <i class="up">▲'+(c.up||0)+'</i></small></div>';}).join('')+'</div>':'')+
    '<div class="upd95mvs">'+col(B.down,'▼ '+T('הכי הוזלו','Biggest drops'))+col(B.up,'▲ '+T('הכי התייקרו','Biggest rises'))+'</div></section>';}
async function loadBoard(){if(!pro95())return;const o=apiParams(Object.assign({},U().p,{dir:'all'}));o.limit=4;const k=JSON.stringify(o);if(B.key===k)return;B={key:k,down:[],up:[]};
  try{const [d,u]=await Promise.all([priceApi('/updates',Object.assign({},o,{sort:'down',dir:'down'})),priceApi('/updates',Object.assign({},o,{sort:'up',dir:'up'}))]);
    if(B.key!==k)return;B.down=(d.items||[]).slice(0,4);B.up=(u.items||[]).slice(0,4);}catch(e){return;}
  const b=$u('#u95Board');if(b)b.innerHTML=boardHtml();}
function rowHtml(g){const cur=myCurrency(),down=g.new<g.old,p=U().p;
  const where=g.store?(g.store.online?T('אתר ההזמנות','online store'):[g.store.name,p.place==='city'?'':g.store.city].filter(Boolean).join(', ')):T(g.stores+' סניפים',g.stores+' branches');const kinds=g.kinds>1?' · '+T(g.kinds+' סוגים',g.kinds+' kinds'):'';
  return '<div class="upd95r'+(isNew95(g)?' new':'')+'">'+thumb53(g.code,g.name,'','xs')+'<span class="grow"><b>'+(isNew95(g)?'<i class="upd95nw">'+T('חדש','New')+'</i>':'')+esc(g.name)+'</b><small>'+(p.chain?'':esc(g.chain_name)+' · ')+ago95(g.at)+' · '+esc(where)+kinds+'</small></span>'+
    '<span class="upd95p"><b>'+fmtPrice(g.new,cur)+'</b><small><s>'+fmtPrice(g.old,cur)+'</s> <i class="'+(down?'dn':'up')+'">'+(down?'▼':'▲')+Math.abs(g.pct)+'%</i></small></span>'+
    '<button class="mini upd95add" data-u95add="'+esc(g.name)+'" title="'+T('להוסיף לרשימה','Add to list')+'" aria-label="'+T('להוסיף לרשימה: ','Add to list: ')+esc(g.name)+'">➕</button></div>';}
function outHtml(){if(V.loading&&!V.items.length)return '<p class="upd95hint">'+T('טוענת עדכונים... ⏳','Loading updates... ⏳')+'</p>';
  if(V.err)return '<p class="upd95hint">⚠️ '+esc(V.err)+'</p><button type="button" class="btn sec" data-u95fix="retry" style="width:100%">🔄 '+T('לנסות שוב','Try again')+'</button>';
  if(!V.key)return '';
  const p=U().p;
  if(!V.items.length){const narrowed=p.chain||p.q||p.dir!=='all';
    return '<p class="upd95hint">🤷 '+(narrowed?T('אין שינויים שמתאימים לסינון שבחרת.','No changes match your filter.'):T('אין שינויי מחיר כאן בזמן שבחרת.','No price changes here in that time.'))+'</p>'+
      '<button type="button" class="btn sec" data-u95fix="'+(narrowed?'clear':'wide')+'" style="width:100%">'+(narrowed?'✕ '+T('לבטל את הסינון ולהציג הכל','Clear the filter and show all'):'🇮🇱 '+T('להציג שבוע אחרון בכל הארץ','Show the last week in all of Israel'))+'</button>';}
  const opt=(v,l)=>'<option value="'+v+'"'+(p.sort===v?' selected':'')+'>'+l+'</option>';
  let h='<div class="upd95cnt"><span>'+T(V.total+' שינויים'+(V.capped?' (האחרונים)':''),V.total+' changes'+(V.capped?' (latest)':''))+'</span>'+
    '<select id="u95Sort" aria-label="'+T('סידור','Sort')+'">'+opt('new',T('החדשים קודם','Newest first'))+opt('down',T('הכי הוזל קודם','Biggest drop first'))+opt('up',T('הכי התייקר קודם','Biggest rise first'))+'</select></div>'+
    newBar()+'<div class="upd95list">'+V.items.map(rowHtml).join('')+'</div>';
  if(V.items.length<V.total)h+='<button class="btn sec" id="u95More" style="width:100%">'+T('עוד','More')+'</button>';
  return h;}
/* שורת "✨ X חדשים מאז הביקור הקודם" + מעבר בין "רק החדשים" ל"הכל". בכניסה הראשונה אין עם מה להשוות — לא מוצגת */
function newBar(){if(!lv95)return '';const n=only95?V.total:V.items.filter(isNew95).length;
  if(!n&&!only95)return '<p class="upd95nb none">✓ '+T('אין שינויים חדשים מאז הביקור הקודם ('+ago95(lv95)+')','Nothing new since your last visit ('+ago95(lv95)+')')+'</p>';
  return '<div class="upd95nb"><span>✨ '+T(n+' חדשים מאז הביקור הקודם ('+ago95(lv95)+')',n+' new since your last visit ('+ago95(lv95)+')')+'</span>'+
    '<button type="button" class="mini" data-u95new="1" aria-pressed="'+only95+'">'+(only95?T('להציג הכל','Show all'):T('רק החדשים','Only new'))+'</button></div>';}
async function load(more){const u=U(),p=u.p;const o=apiParams(p);if(more)o.offset=V.items.length;
  const key=JSON.stringify(o);if(!more){V={items:[],chains:[],total:0,capped:false,loading:true,err:'',key};draw();}else V.loading=true;
  try{const d=await priceApi('/updates',o);if(V.key!==key&&!more)return;
    V.items=more?V.items.concat(d.items||[]):(d.items||[]);V.chains=d.chains||[];V.total=d.total||0;V.capped=!!d.capped;V.err='';
    if(!p.chain)allChains=V.chains;
    /* "עוד": רק מוסיפים את השורות החדשות לסוף. בלי לבנות מחדש את כל הרשימה (מאות שורות עם תמונות) — בטלפון חלש זה מה שסוגר את חלון האתר */
    if(more&&appendRows(d.items||[])){V.loading=false;return;}}
  catch(e){V.err=e.message||'';}
  V.loading=false;draw();
  if(p.chain&&!more&&!V.err)loadChains();
  if(p.chain){const f=u.follow.find(x=>sameF(x,followOf(p.chain,p.cname,p)));if(f&&f.n){f.n=0;save();badge();const fw=$u('.upd95fw');if(fw)fw.outerHTML=followsHtml(u);}}}
/* כל הרשתות של המקום והזמן כשרשת אחת נבחרה (למשל אחרי רענון). שם רשת שמור שהשרת כבר לא מציג (השם השתנה) — עוברים לשם החדש */
let chainsKey='';
async function loadChains(){const p=U().p;if(allChains.length&&chainsKey===String(p.place)+p.city+p.hours)return checkStale();
  const o=apiParams(Object.assign({},p,{chain:'',cname:'',q:'',dir:'all'}));o.limit=1;const k=JSON.stringify(o);chainsKey=k;
  try{const d=await priceApi('/updates',o);if(chainsKey!==k)return;allChains=d.chains||[];chainsKey=String(p.place)+p.city+p.hours;}catch(e){return;}
  draw();checkStale();}
function checkStale(){const p=U().p;if(!p.chain||!allChains.length)return;
  /* כל סופר בשם שלו: בלי שם, או עם שם ישן, כשיש לרשת כמה שמות — לא מערבבים אותם, חוזרים לכל הרשתות */
  const same=allChains.filter(c=>c.chain===p.chain);if(!same.length||same.some(c=>c.name===p.cname))return;
  setP(same.length===1?{cname:same[0].name}:{chain:'',cname:''});}
function appendRows(items){const L=$u('#u95Out .upd95list'),c=$u('#u95Out .upd95cnt span');if(!L||!c)return false;
  L.insertAdjacentHTML('beforeend',items.map(rowHtml).join(''));c.textContent=T(V.total+' שינויים'+(V.capped?' (האחרונים)':''),V.total+' changes'+(V.capped?' (latest)':''));
  const m=$u('#u95More');if(m&&V.items.length>=V.total)m.remove();return true;}
function draw(){const o=$u('#u95Out');if(o)o.innerHTML=outHtml();const c=$u('#u95Chains');if(c)c.innerHTML=chainsHtml();const b=$u('#u95Board');if(b)b.innerHTML=boardHtml();if(V.key&&!V.loading&&!V.err)loadBoard();}
function mount(noLoad){const box=$u('#upd95');if(box)box.outerHTML=boxHtml();else storesPane.insertAdjacentHTML('beforeend',boxHtml());
  const k=JSON.stringify(apiParams(U().p));if(!noLoad&&V.key!==k&&!V.loading)load();}
function setP(ch){const u=U();if('place' in ch||'city' in ch||'hours' in ch)allChains=[];Object.assign(u.p,ch);save();mount(true);load();}

/* ---- המקום בלשונית החנויות: כפתור "🕘 עדכוני מחירים" אחרי "איפה הכי זול" (רק כשמחירי השרת מוצגים; המנהל יכול להסתיר בבק אופיס) ---- */
STORE_SEGS.splice(Math.max(1,STORE_SEGS.findIndex(s=>s[0]==='feed')),0,['upd','🕘 '+T('עדכוני מחירים','Price updates')]);
const _segsOn=storeSegsOn;
storeSegsOn=function(){const on=_segsOn();const off=srvCfg&&Array.isArray(srvCfg.stores_off)?srvCfg.stores_off:[];return on.filter(k=>k!=='upd'||(srvShown()&&!off.includes('upd')));};
const _render=renderStores;
renderStores=function(){
  if(storesView!=='upd'||!storeSegsOn().includes('upd')){in95=false;return _render.apply(this,arguments);}
  enter95();storesPane.innerHTML=mgSegHtml('upd');mount();try{doodleBg(storesPane);}catch(e){}badge();};
function unseen(){return U().follow.reduce((a,f)=>a+(f.n||0),0);}
/* מספר השינויים החדשים ברשתות שבמעקב: על כפתור "עדכוני מחירים" (גם בדיווחי המחירים), ונקודה על הלשונית "מחירים וחנויות" */
function badge(){const n=unseen();
  document.querySelectorAll('.seg [data-sview="upd"]').forEach(b=>{let s=b.querySelector('.tbadge');
    if(!n){if(s)s.remove();return;}if(!s){s=document.createElement('span');s.className='tbadge in';b.appendChild(document.createTextNode(' '));b.appendChild(s);}s.textContent=n>9?'9+':n;});
  const tb=document.querySelector('.tab[data-t="prices"]');if(!tb)return;let d=tb.querySelector('.u95dot');
  if(!n||tab==='stores'&&storesView==='upd'){if(d)d.remove();return;}
  if(!d){if(getComputedStyle(tb).position==='static')tb.style.position='relative';tb.insertAdjacentHTML('beforeend','<i class="nw100d u95dot" aria-hidden="true"></i>');}}
/* יצאת מהלשונית — בכניסה הבאה "חדש" נספר מאז עכשיו */
const _st95=setTab;setTab=function(t){if(t!=='stores')in95=false;const r=_st95.apply(this,arguments);try{badge();}catch(e){}return r;};
const _badgeRender=renderStores;
renderStores=function(){const r=_badgeRender.apply(this,arguments);try{badge();}catch(e){}return r;};

storesPane.addEventListener('change',e=>{if(storesView!=='upd')return;const id=e.target.id;
  if(id==='u95Place')setP({place:e.target.value});
  else if(id==='u95Hours')setP({hours:+e.target.value||24});
  else if(id==='u95Sort')setP({sort:e.target.value});
  else if(id==='u95City'&&e.target.value.trim())setP({city:e.target.value.trim()});
  else if(id==='u95Q')setP({q:e.target.value.trim().replace(/[|*\n]/g,' ')});});
let cityT=0;
storesPane.addEventListener('input',e=>{if(e.target.id!=='u95City')return;clearTimeout(cityT);const q=e.target.value.trim();if(q.length<2)return;
  cityT=setTimeout(async()=>{try{const cs=await priceApi('/cities',{q});const dl=$u('#u95Cities');if(dl)dl.innerHTML=cs.map(c=>'<option value="'+esc(c.city)+'">'+c.stores+' '+T('סניפים','branches')+'</option>').join('');}catch(err){}},300);});
storesPane.addEventListener('keydown',e=>{if(e.key!=='Enter'||storesView!=='upd')return;
  if(e.target.id==='u95Q'||e.target.id==='u95City'){e.preventDefault();e.target.blur();}});
storesPane.addEventListener('click',e=>{if(storesView!=='upd')return;const t=e.target;
  if(t.closest('#u95More')){load(true);return;}
  if(t.closest('[data-u95new]')){only95=!only95;mount(true);load();return;}
  if(t.closest('[data-u95pro]')){if(window.pro2)pro2.open();return;}
  const fx=t.closest('[data-u95fix]');if(fx){const k=fx.dataset.u95fix;if(k==='retry')load();else if(k==='clear')setP({chain:'',cname:'',q:'',dir:'all'});else setP({place:'all',hours:168,chain:'',cname:'',q:'',dir:'all'});return;}
  const dr=t.closest('[data-u95dir]');if(dr){setP({dir:dr.dataset.u95dir});return;}
  const fb=t.closest('[data-u95fol]');if(fb){toggleFollow(fb.dataset.u95fol,fb.dataset.u95fname);return;}
  const ch=t.closest('[data-u95chain]');if(ch){const p=U().p,c=ch.dataset.u95chain,n=ch.dataset.u95cname;
    if(p.chain===c&&p.cname===n)setP({chain:'',cname:''});else{if(!p.chain)allChains=V.chains;setP({chain:c,cname:n});}return;}
  const a=t.closest('[data-u95add]');if(a){addItem(a.dataset.u95add,'');return;}
  const op=t.closest('[data-u95open]');if(op){const u=U(),f=u.follow.find(x=>x.id===op.dataset.u95open);
    if(f){allChains=[];Object.assign(u.p,{place:f.place,city:f.city||u.p.city,chain:f.chain,cname:f.name||'',q:'',dir:'all'});f.n=0;save();mount(true);load();badge();}return;}
  const dl=t.closest('[data-u95del]');if(dl){const u=U();u.follow=u.follow.filter(x=>x.id!==dl.dataset.u95del);save();mount();badge();return;}});
function toggleFollow(chain,name){const u=U(),f=followOf(chain,name,u.p),ex=u.follow.find(x=>sameF(x,f));
  if(ex){u.follow=u.follow.filter(x=>x!==ex);save();mount();flash('🔕 '+T('הפסקת לעקוב אחרי ','Unfollowed ')+(name||chainLabel(chain)));return;}
  if(u.follow.length>=MAXW){flash('⚠️ '+T('אפשר לעקוב עד '+MAXW+' רשתות. מורידים אחת ומוסיפים','Up to '+MAXW+' chains'));return;}
  f.id='f'+Date.now().toString(36);f.seen=nowS();f.n=0;u.follow.push(f);save();mount();
  flash('🔔 '+T('במעקב: '+(name||chainLabel(chain))+' ('+placeName(f)+'). כשיעלו מחירים חדשים זה יגיע לפעמון','Following: '+(name||chainLabel(chain))+' ('+placeName(f)+'). New prices will reach your bell'));
  if(typeof prefs!=='undefined'&&!prefs.notify&&('Notification' in window)&&Notification.permission==='default')setTimeout(()=>{try{openNotif();}catch(err){}},1200);}

/* ---- 🔔 בדיקת המעקבים: כמה שינויים כל רשת העלתה מאז הבדיקה הקודמת ← לפעמון (וכהתראה במכשיר למי שהדליק התראות) ---- */
NCATS.upd=['🕘','רשתות שאני עוקב/ת אחריהן העלו מחירים','Chains I follow posted new prices'];
let checking=false,checkAt=0;
async function checkFollows(force){const u=U();if(checking||!u.follow.length||!srvShown())return;if(!force&&Date.now()-checkAt<25*60000)return;
  checking=true;checkAt=Date.now();let any=false;
  try{for(const f of u.follow.slice(0,MAXW)){
    const since=Math.max(f.seen||0,nowS()-14*86400);
    let d;try{d=await priceApi('/updates',Object.assign(whereParams(f),{chain:f.chain,since,hours:336,limit:1,exclude:srvHidden().join(',')},f.name?{cname:f.name}:{}));}catch(e){continue;}
    f.seen=nowS();any=true;
    const cs=(d&&d.chains||[]).filter(c=>!f.name||c.name===f.name);
    const n=cs.reduce((a,c)=>a+(c.changes||0),0),dn=cs.reduce((a,c)=>a+(c.down||0),0);if(!n)continue;
    f.n=(f.n||0)+n;const nm=f.name||(cs[0]&&cs[0].name)||chainLabel(f.chain);
    notify('upd:'+f.id+':'+f.seen,'upd',T(nm+' העלו מחירים חדשים',nm+' posted new prices'),
      T(n+' שינויי מחיר'+(dn?' · '+dn+' הוזלות':'')+' · '+placeName(f),n+' price changes'+(dn?' · '+dn+' drops':'')+' · '+placeName(f)),'stores');}
  }finally{checking=false;}
  if(any){save();badge();if(tab==='stores'&&storesView==='upd'&&!storesPane.contains(document.activeElement))mount();}}
setTimeout(()=>checkFollows(true),20000);
setInterval(()=>{if(document.visibilityState==='visible')checkFollows();},5*60000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(checkFollows,3000);});
/* לחיצה על התראה של עדכוני מחירים בפעמון ← ישר לרשת הזו */
document.addEventListener('click',e=>{const it=e.target.closest&&e.target.closest('#notifBody [data-nid^="upd:"]');if(!it)return;
  const id=it.dataset.nid.split(':')[1];const u=U(),f=u.follow.find(x=>x.id===id);storesView='upd';
  if(f){allChains=[];Object.assign(u.p,{place:f.place,city:f.city||u.p.city,chain:f.chain,cname:f.name||'',q:'',dir:'all'});f.n=0;save();}},true);
/* "?tab=stores&view=upd" (קישור מהתראה במכשיר או משיתוף) */
try{if(new URLSearchParams(location.search).get('view')==='upd')storesView='upd';}catch(e){}
})();
