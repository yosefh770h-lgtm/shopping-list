/* ================= 🛡️ חומת הגנה ובוטים (בק אופיס ← 🛡️ בוטים ואבטחה) =================
   מה רואים כאן: האם חומת ההגנה בשרת פעילה, עומס וחיבורים בשעות האחרונות, כל חסימה וכל ניסיון פריצה (security_events),
   חסימות במסד (rate_blocks), ומכאן משחררים, חוסמים לתמיד, מוסיפים כתובת מותרת (נטפרי) ומשנים את הספים.
   השומר בשרת (collector/yam/shield.py) קורא את ההגדרות (site_config 'shield') כל 20 שניות. */
(function(){
if(!window.boView)return;
const $s=s=>document.querySelector(s);
const num=n=>(+n||0).toLocaleString('he-IL');
const when=d=>{try{return new Date(d).toLocaleString('he-IL',{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});}catch(e){return '';}};
const ago=d=>{const m=Math.floor((Date.now()-new Date(d).getTime())/60000);return m<1?'עכשיו':m<60?'לפני '+m+' דק׳':m<1440?'לפני '+Math.floor(m/60)+' שע׳':'לפני '+Math.floor(m/1440)+' ימים';};
const KIND={flood:['🛡️','הצפה נחסמה','יותר מדי חיבורים בבת אחת מכתובת אחת'],ddos:['🚨','התקפת עומס (DDoS)','קפיצה חדה בחיבורים מהרבה כתובות — ההגנה הוחמרה ל-15 דקות'],
  probe:['🚨','ניסיון פריצה','חיפש קבצים רגישים או כלי ניהול שאין אצלנו (למשל ‎/.env, wp-login)'],direct:['⚡','פנייה ישירה לשרת','פנה ל-server.yamshopping.com ולא דרך האתר — נחסם'],
  ssh:['🔑','ניחוש סיסמה לשרת','ניסיונות כניסה כושלים ל-SSH'],db_rate:['🗄️','הצפת בקשות למסד','יותר מדי בקשות כתיבה בדקה ל-Supabase'],
  load:['🔥','עומס גבוה על השרת',''],down:['🔴','האתר לא ענה',''],up:['🟢','האתר חזר',''],unblock:['✅','שוחרר ע״י מנהל',''],reblock:['🔒','נחסם שוב ע״י מנהל',''],perm:['⛔','נחסם לתמיד אוטומטית','חזר שוב ושוב — עבר לבד לרשימת "מי חסמתי"'],
  lock:['🚧','האתר נסגר (שיפוצים)',''],unlock:['✅','האתר נפתח',''],tamper:['🚨','חשד לפריצה','קבצים בשרת השתנו בלי GitHub'],role_change:['👤','שינוי בהרשאות',''],sys_change:['⚠️','שינוי בהגדרות השרת','']};
const ALERTS=[['flood','הצפה שנחסמה'],['ddos','התקפת עומס'],['probe','ניסיון פריצה'],['down','האתר לא עונה / חזר'],['load','עומס גבוה'],['db_rate','חסימה במסד'],['direct','פנייה ישירה לשרת'],['ssh','ניחוש סיסמה ל-SSH']];
const ALERT_DEF={flood:1,ddos:1,probe:1,down:1,up:1,load:1,db_rate:1};
const DEF={rate:40,burst:200,conns:300,block_min:10,shared_mult:10,probe_hours:24,direct_min:60,ssh_max:10,repeat_perm:3,db_user_per_min:600,db_ip_per_min:600,db_block_min:10};
const validIp=x=>/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(x)||/^[0-9a-f:]{3,39}(\/\d{1,3})?$/i.test(x);
const flag=cc=>/^[A-Z]{2}$/.test(cc||'')?String.fromCodePoint(...[...cc].map(c=>0x1F1E6+c.charCodeAt(0)-65))+' ':'';
/* האם הכתובת נמצאת בתוך כתובת/טווח (1.2.3.0/24). IPv6 — רק התאמה מדויקת */
const v4n=ip=>{const p=String(ip).split('.');return p.length===4&&p.every(x=>/^\d{1,3}$/.test(x)&&+x<256)?p.reduce((a,x)=>a*256+(+x),0):null;};
const inNet=(ip,cidr)=>{const [base,len]=String(cidr||'').split('/');if(!len)return ip===base;const a=v4n(ip),b=v4n(base),l=+len;if(a===null||b===null||!(l>=0&&l<=32))return ip===cidr;
  const sz=2**(32-l);return Math.floor(a/sz)===Math.floor(b/sz);};
const findIn=(arr,ip)=>(arr||[]).find(x=>x&&inNet(ip,x.ip));
const geoTxt=g=>{g=g||{};const p=[g.city,g.country].filter(Boolean).join(', ');return (p?flag(g.country_code)+p:'')+(g.org?' · '+g.org:'')+(g.hosting?' · ☁️ שרת/VPN':'');};
async function getCfg(key){const {data}=await sb.from('site_config').select('value').eq('key',key).maybeSingle();return (data&&data.value)||{};}
async function saveCfg(key,patch,msg){const cur=await getCfg(key);const v=Object.assign({},cur,patch);
  const {error}=await sb.from('site_config').upsert({key,value:v,updated_at:new Date().toISOString()});if(error){flash('⚠️ '+error.message);return null;}if(msg)flash(msg);return v;}

/* פס "ביטול" למטה אחרי שחרור / התרה — 30 שניות לחזור אחורה אם לחצו בטעות */
function undoBar(msg,undo){let u=document.getElementById('shUndo');if(u){clearTimeout(u._t);u.remove();}
  u=document.createElement('div');u.id='shUndo';u.setAttribute('role','status');u.innerHTML='<span></span><button type="button">↩️ ביטול</button><button type="button" class="x" aria-label="סגירה">✕</button>';
  u.firstChild.textContent=msg;const close=()=>{clearTimeout(u._t);u.remove();};
  u.children[1].onclick=async()=>{close();await undo();};u.children[2].onclick=close;u._t=setTimeout(close,30e3);document.body.appendChild(u);}

if(!document.getElementById('shCss')){const st=document.createElement('style');st.id='shCss';st.textContent=
  '#shMain .pstiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin:6px 0}'+
  '#shMain .pstile{border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}'+
  '#shMain .pstile b{font-size:22px;color:var(--hdr2,var(--text))}#shMain .pstile small{color:var(--muted);font-size:12px}'+
  '#shMain .pstile.hot{border-color:#d64545;background:rgba(214,69,69,.08)}#shMain .pstile.ok{border-color:#2e9d6a}'+
  '#shMain .shpill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:13px;font-weight:600;vertical-align:middle}'+
  '#shMain .shpill.on{background:#d8f0e3;color:#0b5a3c}#shMain .shpill.off{background:#fbe3e3;color:#8a1c1c}#shMain .shpill.wait{background:#fff3cd;color:#7a5600}'+
  '#shMain .shchart{width:100%;height:120px;display:block}#shMain .shchart .a{fill:var(--hdr,#2e7d5b);opacity:.75}#shMain .shchart .d{fill:#d64545}'+
  '#shMain .shlegend{font-size:12px;color:var(--muted);display:flex;gap:14px;flex-wrap:wrap}#shMain .shlegend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-inline-end:4px;vertical-align:middle}'+
  '#shMain .shchip{display:inline-block;border-radius:999px;padding:1px 8px;margin:1px 2px;font-size:12px;background:var(--line,#eee);white-space:nowrap}'+
  '#shMain .shchip.shbad{background:#fbe3e3;color:#8a1c1c;font-weight:600}#shMain .shchip.shok{background:#d8f0e3;color:#0b5a3c;font-weight:600}'+
  '#shMain [role=tab] .shchip{background:rgba(255,255,255,.25);color:inherit}#shMain details summary{cursor:pointer;color:var(--muted)}'+
  '#shMain .shgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:8px 16px}#shMain .shgrid label{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:14px}'+
  '#shMain .shgrid input[type=checkbox]{width:auto;flex:0 0 auto;margin:0}#shMain .shgrid label span{flex:1}#shMain .shgrid input[type=number]{max-width:90px}#shMain td .btn{padding:4px 8px;font-size:12px;margin:1px}'+
  '@media (max-width:640px){#shMain .tw{overflow:visible}#shMain table,#shMain tbody,#shMain tr,#shMain td{display:block;width:auto}#shMain thead{display:none}'+
  '#shMain tr{border:1px solid var(--line);border-radius:12px;padding:8px 10px;margin:8px 0}#shMain td{border:0;padding:2px 0;text-align:right!important;white-space:normal!important}#shMain td[data-l]:not([data-l=""])::before{content:attr(data-l) ": ";color:var(--muted);font-size:12px}}'+
  '#shUndo{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;width:max-content;gap:10px;align-items:center;max-width:calc(100vw - 32px);'+
  'background:#1f2a37;color:#fff;border-radius:12px;padding:10px 14px;box-shadow:0 6px 24px rgba(0,0,0,.3);font-size:15px}'+
  '#shUndo span{flex:1;min-width:0}#shUndo button{white-space:nowrap;flex:0 0 auto;border:0;border-radius:8px;padding:6px 12px;font:inherit;font-weight:700;cursor:pointer;background:#fff;color:#1f2a37}#shUndo button.x{background:transparent;color:#fff;padding:6px}'+
  '#shMain [dir=ltr],#shMain td{overflow-wrap:anywhere}#shMain .card{min-width:0}'+
  '#shMain pre{direction:ltr;text-align:left;white-space:pre-wrap;word-break:break-all;background:var(--bg2,rgba(0,0,0,.05));padding:8px;border-radius:8px;font-size:12px;user-select:all}';
  document.head.appendChild(st);}

/* גרף עמודות קטן: חיבורים חדשים בדקה (ירוק) ומה שנחסם (אדום), לפי השעות האחרונות */
function chart(rows,hours){if(!rows.length)return '<p class="muted">אין עדיין מדידות.</p>';
  const W=600,H=120,now=Date.now(),from=now-hours*3600e3,bins=Math.min(120,hours*12),bw=W/bins;const a=new Array(bins).fill(0),d=new Array(bins).fill(0);
  rows.forEach(r=>{const t=new Date(r.at).getTime();if(t<from)return;const i=Math.min(bins-1,Math.floor((t-from)/(now-from)*bins));a[i]+=(r.data.new|0);d[i]+=(r.data.drop|0)+(r.data.flood|0);});
  const mx=Math.max(1,...a,...d);let s='';
  for(let i=0;i<bins;i++){const ha=a[i]/mx*(H-4),hd=d[i]/mx*(H-4);
    if(ha)s+='<rect class="a" x="'+(i*bw+.5).toFixed(1)+'" y="'+(H-ha).toFixed(1)+'" width="'+Math.max(1,bw-1).toFixed(1)+'" height="'+ha.toFixed(1)+'"/>';
    if(hd)s+='<rect class="d" x="'+(i*bw+.5).toFixed(1)+'" y="'+(H-hd).toFixed(1)+'" width="'+Math.max(1,bw-1).toFixed(1)+'" height="'+hd.toFixed(1)+'"/>';}
  return '<svg class="shchart" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" role="img" aria-label="חיבורים חדשים ונחסמים ב-'+hours+' השעות האחרונות">'+s+'</svg>'+
    '<div class="shlegend"><span><i style="background:var(--hdr,#2e7d5b)"></i>חיבורים חדשים</span><span><i style="background:#d64545"></i>נחסמו</span><span>שיא: '+num(mx)+' ב-'+Math.round(hours*60/bins)+' דקות</span><span style="margin-inline-start:auto">'+hours+' שעות אחורה ← עכשיו</span></div>';}

window.boView('shield',async function(){const m=$s('#boMain');if(!m)return;
  if(!(typeof isAdmin==='function'&&isAdmin())){m.innerHTML='<div class="card">⛔ רק למנהל</div>';return;}
  try{localStorage.setItem('shSeen',new Date().toISOString());}catch(e){}const bdg=$s('#boShN');if(bdg)bdg.hidden=true;
  let hours=+(sessionStorage.getItem('shHours')||6)||6;
  const since=new Date(Date.now()-7*864e5).toISOString();
  const [ev,ld,rb,cf,sec]=await Promise.all([
    sb.from('security_events').select('*').gte('at',since).order('at',{ascending:false}).limit(400),
    sb.from('shield_load').select('at,data').gte('at',new Date(Date.now()-24*3600e3).toISOString()).order('at',{ascending:true}).limit(1500),
    sb.from('rate_blocks').select('*').gt('until',new Date().toISOString()).order('at',{ascending:false}).limit(200),
    getCfg('shield'),getCfg('security')]);
  if(ev.error){m.innerHTML='<div class="card"><h2>🛡️ חומת הגנה ובוטים</h2><p>⚠️ צריך להריץ את קוד ה-SQL המעודכן (⚙️ הגדרה ראשונית ← שלב 1).</p><p class="muted">'+esc(ev.error.message)+'</p></div>';return;}
  const events=ev.data||[],load=ld.data||[],dblocks=rb.data||[];const c=Object.assign({},DEF,cf||{});
  const last=load[load.length-1],alive=last&&Date.now()-new Date(last.at).getTime()<4*60e3,L=(last&&last.data)||{};
  const day=events.filter(e=>Date.now()-new Date(e.at).getTime()<864e5),cnt=k=>day.filter(e=>e.kind===k).length;
  const hourRows=load.filter(r=>Date.now()-new Date(r.at).getTime()<3600e3);const sum=k=>hourRows.reduce((a,r)=>a+(+r.data[k]||0),0);
  const serverOn=c.on!==false,dbOn=c.db_off!==true;const al=Object.assign({},ALERT_DEF,c.alerts||{});
  const pill=alive&&serverOn?'<span class="shpill on">✅ פעילה</span>':!serverOn?'<span class="shpill off">⏸️ כבויה</span>':load.length?'<span class="shpill off">⚠️ לא מדווחת כבר '+ago(last.at)+'</span>':'<span class="shpill wait">⏳ עוד לא הותקנה בשרת</span>';
  const attack=alive&&L.attack;const loadPct=L.cores?Math.round(100*L.load1/L.cores):0;
  const tile=(n,l,sub,cls)=>'<div class="pstile'+(cls?' '+cls:'')+'"><b>'+n+'</b><span>'+l+'</span>'+(sub?'<small>'+sub+'</small>':'')+'</div>';
  let h='<div id="shMain">';
  h+='<div class="card"><h2>🛡️ חומת ההגנה בשרת '+pill+(attack?' <span class="shpill off">🚨 מצב התקפה</span>':'')+'</h2>'+
    '<p class="muted">עוצרת בתוך השרת, מיד: כתובת שפותחת יותר מ-'+num(c.rate)+' חיבורים בשנייה (או '+num(c.burst)+' בבת אחת) נחסמת ל-'+num(c.block_min)+' דקות. כשמגיעה קפיצה חדה מהרבה כתובות (DDoS), ההגנה מוחמרת לבד ל-15 דקות. גוגל, בינג, השרת שלנו והכתובות המותרות לא נחסמים, וכתובות משותפות כמו נטפרי מקבלות סף גבוה פי '+num(c.shared_mult)+'. על כל אירוע נשלחת התראה מיידית לטלפון ולתוסף.</p>'+
    '<div class="pstiles">'+
    tile(alive?(L.up===false?'🔴 לא':'🟢 כן'):'—','האתר עונה',alive?'נבדק '+ago(last.at):'',alive&&L.up===false?'hot':'')+
    tile(num(sum('new')),'חיבורים בשעה האחרונה',alive?num(L.est)+' פתוחים עכשיו':'')+
    tile(num(L.blocked||0),'כתובות חסומות עכשיו',num(sum('drop')+sum('flood'))+' בקשות נחסמו בשעה',(L.blocked|0)>0?'hot':'')+
    tile(alive?loadPct+'%':'—','עומס על המעבד',alive?'זיכרון '+(L.mem|0)+'%':'',loadPct>200?'hot':'')+
    tile(num(cnt('flood')+cnt('ddos')),'הצפות שנחסמו',cnt('ddos')?'🚨 '+cnt('ddos')+' התקפות עומס':'ב-24 שעות',cnt('ddos')?'hot':'')+
    tile(num(cnt('probe')+cnt('ssh')),'ניסיונות פריצה',num(cnt('direct'))+' פניות ישירות לשרת · 24 שעות',cnt('probe')?'hot':'')+
    tile(num(cnt('db_rate')),'חסימות במסד',dbOn?'ב-24 שעות':'⏸️ ההגבלה במסד כבויה')+'</div>'+
    '<div class="row" style="gap:6px;margin:8px 0 2px;flex-wrap:wrap">'+[1,6,24].map(x=>'<button class="btn'+(x===hours?'':' sec')+'" data-shh="'+x+'">'+(x===1?'שעה':x===24?'יממה':x+' שעות')+'</button>').join('')+'</div>'+
    '<div id="shChart">'+chart(load,hours)+'</div></div>';
  h+='<!--shLists-->';
  if(!alive)h+='<div class="card"><h2>⚙️ התקנה בשרת (פעם אחת)</h2><p>חומת ההגנה רצה בשרת באורקל. כדי להפעיל אותה, פותחים טרמינל לשרת (כמו בהתקנה של האוסף) ומדביקים:</p>'+
    '<pre>sudo bash /opt/yamshopping/repo/collector/bin/shield-install.sh</pre><p class="muted">הקוד מגיע לשרת לבד תוך שעה מהמיזוג. ההתקנה לא נוגעת ב-Caddyfile ולא ב-SSH. אחרי דקה המסך הזה יתחיל להתמלא. הסרה: אותה פקודה עם <span dir="ltr">--remove</span>. כיבוי מיידי: הכפתור למטה.</p></div>';
  /* --- יומן --- */
  const attackers=new Set(events.filter(e=>['ssh','probe','direct','perm'].includes(e.kind)).map(e=>e.ip));
  const actions=e=>{if(!e.ip)return '';const perm=findIn(c.blocked,e.ip),ok=findIn(c.allow,e.ip),g=(e.detail&&e.detail.geo)||{};
    if(perm)return '<span class="shchip shbad" title="'+esc(perm.note||'')+'">🚫 חסום לתמיד'+(perm.ip!==e.ip?' (טווח '+esc(perm.ip)+')':'')+'</span>';
    if(ok)return '<span class="shchip shok">🤝 מותר תמיד</span>';
    let b='';const live=['flood','probe','direct','ssh'].includes(e.kind)&&Date.now()-new Date(e.at).getTime()<((e.detail&&e.detail.min)||10)*60e3;
    if(live)b+='<button class="btn sec" data-shun="'+esc(e.ip)+'">✅ שחרור</button>';
    if(e.kind==='db_rate')b+='<button class="btn sec" data-shdb="'+esc(e.ip)+'">✅ שחרור במסד</button>';
    if(e.kind==='unblock'&&Date.now()-new Date(e.at).getTime()<864e5)b+='<button class="btn" data-shre="'+esc(e.ip)+'" title="ביטול השחרור: חסימה לשעה, גם לאתר וגם ל-SSH">🔒 לחסום שוב</button>';
    b+='<button class="btn" data-shblock="'+esc(e.ip)+'" data-shev="'+esc(e.id)+'">🚫 חסימה קבועה</button>';
    if(g.hosting&&v4n(e.ip)!==null)b+='<button class="btn" data-shblock="'+esc(e.ip.replace(/\.\d+$/,'.0/24'))+'" data-shev="'+esc(e.id)+'" title="כל 256 הכתובות של אותה חברת שרתים — מתאים כשתוקף מחליף כתובות קרובות">🚫 כל הטווח</button>';
    /* "תמיד מותר" רק כשזה הגיוני (הצפה / מסד מכתובת של אנשים, למשל נטפרי) — לא למי שניסה לפרוץ ולא לחברות שרתים, כך שאי אפשר להתיר תוקף בטעות */
    if(['flood','db_rate'].includes(e.kind)&&!g.hosting&&!attackers.has(e.ip))b+='<button class="btn sec" data-shallow="'+esc(e.ip)+'" title="למשל שרת הסינון של נטפרי">🤝 תמיד מותר</button>';return b;};
  const desc=e=>{const d=e.detail||{};const k=KIND[e.kind]||['🛡️',e.kind,''];let t=k[2];
    if(e.kind==='probe'||e.kind==='direct')t=(d.path?'<span dir="ltr">'+esc(d.path)+'</span>':'')+(d.min?' · נחסם '+(d.min>=60?Math.round(d.min/60)+' שע׳':d.min+' דק׳'):d.shared?' · כתובת משותפת — רק הבקשה נחסמה':'');
    else if(e.kind==='flood')t='נחסם ל-'+(d.min||10)+' דקות';
    else if(e.kind==='ddos')t=num(e.n)+' חיבורים בדקה (בדרך כלל '+num(d.base)+') · '+num(d.blocked)+' כתובות נחסמו'+((d.top||[]).length?'<br><small class="muted" dir="ltr">'+esc(d.top.join(', '))+'</small>':'');
    else if(e.kind==='db_rate')t=num(e.n)+' בקשות כתיבה בדקה · חסום '+(d.min||10)+' דק׳'+(d.user?' · <small class="muted">חשבון '+esc(String(d.user).slice(0,8))+'…</small>':'');
    else if(e.kind==='ssh')t=num(e.n)+' כישלונות · חסום ל-SSH '+(d.min||60)+' דק׳';
    else if(e.kind==='load'||e.kind==='down')t=esc(d.why||'');
    else if(['lock','tamper','role_change','sys_change'].includes(e.kind))t=esc(d.reason||d.why||d.what||t);
    if(d.ua)t+='<br><small class="muted" dir="ltr">'+esc(String(d.ua).slice(0,90))+'</small>';return t;};
  const KF=[['','הכל'],['flood','🛡️ הצפות'],['ddos','🚨 DDoS'],['probe','🚨 פריצה'],['direct','⚡ ישירות'],['ssh','🔑 SSH'],['db_rate','🗄️ מסד'],['load','🔥 עומס / נפילה'],['unblock','✅ שחרורים'],['perm','⛔ חסימות קבועות']];
  h+='<div class="card"><h2>📜 מה קרה (7 ימים)</h2><div class="row" style="gap:8px;flex-wrap:wrap"><input id="shQ" placeholder="סינון לפי כתובת" dir="ltr" style="max-width:200px"><select id="shK">'+KF.map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')+'</select></div>'+
    '<div class="tw" tabindex="0" role="region" aria-label="יומן אבטחה"><table><thead><tr><th>מתי</th><th>מה</th><th>כתובת</th><th>פרטים</th><th></th></tr></thead><tbody id="shTb"></tbody></table></div></div>';
  /* --- חסימות במסד --- */
  h+='<div class="card"><h2>🗄️ חסומים עכשיו במסד (Supabase)</h2>'+(dblocks.length?'<div class="tw"><table><thead><tr><th>מי</th><th>עד</th><th>בקשות</th><th></th></tr></thead><tbody>'+
    dblocks.map(b=>'<tr><td dir="ltr" style="text-align:right">'+esc(b.k.startsWith('u:')?'חשבון '+b.k.slice(2,10)+'…':b.ip)+(b.k.startsWith('u:')&&b.ip?'<br><small class="muted">'+esc(b.ip)+'</small>':'')+'</td><td>'+when(b.until)+'</td><td>'+num(b.n)+'</td><td><button class="btn sec" data-shrb="'+esc(b.k)+'">✅ שחרור</button></td></tr>').join('')+
    '</tbody></table></div>':'<p class="muted">אין. ✅</p>')+'<p class="muted" style="font-size:13px">מי שעובר '+num(c.db_user_per_min)+' בקשות כתיבה בדקה (משתמש מחובר — לפי החשבון, אורח — לפי הכתובת) נחסם ל-'+num(c.db_block_min)+' דקות. מנהלים ומפתח השרת לא נחסמים.</p></div>';
  /* --- 📋 מי חסמתי / מי מותר תמיד: טבלה עם ספק, מדינה, מתי, סיבה וביטול --- */
  const geoOf=x=>{if(x.geo&&Object.keys(x.geo).length)return x.geo;const e=events.find(e=>e.ip&&inNet(e.ip,x.ip)&&e.detail&&e.detail.geo);return e?e.detail.geo:null;};
  const hits=x=>events.filter(e=>e.ip&&inNet(e.ip,x.ip)&&['flood','probe','direct','ssh','db_rate'].includes(e.kind)).length;
  const who=x=>x.by==='auto'?'🤖 אוטומטי':x.by==='claude'?'🛠️ לבקשתך':'👤 ידני';
  const mgmt=(arr,kind)=>{arr=(arr||[]).slice().sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')));
    if(!arr.length)return '<p class="muted" style="margin:4px 0">'+(kind==='blocked'?'עוד לא נחסמה אף כתובת לתמיד.':'אין כתובות מותרות ✅ (כתובות שיותר מ-3 חשבונות נכנסים מהן, כמו נטפרי, מזוהות לבד כמשותפות)')+'</p>';
    return '<div class="tw" tabindex="0" role="region" aria-label="'+(kind==='blocked'?'מי חסמתי':'מי מותר תמיד')+'"><table><thead><tr><th>כתובת</th><th>ספק / מדינה</th><th>מתי</th><th>סיבה</th>'+(kind==='blocked'?'<th>נעצרו (7 ימים)</th>':'')+'<th></th></tr></thead><tbody>'+
      arr.map(x=>{const g=geoOf(x),n=hits(x),len=String(x.ip).includes('/')?+String(x.ip).split('/')[1]:0;
        return '<tr><td data-l="כתובת"><bdi dir="ltr"><b>'+esc(x.ip)+'</b></bdi>'+(len&&len<=32&&v4n(String(x.ip).split('/')[0])!==null?' <span class="shchip">טווח · '+(2**(32-len)).toLocaleString('he-IL')+' כתובות</span>':'')+'</td>'+
          '<td data-l="ספק">'+(g?esc(geoTxt(g)):'<span class="muted">לא ידוע</span>')+'</td>'+
          '<td data-l="מתי" style="white-space:nowrap">'+(x.at?when(x.at)+'<br>':'')+'<small class="muted">'+(x.at?ago(x.at)+' · ':'')+who(x)+'</small></td>'+
          '<td data-l="סיבה">'+(x.note?esc(x.note):'<span class="muted">—</span>')+'</td>'+
          (kind==='blocked'?'<td data-l="נעצרו">'+(n?'<b>'+num(n)+'</b> ניסיונות':'<span class="muted">0</span>')+'</td>':'')+
          '<td data-l=""><button class="btn sec" data-sh'+(kind==='blocked'?'bx':'ax')+'="'+esc(x.ip)+'">'+(kind==='blocked'?'↩️ ביטול החסימה':'✕ הסרה מהמותרים')+'</button></td></tr>';}).join('')+'</tbody></table></div>';};
  let tab='blocked';try{if(sessionStorage.getItem('shTab')==='allow')tab='allow';}catch(e){}
  const tabBtn=(k,l,n)=>'<button type="button" role="tab" class="btn'+(tab===k?'':' sec')+'" data-shtab="'+k+'" aria-selected="'+(tab===k)+'">'+l+' <span class="shchip">'+n+'</span></button>';
  h=h.replace('<!--shLists-->',()=>'<div class="card" id="shLists"><h2>📋 מי חסמתי ומי מותר תמיד</h2>'+
    '<div class="row" role="tablist" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">'+tabBtn('blocked','🚫 מי חסמתי',(c.blocked||[]).length)+tabBtn('allow','🤝 מי מותר תמיד',(c.allow||[]).length)+'</div>'+
    '<div data-shpane="blocked"'+(tab==='blocked'?'':' hidden')+'><p class="muted" style="margin:4px 0;font-size:13px">חסומים לגמרי בשרת: האתר, SSH וכל השאר. מי שנחסם '+num(c.repeat_perm)+' פעמים בשבוע על ניחוש סיסמה או ניסיון פריצה נכנס לכאן לבד.</p>'+mgmt(c.blocked,'blocked')+'</div>'+
    '<div data-shpane="allow"'+(tab==='allow'?'':' hidden')+'><p class="muted" style="margin:4px 0;font-size:13px">לא נחסמים אף פעם. רק לכתובות שמכירים, למשל שרת הסינון של נטפרי. גם הכתובות ב-🔐 אבטחה ← "לא מוגבלות" נחשבות.</p>'+mgmt(c.allow,'allow')+'</div>'+
    '<details style="margin-top:8px"><summary>➕ הוספה ידנית</summary><div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px"><input id="shIp" dir="ltr" placeholder="1.2.3.4 או 1.2.3.0/24" aria-label="כתובת" style="max-width:200px"><input id="shNote" placeholder="סיבה (מומלץ)" aria-label="סיבה" style="max-width:220px"><button class="btn" id="shAddB">🚫 לחסום לתמיד</button><button class="btn sec" id="shAddA">🤝 להתיר תמיד</button></div></details></div>');
  /* --- הגדרות --- */
  const inp=(k,l,min,max)=>'<label>'+l+'<input type="number" id="sh_'+k+'" min="'+min+'" max="'+max+'" value="'+esc(c[k])+'"></label>';
  h+='<div class="card"><h2>⚙️ הגדרות</h2><div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">'+
    '<button class="btn'+(serverOn?' sec':'')+'" id="shOn">'+(serverOn?'⏸️ לכבות את חומת ההגנה בשרת':'▶️ להפעיל את חומת ההגנה בשרת')+'</button>'+
    '<button class="btn'+(dbOn?' sec':'')+'" id="shDb">'+(dbOn?'⏸️ לכבות את ההגבלה במסד':'▶️ להפעיל את ההגבלה במסד')+'</button></div>'+
    '<div class="shgrid">'+inp('rate','חיבורים חדשים בשנייה לכתובת',5,10000)+inp('burst','בבת אחת',20,100000)+inp('conns','חיבורים פתוחים לכתובת',20,100000)+inp('block_min','דקות חסימה על הצפה',1,1440)+
    inp('shared_mult','כתובת משותפת (נטפרי) — פי',1,100)+inp('probe_hours','שעות חסימה על ניסיון פריצה',0,720)+inp('direct_min','דקות חסימה על פנייה ישירה',0,1440)+inp('ssh_max','ניחושי SSH עד חסימה (0=כבוי)',0,1000)+inp('repeat_perm','חוזר X פעמים בשבוע → חסימה קבועה (0=כבוי)',0,100)+
    inp('db_user_per_min','כתיבות בדקה במסד (משתמש)',0,100000)+inp('db_ip_per_min','כתיבות בדקה במסד (אורח לפי IP)',0,100000)+inp('db_block_min','דקות חסימה במסד',1,1440)+'</div>'+
    '<h3 style="margin:12px 0 4px">🔔 התראה מיידית לטלפון על</h3><div class="shgrid">'+ALERTS.map(([k,l])=>'<label><span>'+l+'</span><input type="checkbox" data-shal="'+k+'"'+(al[k]?' checked':'')+'></label>').join('')+'</div>'+
    '<p class="muted" style="font-size:13px">אותו סוג מאותה כתובת — לכל היותר פעם בחצי שעה, וכל סוג לכל היותר פעם ב-3 דקות (עם "ועוד X"), כדי שהטלפון לא יוצף. כל ההתראות נעצרות גם מ-🔐 אבטחה ← התראות למנהל.</p>'+
    '<button class="btn" id="shSave" style="margin-top:6px">💾 שמירה</button> <button class="btn sec" id="shDef">↩️ ברירות מחדל</button></div>';
  /* --- הסבר כן --- */
  h+='<div class="card"><h2>ℹ️ מה ההגנה הזו יכולה ומה לא</h2><ul style="margin:0;padding-inline-start:18px;line-height:1.7">'+
    '<li>✅ <b>עוצרת:</b> בוט או סקריפט שמציף מכתובת אחת או מכמה עשרות, סורקים שמחפשים פרצות, ניחוש סיסמאות לשרת, פנייה ישירה לשרת המחירים, והצפת בקשות למסד.</li>'+
    '<li>⚠️ <b>לא יכולה לעצור לבד:</b> התקפה גדולה מאוד (אלפי מחשבים, או כמות מידע שממלאת את קו האינטרנט של השרת). במקרה כזה החסימה בשרת עובדת, אבל הקו עצמו מלא — וזה אפשרי לעצור רק לפני שהתנועה מגיעה לשרת.</li>'+
    '<li>☁️ <b>Supabase</b> כבר נמצא מאחורי הגנה כזו של הספק שלו. האתר עצמו (השרת באורקל) לא.</li>'+
    '<li>💡 <b>אם תהיה התקפה גדולה:</b> אפשר להדליק את הענן הכתום של Cloudflare (Proxied) על yamshopping.com ו-www — זה חינם, והדומיין כבר מנוהל שם. לפני כן כדאי לבדוק שנטפרי עדיין פותחים את האתר דרך Cloudflare, ולהגדיר בשרת את הכתובת האמיתית של המשתמשים. לא מומלץ להדליק סתם, רק כשצריך.</li></ul></div>';
  h+='</div>';m.innerHTML=h;
  /* --- יומן: ציור וסינון --- */
  const draw=()=>{const q=($s('#shQ').value||'').trim(),k=$s('#shK').value;const rows=events.filter(e=>(!k||e.kind===k||(k==='load'&&['down','up'].includes(e.kind))||(k==='unblock'&&e.kind==='reblock'))&&(!q||(e.ip||'').includes(q)));
    $s('#shTb').innerHTML=rows.slice(0,300).map(e=>{const kk=KIND[e.kind]||['🛡️',e.kind];const g=geoTxt((e.detail||{}).geo);
      return '<tr><td style="white-space:nowrap" data-l="">'+when(e.at)+' <small class="muted">('+ago(e.at)+')</small></td><td data-l="">'+kk[0]+' <b>'+esc(kk[1])+'</b>'+(e.src==='db'?' <span class="shchip">מסד</span>':e.src==='api'?' <span class="shchip">API</span>':'')+'</td>'+
        '<td data-l="כתובת"><bdi dir="ltr"><b>'+esc(e.ip||'—')+'</b></bdi>'+(g?'<br><small class="muted">'+esc(g)+'</small>':'')+'</td><td data-l="">'+desc(e)+'</td><td data-l="">'+actions(e)+'</td></tr>';}).join('')||'<tr><td colspan="5" class="muted">'+(events.length?'אין התאמות':'✅ שקט. לא נחסם כלום ב-7 הימים האחרונים.')+'</td></tr>';};
  draw();$s('#shQ').oninput=draw;$s('#shK').onchange=draw;
  m.querySelectorAll('[data-shh]').forEach(b=>b.onclick=()=>{hours=+b.dataset.shh;try{sessionStorage.setItem('shHours',hours);}catch(e){}m.querySelectorAll('[data-shh]').forEach(x=>x.className='btn'+(+x.dataset.shh===hours?'':' sec'));$s('#shChart').innerHTML=chart(load,hours);});
  const again=()=>VIEWS_shield();
  /* כמה דקות נשארו לחסימה הזמנית האחרונה של הכתובת (0 = אין חסימה פעילה) */
  const liveMin=ip=>events.reduce((m,e)=>{if(e.ip!==ip||!['flood','probe','direct','ssh'].includes(e.kind))return m;
    const left=Math.ceil((new Date(e.at).getTime()+((e.detail&&e.detail.min)||10)*60e3-Date.now())/60e3);return Math.max(m,left);},0);
  /* "חסום שוב" — השרת קורא את זה תוך חצי דקה וחוסם לאתר ול-SSH (רשומות מעל רבע שעה נמחקות, כמו בשחרור) */
  const reblocks=(cur,ip,min)=>(Array.isArray(cur.reblock)?cur.reblock:[]).filter(x=>Date.now()-new Date(x.at).getTime()<15*60e3).concat([{ip,min:Math.max(1,Math.min(1440,min|0)),at:new Date().toISOString()}]);
  const addTo=async(key,ip,note,ev)=>{ip=String(ip||'').trim();if(!validIp(ip)){flash('⚠️ כתובת לא תקינה');return;}const cur=await getCfg('shield');const arr=Array.isArray(cur[key])?cur[key]:[];
    if(arr.some(x=>x.ip===ip)){flash('כבר ברשימה');return;}
    if(key==='blocked'&&findIn(arr,ip)){flash('כבר חסומה (בתוך טווח שחסום)');return;}
    const g=(ev&&ev.detail&&ev.detail.geo)||((events.find(e=>e.ip===ip&&e.detail&&e.detail.geo)||{}).detail||{}).geo||null;
    if(!note&&ev){const k=KIND[ev.kind];note=(k?k[1]:ev.kind)+(ip.includes('/')?' — כל הטווח':'');}
    if(key==='blocked'&&!(await uiConfirm('לחסום לתמיד את '+ip+(g&&g.org?' ('+g.org+')':'')+'?\nהחסימה היא לכל השרת: האתר, SSH וכל השאר.')))return;
    if(key==='allow'){const bad=[...attackers].some(a=>inNet(a,ip))||(g&&g.hosting);
      if(!(await uiConfirm((bad?'⚠️ שים לב: '+ip+' שייכת לחברת שרתים או ניסתה לפרוץ — בדרך כלל אסור להתיר כתובת כזו!\n\n':'')+'להתיר תמיד את '+ip+'?\nהיא תשוחרר מכל חסימה ולא תיחסם יותר — גם אם תנסה לנחש סיסמאות.')))return;
      if(bad&&!(await uiConfirm('בטוח? להתיר כתובת שניסתה לפרוץ?')))return;}
    const other=key==='blocked'?'allow':'blocked';const item={ip,note:String(note||'').slice(0,120),at:new Date().toISOString(),by:'admin'};if(g)item.geo=g;
    const patch={[key]:arr.concat([item]).slice(-500)};
    if(Array.isArray(cur[other]))patch[other]=cur[other].filter(x=>x.ip!==ip);
    if(key==='allow')patch.unblock=(Array.isArray(cur.unblock)?cur.unblock:[]).filter(u=>Date.now()-new Date(u.at).getTime()<15*60e3).concat([{ip,at:new Date().toISOString()}]);
    if(!(await saveCfg('shield',patch,key==='blocked'?'🚫 נחסם — בשרת תוך חצי דקה':'🤝 נוסף למותרים — משתחרר תוך חצי דקה')))return;
    again();if(key!=='allow')return;
    const was=(Array.isArray(cur.blocked)?cur.blocked:[]).find(x=>x.ip===ip),min=liveMin(ip);
    undoBar('🤝 '+ip+' נוסף למותרים',async()=>{const now=await getCfg('shield');const p={allow:(now.allow||[]).filter(x=>x.ip!==ip)};
      if(was&&!(now.blocked||[]).some(x=>x.ip===ip))p.blocked=(now.blocked||[]).concat([was]);if(min)p.reblock=reblocks(now,ip,min);
      if(await saveCfg('shield',p,'↩️ בוטל — '+ip+(was||min?' חסומה שוב':' לא ברשימת המותרים')))again();});};
  const delFrom=async(key,ip)=>{if(!(await uiConfirm(key==='blocked'?'לבטל את החסימה הקבועה של '+ip+'? (אפשר לבטל מיד אחרי)':'להסיר את '+ip+' מהמותרים? מעכשיו היא תיחסם כמו כולם אם תציף או תנסה לפרוץ.')))return;
    const cur=await getCfg('shield');const was=(cur[key]||[]).find(x=>x.ip===ip);if(!was)return again();
    if(!(await saveCfg('shield',{[key]:(cur[key]||[]).filter(x=>x.ip!==ip)},key==='blocked'?'↩️ החסימה בוטלה — בשרת תוך חצי דקה':'✔️ הוסר מהמותרים')))return;again();
    undoBar((key==='blocked'?'↩️ '+ip+' כבר לא חסומה':'✔️ '+ip+' הוסרה מהמותרים'),async()=>{const now=await getCfg('shield');if((now[key]||[]).some(x=>x.ip===ip))return;
      if(await saveCfg('shield',{[key]:(now[key]||[]).concat([was])},'↩️ הוחזר — '+ip))again();});};
  m.querySelector('#shMain').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
    if(d.shun){if(!(await uiConfirm('לשחרר את '+d.shun+' מהחסימה בשרת? (אפשר לבטל מיד אחרי)')))return;const min=liveMin(d.shun),ip=d.shun;const cur=await getCfg('shield');const u=(Array.isArray(cur.unblock)?cur.unblock:[]).filter(x=>Date.now()-new Date(x.at).getTime()<15*60e3).concat([{ip:d.shun,at:new Date().toISOString()}]);
      if(await saveCfg('shield',{unblock:u},'✅ ישוחרר בשרת תוך חצי דקה')){b.disabled=true;
        undoBar('✅ '+ip+' שוחרר',async()=>{if(await saveCfg('shield',{reblock:reblocks(await getCfg('shield'),ip,min||60)},'↩️ בוטל — '+ip+' חסומה שוב'))again();});}}
    else if(d.shre){if(!(await uiConfirm('לחסום שוב את '+d.shre+' לשעה (אתר ו-SSH)?')))return;if(await saveCfg('shield',{reblock:reblocks(await getCfg('shield'),d.shre,60)},'🔒 ייחסם שוב בשרת תוך חצי דקה'))again();}
    else if(d.shdb){if(!(await uiConfirm('לשחרר את '+d.shdb+' מהחסימה במסד?')))return;const {error}=await sb.from('rate_blocks').delete().eq('ip',d.shdb);if(error)flash('⚠️ '+error.message);else{flash('✅ שוחרר');again();}}
    else if(d.shrb){if(!(await uiConfirm('לשחרר מהחסימה במסד?')))return;const {error}=await sb.from('rate_blocks').delete().eq('k',d.shrb);if(error)flash('⚠️ '+error.message);else{flash('✅ שוחרר');again();}}
    else if(d.shallow)addTo('allow',d.shallow,'',events.find(x=>x.ip===d.shallow));
    else if(d.shblock)addTo('blocked',d.shblock,'',events.find(x=>String(x.id)===d.shev));
    else if(d.shtab){try{sessionStorage.setItem('shTab',d.shtab);}catch(err){}
      m.querySelectorAll('[data-shtab]').forEach(x=>{const on=x.dataset.shtab===d.shtab;x.className='btn'+(on?'':' sec');x.setAttribute('aria-selected',on);});
      m.querySelectorAll('[data-shpane]').forEach(x=>x.hidden=x.dataset.shpane!==d.shtab);}
    else if(d.shbx)delFrom('blocked',d.shbx);
    else if(d.shax)delFrom('allow',d.shax);});
  $s('#shAddB').onclick=()=>addTo('blocked',$s('#shIp').value,$s('#shNote').value);
  $s('#shAddA').onclick=()=>addTo('allow',$s('#shIp').value,$s('#shNote').value);
  $s('#shOn').onclick=async()=>{if(serverOn&&!(await uiConfirm('לכבות את חומת ההגנה בשרת? כל החסימות בשרת יורדו תוך חצי דקה.')))return;if(await saveCfg('shield',{on:!serverOn},serverOn?'⏸️ כבוי':'▶️ פעיל'))again();};
  $s('#shDb').onclick=async()=>{if(await saveCfg('shield',{db_off:dbOn},dbOn?'⏸️ ההגבלה במסד כבויה':'▶️ ההגבלה במסד פעילה'))again();};
  $s('#shSave').onclick=async()=>{const p={};Object.keys(DEF).forEach(k=>{const v=parseInt($s('#sh_'+k).value,10);if(Number.isFinite(v))p[k]=v;});
    const a={};m.querySelectorAll('[data-shal]').forEach(x=>a[x.dataset.shal]=x.checked);a.up=a.down;p.alerts=a;
    if(p.rate<10||p.burst<50){if(!(await uiConfirm('ספים נמוכים מאוד עלולים לחסום משתמשים אמיתיים. לשמור בכל זאת?')))return;}
    if(await saveCfg('shield',p,'💾 נשמר — בשרת תוך חצי דקה'))again();};
  $s('#shDef').onclick=async()=>{if(await saveCfg('shield',Object.assign({},DEF,{alerts:ALERT_DEF}),'↩️ חזר לברירות המחדל'))again();};
});
let VIEWS_shield=()=>{const b=document.querySelector('#boNav [data-s="shield"]');if(b)b.click();};

/* מונה על הכפתור בתפריט: אירועים חשובים מאז הביקור האחרון במסך */
async function shBadge(){try{if(!(typeof isAdmin==='function'&&isAdmin())||!sb)return;let seen='';try{seen=localStorage.getItem('shSeen')||'';}catch(e){}
  const since=seen&&Date.now()-new Date(seen).getTime()<7*864e5?seen:new Date(Date.now()-864e5).toISOString();
  const {count}=await sb.from('security_events').select('id',{count:'exact',head:true}).gt('at',since).in('kind',['flood','ddos','probe','down','load','db_rate']);
  const b=document.querySelector('#boShN');if(b){b.hidden=!count;b.textContent=count>99?'99+':count;}}catch(e){}}
const nav=document.querySelector('#boNav');if(nav)nav.addEventListener('click',()=>setTimeout(shBadge,500));
setTimeout(shBadge,4000);

/* בלוח הראשי של הבק אופיס: שורה קצרה על מצב ההגנה, עם קישור */
window.boAfter&&window.boAfter('dash',async main=>{if(!main||main.querySelector('#shDash')||!(typeof isAdmin==='function'&&isAdmin()))return;
  const since=new Date(Date.now()-864e5).toISOString();
  const [{data:ev},{data:ld}]=await Promise.all([sb.from('security_events').select('kind').gte('at',since).limit(1000),sb.from('shield_load').select('at,data').order('at',{ascending:false}).limit(1)]);
  if(!ev)return;const n=k=>ev.filter(e=>e.kind===k).length;const last=ld&&ld[0];const alive=last&&Date.now()-new Date(last.at).getTime()<4*60e3;
  const bad=n('ddos')||n('down');const txt=(alive?(last.data.attack?'🚨 מצב התקפה עכשיו · ':'')+'חומת ההגנה פעילה':'⏳ חומת ההגנה עוד לא פעילה בשרת')+' · 24 שעות: '+n('flood')+' הצפות, '+(n('probe')+n('ssh'))+' ניסיונות פריצה'+(n('ddos')?', '+n('ddos')+' התקפות עומס':'')+(n('down')?', '+n('down')+' נפילות':'');
  main.insertAdjacentHTML('afterbegin','<div class="card" id="shDash" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap'+(bad?';border-color:#d64545':'')+'"><b>🛡️</b><span style="flex:1">'+esc(txt)+'</span><button class="btn sec" id="shDashGo">לפרטים</button></div>');
  main.querySelector('#shDashGo').onclick=()=>VIEWS_shield();});
})();
