/* ================= ⚖️ פירות, ירקות ובשר במשקל =================
   1. מחשבון: בוחרים מוצר וכמות (ק״ג / גרם / יחידות) ← כמה זה עולה בכל סופר בעיר, לפי המחיר לק״ג בקבצי הרשתות.
      "3 מלפפונים" הופכים למשקל משוער (WEIGH למטה), ואחרי מספיק דיווחים — למשקל שהקהילה מדדה (weigh_unit_grams).
   2. בהשוואת הרשימה (js/007.js): מוצרי שקילה נשלחים לשרת לפי משקל ("עגבניות*1.5k"), והשורה מראה ק״ג × מחיר לק״ג.
   3. "🧾 כמה יצא בקופה?": מפרסמים משקל + סכום ששולם. אחרים מאשרים ✅ תואם / 🤏 קרוב / ❌ לא נכון (עם המחיר הנכון).
      גם מקבלה: שורות בק״ג נשלחות לבד (אם מפרסמים מחירים), ואם ברשימה היה "3 מלפפונים" — נלמד כמה שוקל מלפפון.
   הכל בשרת דרך weigh_add / weigh_list / weigh_vote (supabase/schema.sql). שמות המדווחים לא מוצגים. */
(function(){
const $w=s=>document.querySelector(s);
/* משקל ממוצע ליחידה בגרמים (הערכה התחלתית; הקהילה משפרת). המפתח = השם שנשמר בדיווחים, al = עוד צורות של השם */
const WEIGH={
  'עגבניות שרי':{g:15,al:['עגבניה שרי','שרי']},'עגבניה':{g:150,al:['עגבניות','עגבנייה','עגבינה','עגבינות']},'מלפפון':{g:120,al:['מלפפונים']},
  'בצל סגול':{g:160,al:['בצלים סגולים']},'בצל':{g:160,al:['בצלים','בצל יבש']},'בטטה':{g:300,al:['בטטות']},
  'תפוח אדמה':{g:200,al:['תפוחי אדמה','תפוא','תפו"א']},'גזר':{g:90,al:['גזרים']},'פלפל':{g:180,al:['פלפלים','גמבה']},
  'חציל':{g:350,al:['חצילים']},'קישוא':{g:180,al:['קישואים']},'כרוב':{g:1500,al:['כרוב לבן','כרוב סגול']},'כרובית':{g:900,al:[]},
  'ברוקולי':{g:450,al:[]},'חסה':{g:400,al:['חסה ערבית','חסה אייסברג']},'סלק':{g:200,al:['סלקים']},'קולרבי':{g:250,al:[]},
  'תירס':{g:300,al:['קלח תירס','תירס טרי']},'צנון':{g:150,al:['צנונית']},'שום':{g:50,al:['ראש שום']},'לימון':{g:120,al:['לימונים']},
  'תפוז':{g:220,al:['תפוזים']},'קלמנטינה':{g:90,al:['קלמנטינות','מנדרינה','מנדרינות']},'אשכולית':{g:350,al:['אשכוליות']},
  'תפוח':{g:180,al:['תפוחים','תפוח עץ','תפוחי עץ']},'אגס':{g:180,al:['אגסים']},'בננה':{g:150,al:['בננות']},'אבוקדו':{g:220,al:[]},
  'מנגו':{g:350,al:[]},'קיווי':{g:80,al:[]},'אפרסק':{g:150,al:['אפרסקים']},'נקטרינה':{g:150,al:['נקטרינות']},'שזיף':{g:60,al:['שזיפים']},
  'רימון':{g:300,al:['רימונים']},'אפרסמון':{g:200,al:['אפרסמונים']},'אבטיח':{g:6000,al:[]},'מלון':{g:1500,al:[]},
  'עוף שלם':{g:1800,al:[]},'שוק עוף':{g:220,al:['שוקיים','שוקי עוף']},'כרעיים':{g:350,al:['כרע עוף']},'חזה עוף':{g:220,al:['פילה חזה']},
  'כנפיים':{g:90,al:['כנפי עוף']},'פרגית':{g:120,al:['פרגיות']}
};
/* כל השמות, הארוך קודם ("עגבניות שרי" לפני "עגבניות", "תפוח אדמה" לפני "תפוח") */
const ALIAS=[];Object.keys(WEIGH).forEach(k=>[k].concat(WEIGH[k].al).forEach(a=>ALIAS.push([norm(a),k])));ALIAS.sort((a,b)=>b[0].length-a[0].length);
/* מוצרים שתמיד נמכרים במשקל גם בלי משקל ליחידה (בשר טחון...) — שם מכירים רק ק״ג וגרם */
const BYKG=/^(בשר|טחון|אנטריקוט|צלעות|כבד|לבבות|פולקע|אסאדו|שייטל|כתף|סינטה|דג |פילה |סלמון|נתחי)/;
/* לא טרי במשקל: "בצל ירוק" (צרור), "פלפל שחור" (תבלין), "תירס שימורים", "עגבניות מרוסקות"... */
const NOTFRESH=/(ירוק|שחור|גרוס|שימורים|משומר|קפוא|מיובש|מרוסק|רסק|מיץ|אבקה|ממרח|חטיף|פירה|צ'?יפס|מוחמץ|כבוש|חמוצ|ריבה|קלוי|כתוש|סחוט|מבושל|מטוגן|ברוטב|בקופסה)/;
function weighKey(name){const n=norm(name);if(NOTFRESH.test(n))return '';for(const [a,k] of ALIAS)if(n===a||n.startsWith(a+' '))return k;return '';}
function isByKg(name){const n=norm(name);return !!weighKey(name)||(!NOTFRESH.test(n)&&BYKG.test(n+' '));}
/* משקל שנלמד מהקהילה: נטען פעם ביום, נשמר בטלפון */
let learned={};
try{const c=JSON.parse(localStorage.getItem('yam_unitw')||'null');if(c&&c.d===new Date().toDateString())learned=c.w||{};}catch(e){}
async function loadLearned(){if(Object.keys(learned).length||!sb)return;
  try{const {data}=await sb.rpc('weigh_unit_grams');if(Array.isArray(data)){learned={};data.forEach(r=>{if(r.grams>0)learned[r.product_key]={g:r.grams,n:r.n};});
    try{localStorage.setItem('yam_unitw',JSON.stringify({d:new Date().toDateString(),w:learned}));}catch(e){}}}catch(e){}}
setTimeout(loadLearned,4000);
function unitGrams(k){const l=learned[k];return l&&l.g?{g:l.g,n:l.n}:(WEIGH[k]?{g:WEIGH[k].g,n:0}:null);}
const KGU=/^(ק"?ג|ק״ג|קילו|קג|kg)$/i,GU=/^(גרם|גר|ג|g)$/i,UU=/^(יח|יח׳|יח'|יחידות|יחידה)?$/;
const fmtKg=kg=>kg<1?Math.round(kg*1000)+' '+T('גרם','g'):(Math.round(kg*100)/100)+' '+T('ק״ג','kg');
/* כמות ברשימה ← כמה ק״ג. null = לא מוצר במשקל (נשאר כמו שהיה) */
function toKg(name,q){if(!isByKg(name))return null;const k=weighKey(name);const p=qtyParts(q);const ug=k?unitGrams(k):null;
  if(!p||!String(q||'').trim()){/* בלי כמות: ק״ג אחד, או יחידה אחת כשיחידה שוקלת קילו ומעלה (אבטיח, עוף שלם) */
    return ug&&ug.g>=1000?{kg:ug.g/1000,units:1,est:true,k,g:ug.g,learnedN:ug.n}:{kg:1,dflt:true,k};}
  if(KGU.test(p.u))return {kg:p.n,k};
  if(GU.test(p.u))return {kg:p.n/1000,k};
  if(UU.test(p.u)&&ug)return {kg:p.n*ug.g/1000,units:p.n,est:true,k,g:ug.g,learnedN:ug.n};
  return null;}
/* מוצר שנמכר לפי קילו (פירות, ירקות, בשר) נכנס לרשימה ב"1 ק״ג" כשלא כתבו כמות. מה שנמכר ביחידה גדולה (אבטיח, עוף שלם) ושאר המוצרים — בלי שינוי */
window.weighDefQ=name=>{const t=toKg(name,'');return t&&t.dflt?'1 ק״ג':'';};
const info={};/* norm(שם) ← מה חושב (לתווית בשורת ההשוואה) */
const kgParam=kg=>'*'+(Math.round(Math.max(0.05,Math.min(50,kg))*1000)/1000)+'k';
/* השוואת הרשימה (srvItemsParam ב-js/007.js): מוצר שקילה ← הסיומת "*1.5k" (ק״ג), אחרת null והכמות נשלחת כרגיל */
window.weighParam=function(i){const w=toKg(i.n,i.q);if(!w)return null;info[norm(i.n.replace(/[|*#\n]/g,' ').trim())]=w;return kgParam(w.kg);};
/* "בני ברק, בני ברק" ← פעם אחת */
const placeTxt=s=>[...new Set([s.name,s.address,s.city].filter(Boolean))].join(', ');
window.weighAmountText=l=>amountTxt(l);
function amountTxt(l){const w=info[norm(l.q)]||{};
  if(w.units)return w.units+' '+T('יח׳','pcs')+' ≈ '+fmtKg(l.kg)+' <span class="wg93est" title="'+T('משקל משוער ליחידה','Estimated unit weight')+'">('+T('משוער','est.')+')</span>';
  return fmtKg(l.kg)+(w.dflt?' <span class="wg93est">('+T('לפי 1 ק״ג — אפשר לשנות כמות','per 1 kg — change the amount')+')</span>':'');}
/* שורה בהשוואה: "1.5 ק״ג · ‎₪6.90 לק״ג" + כפתור "כמה יצא בקופה?" + מה הקהילה שילמה */
window.weighLine=function(l,s){if(!l||!l.found||!l.kg)return '';const cur=myCurrency();
  const ctx={p:l.q,k:(info[norm(l.q)]||{}).k||norm(l.q),ch:s.chain_name||'',br:placeTxt(s),kg:l.kg,u:(info[norm(l.q)]||{}).units||0,est:l.cost,pk:l.per_kg||0};
  return '<span class="wg93"><span class="wg93a">⚖️ '+amountTxt(l)+(l.pkgs?' · '+l.pkgs+' '+T('אריזות','packs'):(l.per_kg?' · '+fmtPrice(l.per_kg,cur)+' '+T('לק״ג','/kg'):''))+'</span>'+
    '<span class="wg93c" data-wgk="'+esc(ctx.k)+'" data-wgch="'+esc(ctx.ch)+'"></span>'+
    (s.online?'':'<button type="button" class="mini wg93r" data-wgrep="'+esc(JSON.stringify(ctx))+'">🧾 '+T('כמה יצא בקופה?','What did you pay?')+'</button>')+'</span>';};
/* אחרי שההשוואה מוצגת: מה אנשים שילמו בפועל באותה רשת (30 יום אחרונים) */
window.weighAfter=async function(box){if(!box||!sb||!authUser)return;const slots=[...box.querySelectorAll('.wg93c[data-wgk]')];if(!slots.length)return;
  const keys=[...new Set(slots.map(x=>x.dataset.wgk))].slice(0,40);let rows=[];
  try{const {data}=await sb.rpc('weigh_list',{p_keys:keys,p_days:30});rows=(data||[]).filter(r=>r.off_n<=r.match_n+r.close_n);}catch(e){return;}
  slots.forEach(el=>{const rs=rows.filter(r=>r.product_key===el.dataset.wgk&&norm(r.chain)===norm(el.dataset.wgch));if(!rs.length)return;
    const pk=rs.map(r=>Number(r.per_kg)).sort((a,b)=>a-b)[Math.floor(rs.length/2)];const ok=rs.reduce((a,r)=>a+r.match_n+r.close_n,0);
    el.innerHTML='<button type="button" class="wg93chip" data-wgcom="'+esc(el.dataset.wgk)+'" title="'+T('מה אנשים שילמו בפועל — '+rs.length+' דיווחים','What people actually paid — '+rs.length+' reports')+'">👥 '+fmtPrice(pk,myCurrency())+' '+T('לק״ג בקופה','/kg at checkout')+(ok?' · ✅ '+ok:'')+'</button>';});};

/* ---------- 🧾 פרסום: כמה יצא בקופה ---------- */
function openReport(ctx){if(!sb||!authUser){flash('🔑 '+T('כדי לפרסם צריך להתחבר','Sign in to publish'));return;}
  const cur=myCurrency();
  const b=openSheet('🧾 '+T('כמה יצא בקופה?','What did you pay?'),
    '<div class="wg93f"><p class="wg93lead"><b>'+esc(ctx.p)+'</b> · '+esc(ctx.ch)+'</p>'+
    '<label class="il" for="wgBr">'+T('סניף','Branch')+'</label><input id="wgBr" maxlength="120" value="'+esc(ctx.br||'')+'">'+
    '<div class="wg93g"><div><label class="il" for="wgKg">'+T('משקל במדבקה (ק״ג)','Weight on the label (kg)')+'</label><input id="wgKg" inputmode="decimal" value="'+esc(ctx.kg?String(Math.round(ctx.kg*1000)/1000):'')+'"></div>'+
    '<div><label class="il" for="wgPaid">'+T('שולם בקופה','Paid')+' (₪)</label><input id="wgPaid" inputmode="decimal" placeholder="0.00"></div></div>'+
    '<label class="il" for="wgU">'+T('כמה יחידות היו? (לא חובה — עוזר לחשב משקל ליחידה)','How many pieces? (optional — helps estimate unit weight)')+'</label><input id="wgU" inputmode="numeric" value="'+(ctx.u?esc(String(ctx.u)):'')+'" placeholder="'+T('למשל 3','e.g. 3')+'">'+
    (ctx.est?'<p class="wg93hint">🧮 '+T('האתר חישב: ','The site estimated: ')+'<b>'+fmtPrice(ctx.est,cur)+'</b>'+(ctx.pk?' ('+fmtPrice(ctx.pk,cur)+' '+T('לק״ג','/kg')+')':'')+'</p>':'')+
    '<div id="wgCmp" class="wg93cmp" aria-live="polite"></div>'+
    '<p class="wg93note">🔒 '+T('השם שלך לא מוצג. מפרסמים רק מה ששולם באמת — זה עוזר לכולם לדעת כמה זה עולה.','Your name is not shown. Publish only what you really paid.')+'</p>'+
    '<button id="wgSend" class="wg93btn">📣 '+T('פרסום','Publish')+'</button></div>');
  const n=id=>parseFloat(String((b.querySelector(id)||{}).value||'').replace(',','.'));
  const cmp=()=>{const kg=n('#wgKg'),paid=n('#wgPaid'),el=b.querySelector('#wgCmp');if(!(kg>0&&paid>0)){el.innerHTML='';return;}
    const pk=paid/kg;let h=T('יצא ','That is ')+'<b>'+fmtPrice(pk,cur)+' '+T('לק״ג','/kg')+'</b>';
    if(ctx.pk){const d=Math.round((pk-ctx.pk)/ctx.pk*100);h+=' · '+(Math.abs(d)<=2?'✅ '+T('תואם למחיר באתר','matches the site'):Math.abs(d)<=8?'🤏 '+T('קרוב (','close (')+(d>0?'+':'')+d+'%)':'⚠️ '+T('הפרש של ','a difference of ')+(d>0?'+':'')+d+'%');}
    const u=n('#wgU');if(u>0&&kg>0)h+='<br>⚖️ '+T('יחידה שוקלת בממוצע ','One piece weighs about ')+Math.round(kg*1000/u)+' '+T('גרם','g');el.innerHTML=h;};
  b.onclick=null;b.oninput=()=>{if(b.querySelector('#wgCmp'))cmp();};
  b.querySelector('#wgSend').onclick=async()=>{const kg=n('#wgKg'),paid=n('#wgPaid'),u=Math.round(n('#wgU'))||0;
    if(!(kg>0&&kg<=50)){flash(T('⚖️ כמה שקל? (בק״ג, למשל 1.25)','Weight in kg, e.g. 1.25'));return;}
    if(!(paid>0&&paid<5000)){flash(T('💰 כמה שילמת?','How much did you pay?'));return;}
    const pk=paid/kg;if(pk<0.3||pk>1500){flash('⚠️ '+T('יצא '+Math.round(pk)+' ₪ לק״ג — כנראה טעות במשקל או בסכום','That is '+Math.round(pk)+' per kg — probably a typo'));return;}
    if(u&&(u<1||u>200)){flash(T('מספר יחידות לא תקין','Invalid number of pieces'));return;}
    const btn=b.querySelector('#wgSend');btn.disabled=true;
    const {data,error}=await sb.rpc('weigh_add',{p_product:ctx.p.slice(0,60),p_key:String(ctx.k||norm(ctx.p)).slice(0,60),p_chain:String(ctx.ch||'').slice(0,40),p_branch:b.querySelector('#wgBr').value.trim().slice(0,120),
      p_kg:Math.round(kg*1000)/1000,p_units:u||null,p_paid:Math.round(paid*100)/100,p_est:ctx.est?Math.round(ctx.est*kg/ctx.kg*100)/100:null,p_source:'manual'});
    btn.disabled=false;
    if(error||(data&&data.error)){flash('⚠️ '+(data&&data.error==='limit'?T('הגעת למכסה היומית','Daily limit reached'):(error&&error.message)||T('לא נשמר','Not saved')));return;}
    learned={};try{localStorage.removeItem('yam_unitw');}catch(e){}
    flash('📣 '+T('תודה! פורסם — עכשיו אחרים יכולים לאשר','Thanks! Published'));openCommunity(ctx.k,ctx.p);};
}
/* ---------- 👥 מה אנשים שילמו בפועל + אישור / תיקון ---------- */
async function openCommunity(key,name){const b=openSheet('👥 '+T('כמה יצא בקופה: ','At checkout: ')+(name||key),'<p class="muted-note">'+T('טוענת... ⏳','Loading... ⏳')+'</p>');
  if(!sb||!authUser){b.innerHTML='<p class="muted-note">🔑 '+T('כדי לראות ולאשר דיווחים צריך להתחבר','Sign in to see and confirm reports')+'</p>';return;}
  let rows=[];try{const {data,error}=await sb.rpc('weigh_list',{p_keys:[key],p_days:60});if(error)throw error;rows=data||[];}catch(e){b.innerHTML='<p class="muted-note">⚠️ '+esc(e.message||'')+'</p>';return;}
  const cur=myCurrency(),ug=unitGrams(key);
  b.innerHTML='<div class="wg93list">'+(ug?'<p class="wg93hint">⚖️ '+T('יחידה שוקלת בממוצע ','One piece weighs about ')+'<b>~'+ug.g+' '+T('גרם','g')+'</b>'+(ug.n?' · '+T('נלמד מ-'+ug.n+' דיווחים','learned from '+ug.n+' reports'):' · '+T('הערכה — כל דיווח עם מספר יחידות משפר אותה','an estimate — reports with a piece count improve it'))+'</p>':'')+
    (rows.length?rows.map(r=>{const bad=r.off_n>r.match_n+r.close_n;const d=r.est?Math.round((r.paid-r.est)/r.est*100):null;
      return '<div class="wg93row'+(bad?' wg93bad':'')+'"><div class="wg93top"><b>'+esc(r.chain)+'</b><small>'+esc(r.branch||'')+(r.branch?' · ':'')+esc(agoText(r.created_at))+(r.source==='receipt'?' · 🧾 '+T('מקבלה','from a receipt'):'')+'</small></div>'+
        '<div class="wg93mid"><span>⚖️ '+fmtKg(Number(r.kg))+(r.units?' ('+r.units+' '+T('יח׳','pcs')+')':'')+'</span><span>💰 '+fmtPrice(r.paid,cur)+'</span><span class="wg93pk">'+fmtPrice(r.per_kg,cur)+' '+T('לק״ג','/kg')+'</span></div>'+
        (d!==null?'<small class="wg93d">🧮 '+T('האתר חישב ','The site estimated ')+fmtPrice(r.est,cur)+' · '+(Math.abs(d)<=2?'✅ '+T('תואם','match'):(d>0?'+':'')+d+'%')+'</small>':'')+
        (r.fix_per_kg?'<small class="wg93d">✏️ '+T('תיקון מהקהילה: ','Community fix: ')+fmtPrice(r.fix_per_kg,cur)+' '+T('לק״ג','/kg')+'</small>':'')+
        '<div class="wg93v">'+(r.is_mine?'<small>'+T('הדיווח שלך 🙂','Your report 🙂')+'</small>':
          [['match','✅',T('גם אצלי יצא כך','Same for me'),r.match_n],['close','🤏',T('קרוב','Close'),r.close_n],['off','❌',T('לא נכון','Wrong'),r.off_n]].map(([v,e,t,c])=>'<button type="button" class="mini'+(r.my_vote===v?' on':'')+'" data-wgv="'+v+'" data-wgid="'+esc(r.id)+'" aria-pressed="'+(r.my_vote===v)+'">'+e+' '+t+(c?' · '+c:'')+'</button>').join(''))+'</div></div>';}).join('')
    :'<p class="muted-note">🤷 '+T('עוד אין דיווחים על המוצר הזה. אחרי הקנייה — לוחצים "🧾 כמה יצא בקופה?" בהשוואה.','No reports yet. After shopping, tap "What did you pay?" in the comparison.')+'</p>')+'</div>';
  b.oninput=null;b.onclick=async e=>{const v=e.target.closest('[data-wgv]');if(!v||!b.querySelector('.wg93list'))return;let fix=null;
    if(v.dataset.wgv==='off'&&!v.classList.contains('on')){const a=await uiPrompt(T('מה המחיר הנכון לק״ג? (לא חובה)','What is the right price per kg? (optional)'),'');if(a===null)return;fix=parseFloat(String(a).replace(',','.'))||null;}
    const {data,error}=await sb.rpc('weigh_vote',{p_id:v.dataset.wgid,p_vote:v.dataset.wgv,p_fix:fix});
    if(error){flash('⚠️ '+error.message);return;}if(data&&data.own){flash(T('זה הדיווח שלך 🙂','That is your report 🙂'));return;}
    flash('🙏 '+T('תודה!','Thanks!'));openCommunity(key,name);};
}
document.addEventListener('click',e=>{const r=e.target.closest('[data-wgrep]');if(r){e.preventDefault();e.stopPropagation();try{openReport(JSON.parse(r.dataset.wgrep));}catch(x){}return;}
  const c=e.target.closest('[data-wgcom]');if(c){e.preventDefault();e.stopPropagation();openCommunity(c.dataset.wgcom,c.dataset.wgcom);}},true);

/* ---------- 🧮 המחשבון ---------- */
function openCalc(pre){pre=pre||{};const city=userCity();const CALC_UNITS=[['kg',T('ק״ג','kg')],['g',T('גרם','g')],['u',T('יחידות','pieces')]];
  const b=openSheet('⚖️ '+T('כמה זה יעלה? פירות, ירקות ובשר','How much will it cost? Produce & meat'),
    '<div class="wg93f"><p class="wg93lead">'+T('בוחרים מוצר וכמות — ומקבלים כמה זה יוצא בכל סופר, לפי המחיר לק״ג של הרשתות.','Pick a product and amount — see the price at every store.')+'</p>'+
    '<label class="il" for="wcName">'+T('מוצר','Product')+'</label><input id="wcName" list="wcNames" maxlength="60" autocomplete="off" value="'+esc(pre.name||'')+'" placeholder="'+T('למשל עגבניות, מלפפון, חזה עוף','e.g. tomatoes, cucumber')+'"><datalist id="wcNames">'+Object.keys(WEIGH).concat(['בשר טחון','אנטריקוט','שניצל']).map(n=>'<option value="'+esc(n)+'">').join('')+'</datalist>'+
    '<div class="wg93g"><div><label class="il" for="wcN">'+T('כמה','Amount')+'</label><div class="wg93step"><button type="button" data-wcs="-1" aria-label="'+T('פחות','Less')+'">−</button><input id="wcN" inputmode="decimal" value="'+esc(String(pre.n||1))+'"><button type="button" data-wcs="1" aria-label="'+T('יותר','More')+'">+</button></div></div>'+
    '<div><span class="il">'+T('יחידת מידה','Unit')+'</span><div class="wg93seg" role="radiogroup">'+CALC_UNITS.map(([v,l])=>'<button type="button" role="radio" data-wcu="'+v+'" aria-checked="'+((pre.u||'kg')===v)+'" class="'+((pre.u||'kg')===v?'on':'')+'">'+l+'</button>').join('')+'</div></div></div>'+
    '<p id="wcEst" class="wg93hint" aria-live="polite"></p>'+
    '<label class="il" for="wcCity">'+T('עיר','City')+'</label><input id="wcCity" maxlength="40" value="'+esc(city)+'">'+
    '<button id="wcGo" class="wg93btn">🧮 '+T('חישוב','Calculate')+'</button><div id="wcRes" aria-live="polite"></div></div>');
  let unit=pre.u||'kg';
  const q=()=>{const n=parseFloat(String(b.querySelector('#wcN').value).replace(',','.'))||0;return {n,name:b.querySelector('#wcName').value.trim()};};
  const kgOf=()=>{const {n,name}=q();if(!(n>0)||!name)return null;if(unit==='kg')return {kg:n};if(unit==='g')return {kg:n/1000};const k=weighKey(name),ug=k&&unitGrams(k);return ug?{kg:n*ug.g/1000,units:n,g:ug.g,learnedN:ug.n,k}:{noUnit:true};};
  const est=()=>{const w=kgOf(),el=b.querySelector('#wcEst');if(!w){el.innerHTML='';return;}
    el.innerHTML=w.noUnit?'⚠️ '+T('למוצר הזה אין עדיין משקל ממוצע ליחידה — בחרו ק״ג או גרם','No average piece weight yet — choose kg or grams'):(w.units?'⚖️ '+w.units+' '+T('יח׳','pcs')+' × ~'+w.g+' '+T('גרם','g')+' ≈ <b>'+fmtKg(w.kg)+'</b> '+(w.learnedN?'('+T('נלמד מ-'+w.learnedN+' דיווחים','from '+w.learnedN+' reports')+')':'('+T('הערכה','estimate')+')'):'');};
  b.oninput=()=>{if(b.querySelector('#wcEst'))est();};
  b.onclick=async e=>{if(!b.querySelector('#wcGo'))return;const u=e.target.closest('[data-wcu]');
    if(u){unit=u.dataset.wcu;b.querySelectorAll('[data-wcu]').forEach(x=>{const on=x===u;x.classList.toggle('on',on);x.setAttribute('aria-checked',on);});const inp=b.querySelector('#wcN');const v=parseFloat(inp.value)||0;
      if(unit==='g'&&v<50)inp.value='500';if(unit!=='g'&&v>=50)inp.value='1';est();return;}
    const s=e.target.closest('[data-wcs]');if(s){const inp=b.querySelector('#wcN');const st=unit==='g'?100:unit==='kg'?0.5:1;let v=Math.round(((parseFloat(String(inp.value).replace(',','.'))||0)+(+s.dataset.wcs)*st)*100)/100;if(v<st)v=st;inp.value=v;est();return;}
    if(e.target.closest('#wcAdd')){const {n,name}=q();addItem(name,unit==='u'?(n===1?'':String(n)):(n+' '+(unit==='kg'?'ק״ג':'גרם')));return;}
    if(!e.target.closest('#wcGo'))return;
    const {name}=q(),w=kgOf(),res=b.querySelector('#wcRes'),c=b.querySelector('#wcCity').value.trim();
    if(!name){flash(T('איזה מוצר? 🙂','Which product? 🙂'));return;}if(!w||w.noUnit){est();flash(T('בחרו כמות בק״ג או בגרם','Pick an amount in kg or grams'));return;}if(!c){flash(T('באיזו עיר?','Which city?'));return;}
    info[norm(name)]={units:w.units,k:weighKey(name)||norm(name)};
    res.innerHTML='<p class="muted-note">'+T('מחשבת... 🧮','Calculating... 🧮')+'</p>';let d;
    try{d=await priceApi('/compare',{items:name.replace(/[|*\n#]/g,' ')+kgParam(w.kg),city:c,limit:40,exclude:srvHidden().join(',')});}catch(x){res.innerHTML='<p class="muted-note">⚠️ '+esc(x.message||'')+'</p>';return;}
    const cur=myCurrency(),MED=['🥇','🥈','🥉'];
    const st=(d.stores||[]).filter(s=>s.found&&s.lines[0]&&s.lines[0].kg&&!srvHidden().includes(s.chain)).sort((a,b2)=>a.total-b2.total).slice(0,15);
    if(!st.length){res.innerHTML='<p class="muted-note">🤷 '+T('לא נמצא מחיר לק״ג למוצר הזה ב'+c+'. נסו שם אחר (למשל "עגבניות" ולא "עגבניות טריות").','No per-kg price found here. Try another name.')+'</p>';return;}
    const save=st.length>1?st[st.length-1].total-st[0].total:0;
    res.innerHTML='<div class="wg93sum">'+(save>0.5?'💡 '+T('ההפרש בין הזול ליקר: ','Cheapest vs priciest: ')+'<b>'+fmtPrice(save,cur)+'</b>':'')+'</div>'+
      st.map((s,i)=>{const l=s.lines[0];return '<div class="wg93st"><span class="wg93rk">'+(MED[i]||(i+1))+'</span><span class="wg93nm"><b>'+(s.online?'🌐 ':'')+esc(s.chain_name)+'</b><small>'+esc(s.online?T('הזמנה באתר','Online order'):placeTxt(s))+'</small><small>'+esc(l.name)+(l.deal?' · 🔥 '+esc(l.deal.text||''):'')+'</small>'+window.weighLine(l,s)+'</span><b class="wg93tot">'+fmtPrice(l.cost,cur)+'</b></div>';}).join('')+
      '<p class="wg93note">'+T('לפי קבצי שקיפות המחירים של הרשתות. משקל ליחידה הוא הערכה — המחיר הקובע הוא בקופה.','From the chains\' official price files. Piece weight is an estimate — the checkout price is what counts.')+'</p>'+
      '<div class="wg93acts"><button type="button" class="mini" id="wcAdd">➕ '+T('להוסיף לרשימה','Add to list')+'</button><button type="button" class="mini" data-wgcom="'+esc(weighKey(name)||norm(name))+'">👥 '+T('מה אנשים שילמו','What people paid')+'</button></div>';
    window.weighAfter(res);};
  est();
}
window.openWeighCalc=openCalc;
/* כרטיס בלשונית "מחירים", מתחת ל"הסל הזול" */
function calcCard(pane){if(!pane||pane.querySelector('[data-wg93]')||!(typeof srvShown==='function'&&srvShown()))return;
  const h='<button type="button" class="wg93card" data-wg93="1"><span class="wg93ci" aria-hidden="true">⚖️</span><span class="wg93ct"><b>'+T('כמה יעלו הפירות, הירקות והבשר?','How much will produce & meat cost?')+'</b><small>'+T('לפי ק״ג, גרם או יחידות — בכל סופר בעיר','By kg, grams or pieces — at every store in town')+'</small></span><span class="wg93ca" aria-hidden="true">‹</span></button>';
  const sal=pane.querySelector('[data-sal26]');if(sal)sal.insertAdjacentHTML('afterend',h);else pane.insertAdjacentHTML('afterbegin',h);}
{const _rp=renderPrices;renderPrices=function(){const r=_rp.apply(this,arguments);try{calcCard(document.getElementById('panePrices'));}catch(e){}return r;};}
document.addEventListener('click',e=>{if(e.target.closest('[data-wg93]'))openCalc();});

/* ---------- 🧾 מקבלה: שורות בק״ג → דיווח "כמה יצא בקופה" (רק כשבוחרים לפרסם מחירים) ---------- */
const _wgConfirm=confirmUpload;
confirmUpload=async function(){let reps=[];
  try{const pub=$w('#urPub');if(upMode==='receipt'&&pub&&pub.checked&&sb&&authUser&&upResult&&upResult.receipt){
    const its=upResult.receipt.items||[],store=(($w('#urStore')||{}).value||'').trim().slice(0,40),branch=(($w('#urBranch')||{}).value||'').trim().slice(0,120);
    const listUnits={};/* ברשימה היה "3 מלפפונים" (יחידות, בלי ק״ג) — לומדים מזה כמה שוקל מלפפון */
    (curList().items||[]).forEach(i=>{const k=weighKey(i.n),p=qtyParts(i.q);if(k&&p&&UU.test(p.u)&&p.n>=1&&p.n<=200&&Number.isInteger(p.n))listUnits[k]=p.n;});
    document.querySelectorAll('#upOut [data-ur]').forEach(r=>{const g=f=>{const x=r.querySelector('[data-f='+f+']');return x?(x.type==='checkbox'?x.checked:x.value.trim()):'';};
      const it=its[+r.dataset.ur]||{};if(!g('on'))return;const name=g('name')||it.name||'';const k=weighKey(name);
      const kg=parseFloat(String(g('qty')).replace(',','.')),price=parseFloat(String(g('price')).replace(/[^\d.]/g,''));
      const isKg=it.unit==='ק״ג'||(kg>0&&kg%1!==0);if(!k||!isKg||!(kg>0&&kg<=50)||!(price>0))return;
      reps.push({p_product:name.slice(0,60),p_key:k,p_chain:store,p_branch:branch,p_kg:Math.round(kg*1000)/1000,p_units:listUnits[k]||null,p_paid:Math.round(kg*price*100)/100,p_est:null,p_source:'receipt'});});
    if(!store)reps=[];}}catch(e){reps=[];}
  const r=await _wgConfirm.apply(this,arguments);
  if(reps.length){let n=0;for(const p of reps.slice(0,20)){try{const {data,error}=await sb.rpc('weigh_add',p);if(!error&&data&&data.id)n++;}catch(e){}}
    if(n)setTimeout(()=>flash('⚖️ '+T(n+' מוצרים במשקל נוספו ל"כמה יצא בקופה" — תודה!',n+' weighed items shared — thanks!')),1800);}
  return r;};
/* ---------- 🛡️ בק אופיס: ⚖️ כמה יצא בקופה — מי פרסם, מי אישר / תיקן, ומה חשוד ---------- */
window.boReady&&window.boReady(()=>{
  const nav=$w('#boNav');if(nav&&!nav.querySelector('[data-s="weigh"]')){const after=nav.querySelector('[data-s="sal"]')||nav.querySelector('[data-s="prices"]');const b=document.createElement('button');b.dataset.s='weigh';b.textContent='⚖️ כמה יצא בקופה';if(after)after.after(b);else nav.appendChild(b);}
  window.boView&&window.boView('weigh',async function(){const m=$w('#boMain');let days=14,onlyBad=false,who='',q='',rows=[],err='';
    const when=t=>new Date(t).toLocaleString('he-IL',{timeZone:'Asia/Jerusalem',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
    const VT={match:'✅ תואם',close:'🤏 קרוב',off:'❌ לא נכון'};
    /* למה כדאי לבדוק: הפרש גדול מהחישוב של האתר, רוב המצביעים אמרו "לא נכון", הרבה דיווחים מאותו אדם ביום, מחיר לק״ג קיצוני */
    const flags=r=>{const f=[],v=r.votes||[],off=v.filter(x=>x.vote==='off').length;const d=r.est?Math.round((r.paid-r.est)/r.est*100):null;
      if(d!==null&&Math.abs(d)>15)f.push('הפרש '+(d>0?'+':'')+d+'% מהאתר');if(off&&off>v.length-off)f.push('רוב אמרו "לא נכון"');
      if(r.user_reports_day>=15)f.push(r.user_reports_day+' דיווחים ביום');if(r.per_kg>300||r.per_kg<1)f.push('מחיר לק״ג חריג');if(r.units&&(r.kg*1000/r.units<10||r.kg*1000/r.units>8000))f.push('משקל ליחידה חריג');return f;};
    async function load(){const {data,error}=await sb.rpc('admin_weigh_list',{p_days:days});rows=data||[];err=error?error.message+(/admin_weigh_list/.test(error.message)?' — צריך להריץ את קוד ה-SQL של המסך הזה (supabase/schema.sql)':''):'';draw();}
    function draw(){const nq=norm(q);const list=rows.filter(r=>(!onlyBad||flags(r).length)&&(!who||r.user_id===who||(r.votes||[]).some(v=>v.user_id===who))&&(!nq||norm(r.product+' '+r.chain+' '+r.branch+' '+(r.user_name||'')).includes(nq)));
      const people=new Set(rows.map(r=>r.user_id)),votes=rows.reduce((a,r)=>a+(r.votes||[]).length,0),bad=rows.filter(r=>flags(r).length).length;
      m.innerHTML='<div class="card"><h2>⚖️ כמה יצא בקופה — דיווחים ואישורים</h2><p class="muted">כל מה שאנשים פרסמו על פירות, ירקות ובשר במשקל, ומי אישר או תיקן. באתר עצמו השמות לא מוצגים — רק כאן לצוות.</p>'+
        '<div class="row"><label>תקופה: <select id="wgDays" style="width:auto">'+[7,14,30,90,365].map(n=>'<option value="'+n+'"'+(n===days?' selected':'')+'>'+n+' ימים</option>').join('')+'</select></label> '+
        '<label><input type="checkbox" id="wgBad" style="width:auto"'+(onlyBad?' checked':'')+'> רק מה שכדאי לבדוק</label> <input id="wgQ" placeholder="חיפוש מוצר, רשת או שם" value="'+esc(q)+'" style="max-width:240px">'+
        (who?' <button class="btn sec" id="wgAll">✕ כל המשתמשים</button>':'')+'</div>'+
        '<p>'+rows.length+' דיווחים · '+people.size+' אנשים · '+votes+' אישורים ותיקונים · <b>'+bad+'</b> כדאי לבדוק</p>'+
        (err?'<p class="muted">⚠️ '+esc(err)+'</p>':'')+
        '<div class="tw" tabindex="0" role="region" aria-label="דיווחים"><table><thead><tr><th>מתי</th><th>מי פרסם</th><th>מוצר וחנות</th><th>משקל</th><th>שולם</th><th>לק״ג</th><th>מי הגיב</th><th>לבדוק</th><th></th></tr></thead><tbody>'+
        (list.map(r=>{const f=flags(r);return '<tr'+(f.length?' style="background:rgba(176,120,0,.08)"':'')+'><td>'+when(r.created_at)+(r.source==='receipt'?'<br><span class="pill">🧾 מקבלה</span>':'')+'</td>'+
          '<td><a href="#" data-wgwho="'+esc(r.user_id)+'">'+esc(r.user_name||'משתמש')+'</a></td><td><b>'+esc(r.product)+'</b><br><small class="muted">'+esc(r.chain)+(r.branch?' · '+esc(r.branch):'')+'</small></td>'+
          '<td>'+fmtKg(Number(r.kg))+(r.units?'<br><small class="muted">'+r.units+' יח׳ · ~'+Math.round(r.kg*1000/r.units)+' גרם ליח׳</small>':'')+'</td><td>'+fmtPrice(r.paid,'ILS')+(r.est?'<br><small class="muted">האתר: '+fmtPrice(r.est,'ILS')+'</small>':'')+'</td><td>'+fmtPrice(r.per_kg,'ILS')+'</td>'+
          '<td>'+((r.votes||[]).map(v=>'<div><a href="#" data-wgwho="'+esc(v.user_id)+'">'+esc(v.name||'משתמש')+'</a> '+VT[v.vote]+(v.fix?' ('+fmtPrice(v.fix,'ILS')+' לק״ג)':'')+'</div>').join('')||'<small class="muted">עוד אין</small>')+'</td>'+
          '<td>'+(f.map(x=>'<span class="pill">⚠️ '+esc(x)+'</span>').join(' ')||'<small class="muted">—</small>')+'</td><td><button class="btn sec" data-wgdel="'+esc(r.id)+'" aria-label="מחיקת הדיווח">🗑️</button></td></tr>';}).join('')||'<tr><td colspan="9" class="muted">אין דיווחים'+(onlyBad||who||q?' שמתאימים לסינון':' בתקופה הזו')+'</td></tr>')+
        '</tbody></table></div></div>';}
    m.onchange=e=>{if(e.target.id==='wgDays'){days=+e.target.value;load();}if(e.target.id==='wgBad'){onlyBad=e.target.checked;draw();}};
    m.oninput=e=>{if(e.target.id==='wgQ'){q=e.target.value;clearTimeout(m._wgT);m._wgT=setTimeout(()=>{draw();const i=$w('#wgQ');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length);}},250);}};
    m.onclick=async e=>{const w=e.target.closest('[data-wgwho]');if(w){e.preventDefault();who=w.dataset.wgwho;draw();return;}if(e.target.closest('#wgAll')){who='';draw();return;}
      const d=e.target.closest('[data-wgdel]');if(d){if(!(await uiConfirm('למחוק את הדיווח? הוא ייעלם גם מהאתר.')))return;const {error}=await sb.rpc('admin_weigh_delete',{p_id:d.dataset.wgdel});if(error){flash('⚠️ '+error.message);return;}flash('🗑️ נמחק');load();}};
    m.innerHTML='<p class="muted">⏳ טוען...</p>';load();});
});

/* ⚖️ דצמבר 2026: מוצרים שנכנסו לפני התיקון בשם כמו "קילו מלפפון" / "חצי קילו עגבניות" (בלי מחיר) — מתקנים פעם אחת לשם המוצר + כמות במשקל */
function fixWeighNames(){try{if(typeof state==='undefined'||!state||!Array.isArray(state.lists)||typeof parseItems!=='function')return;let n=0;
  const RX=/(^|\s)(קילו|קילוגרם|ק״ג|קג|גרם)(\s|$)/;
  state.lists.forEach(l=>(l.items||[]).forEach(i=>{if(i.done||!RX.test(norm(i.n)))return;if(i.q&&!/^1$/.test(String(i.q).trim()))return;
    const p=parseItems(i.n);if(p.length!==1||!p[0].qty||!p[0].name||p[0].name===i.n)return;if(l.items.some(x=>x!==i&&!x.done&&x.n===p[0].name))return;
    i.n=p[0].name;i.q=p[0].qty;i.ts=Date.now();try{i.c=resolveCat(i.n);i.e=emojiOf(i.n);}catch(e){}n++;}));
  if(n){save();render();}}catch(e){}}
window.fixWeighNames=fixWeighNames;fixWeighNames();setTimeout(fixWeighNames,8000);
})();
