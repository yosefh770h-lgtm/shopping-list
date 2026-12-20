/* 🔑 חידוש קוד ישן (דצמבר 2026, בדיקת אבטחה)
   משתמש ותיק שהקוד שלו עוד נשמר בשיטה הישנה: אצלו אפשר לנסות לנחש את הקוד ישירות מול שרת ההתחברות, בלי הנעילה שלנו.
   מבקשים ממנו פעם אחת להקליד את הקוד שלו (auth-guard ← pw_upgrade), והוא עובר לשיטה החדשה. לא נועלים אף אחד:
   "אחר כך" דוחה ב-3 ימים. אם הבעלים כבר ביטל את הקודים הישנים (אחרי 60 יום) — מציעים קישור לקוד חדש למייל. */
(function(){
const tt=(he,en)=>typeof T==='function'?T(he,en):he;
const KEY='yam_pw106',SNOOZE=3*864e5;
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v);}catch(e){return null;}};
let busy=false;
async function check(){
  if(busy||!sb||typeof authUser==='undefined'||!authUser||authUser.is_anonymous)return;
  const em=String(authUser.email||'').toLowerCase();
  if(!em||em.endsWith('@nomail.yamshopping.com'))return;
  const snz=Number(ls(KEY+':'+authUser.id)||0);if(snz&&Date.now()<snz)return;
  if(document.querySelector('.qp15.open,#v8Sheet.open')){setTimeout(check,4000);return;}
  busy=true;
  try{const {data:st,error}=await sb.rpc('pw_status');if(!error&&(st==='upgrade'||st==='locked'))show(st,em);}catch(e){}
  busy=false;
}
function show(st,em){
  if(typeof sheet165!=='function')return;
  const later='<button class="btn sec" data-l106 type="button">'+tt('אחר כך','Later')+'</button>';
  const html=st==='locked'
    ?'<div class="p106"><p>'+tt('מטעמי אבטחה הקוד הישן של החשבון בוטל. אפשר לקבל למייל קישור לבחירת קוד חדש — זה לוקח דקה.','For security, your old code was cancelled. Get a link by email to choose a new code.')+'</p>'+
      '<button class="btn" data-r106 type="button">📧 '+tt('שלחו לי קישור לקוד חדש','Email me a link')+'</button>'+later+'</div>'
    :'<div class="p106"><p>'+tt('אנחנו משדרגים את האבטחה של החשבונות. הקלידו פעם אחת את הקוד האישי שלכם, וזהו — לא צריך לשנות אותו.','We are upgrading account security. Type your personal code once — no need to change it.')+'</p>'+
      '<input type="password" id="pw106" autocomplete="current-password" dir="ltr" placeholder="'+tt('הקוד האישי','Personal code')+'" aria-label="'+tt('הקוד האישי','Personal code')+'">'+
      '<p class="err" id="pw106e" role="alert" hidden></p>'+
      '<button class="btn" data-s106 type="button">🔑 '+tt('אישור','Confirm')+'</button>'+
      '<button class="btn sec" data-r106 type="button">'+tt('שכחתי את הקוד — שלחו לי קישור','Forgot it — email me a link')+'</button>'+later+'</div>';
  const ov=sheet165('pwSheet106',st==='locked'?tt('צריך לקבוע קוד חדש','Choose a new code'):tt('חידוש אבטחה לחשבון','Account security upgrade'),html);
  const close=()=>ov.remove(),snooze=()=>ls(KEY+':'+authUser.id,String(Date.now()+SNOOZE));
  ov.addEventListener('click',async e=>{
    if(e.target===ov||e.target.closest('[data-x165],[data-l106]')){snooze();close();return;}
    if(e.target.closest('[data-r106]')){
      const r=await guard('reset',{email:em,redirect:location.origin+location.pathname});
      flash(r&&r.ok?tt('📧 שלחנו קישור למייל '+em,'📧 Link sent to '+em):tt('לא הצלחנו לשלוח כרגע. נסו שוב בעוד כמה דקות','Could not send now, try again later'));
      snooze();close();return;}
    const b=e.target.closest('[data-s106]');if(!b)return;
    const inp=ov.querySelector('#pw106'),er=ov.querySelector('#pw106e'),code=inp.value;
    const err=m=>{er.textContent=m;er.hidden=false;};
    if(!code){err(tt('נא להקליד את הקוד','Please type your code'));return;}
    b.disabled=true;const r=await guard('pw_upgrade',{code},true);b.disabled=false;
    if(r&&r.ok){close();flash(tt('💚 תודה! החשבון מאובטח','💚 Thanks! Your account is secured'));return;}
    if(r&&r.error==='invalid'){inp.value='';err(tt('הקוד לא נכון','Wrong code')+(r.left!=null?' ('+tt('נשארו ','left: ')+r.left+')':''));return;}
    if(r&&r.error==='locked'){err(tt('יותר מדי ניסיונות. נסו שוב בעוד '+(r.minutes||15)+' דקות, או בקשו קישור לקוד חדש','Too many tries, try later or get a new-code link'));return;}
    err(tt('לא הצלחנו לבדוק כרגע. נסו שוב בעוד רגע','Could not check now, try again'));
  });
  ov.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='pw106'){const b=ov.querySelector('[data-s106]');if(b)b.click();}});
  setTimeout(()=>{const i=ov.querySelector('#pw106');if(i)try{i.focus();}catch(x){}},100);
}
try{if(sb)sb.auth.onAuthStateChange((ev,session)=>{if(session&&(ev==='SIGNED_IN'||ev==='INITIAL_SESSION'))setTimeout(check,12000);});}catch(e){}
})();
