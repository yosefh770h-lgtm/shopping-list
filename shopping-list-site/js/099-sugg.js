/* ================= 💡 ההצעות של יאמי — המשתמש מחליט =================
   הלוגיקה (מה נחשב "כנראה נגמר", מרווחים, למידה מ"לא") ב-js/007.js (sg98...). כאן החלון:
   לכל מוצר — "להזכיר כל..." (שבוע, חודש, חצי שנה, או אוטומטי לפי ההרגל), או 🗑️ "לא להציע לעולם" (עם אישור), ו"להחזיר" למה שנמחק.
   נפתח מ: ⚙️ בהצעה שבפעמון, הכפתור בהודעה של יאמי, הגדרות ← גודל תצוגה ונוחות, או כשכותבים ליאמי "ההצעות שלי". */
const SG98_EVERY=[[7,'כל שבוע','Every week'],[14,'כל שבועיים','Every 2 weeks'],[21,'כל 3 שבועות','Every 3 weeks'],[30,'כל חודש','Every month'],[60,'כל חודשיים','Every 2 months'],[90,'כל 3 חודשים','Every 3 months'],[180,'כל חצי שנה','Every 6 months']];
(function(){const st=document.createElement('style');st.textContent=
  '.sg98 p.lead{margin:0 0 10px;color:var(--muted)}.sg98 p.lead small{display:block;margin-top:4px}.sg98 h4{margin:14px 0 6px}'+
  '.sg98 .row98{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 0;border-bottom:1px solid var(--chipbr)}'+
  '.sg98 .row98 b{flex:1 1 100%;min-width:0;overflow-wrap:anywhere}.sg98 .row98 small{display:block;font-weight:400;color:var(--muted)}'+
  '.sg98 .row98 select{flex:1 1 0;min-width:0;padding:6px 8px;border-radius:10px;border:1px solid var(--chipbr);background:var(--inputbg);color:var(--text);font:inherit}'+
  '.sg98 .row98 button{border:1px solid var(--chipbr);background:transparent;color:var(--text);border-radius:10px;padding:6px 10px;font:inherit;cursor:pointer}'+
  '.sg98 .row98 button.del98{color:var(--bad);border-color:var(--bad)}.sg98 .tip98{background:var(--chipbg);border-radius:10px;padding:8px 10px;margin-top:12px;font-size:.92em}';
  document.head.appendChild(st);})();
const sg98Lab=d=>{const x=SG98_EVERY.find(e=>e[0]===+d);return x?T(x[1],x[2]):T('כל '+d+' ימים','Every '+d+' days');};
function sg98Row(n){const d=sg98(),m=d.m[norm(n)]||{},p=habits().byName[n];
  const auto=p&&p.every?T('אוטומטי (~כל '+p.every+' ימים)','Auto (~every '+p.every+' days)'):T('אוטומטי','Automatic');
  const opts=[['',auto]].concat(SG98_EVERY.map(e=>[String(e[0]),T(e[1],e[2])]));if(m.every&&!SG98_EVERY.some(e=>e[0]===+m.every))opts.push([String(m.every),sg98Lab(m.every)]);
  return '<div class="row98" data-n98="'+esc(n)+'"><b>'+esc(emojiOf(n)+' '+n)+(p?'<small>'+T('נקנה '+p.count+' פעמים','Bought '+p.count+' times')+'</small>':'')+'</b>'+
    '<select data-ev98 aria-label="'+esc(T('כל כמה זמן להזכיר: ','How often to remind: ')+n)+'">'+opts.map(o=>'<option value="'+o[0]+'"'+(String(m.every||'')===o[0]?' selected':'')+'>'+esc(o[1])+'</option>').join('')+'</select>'+
    '<button type="button" class="del98" data-del98 aria-label="'+esc(T('לא להציע יותר: ','Never suggest: ')+n)+'">🗑️ '+T('לא להציע','Never')+'</button></div>';}
function openSugg98(names){
  const d=sg98(),ov=document.querySelector('#notifOverlay');if(ov)ov.classList.remove('open');
  const muted=Object.values(d.m).filter(m=>m&&m.f&&m.n).map(m=>m.n);
  const set=Object.values(d.m).filter(m=>m&&!m.f&&m.every&&m.n).map(m=>m.n);
  const top=Array.from(new Set((names&&names.length?names:dueItems().map(p=>p.n)).filter(sg98Keep)));
  const more=set.filter(n=>!top.includes(n));
  const b=openSheet('💡 '+T('ההצעות של יאמי','Yami\'s suggestions'),'<div class="sg98">'+
    '<p class="lead">'+T('יאמי מציעה מוצרים שכנראה נגמרו, לפי הקניות שלכם. לכל מוצר אפשר לבחור כל כמה זמן להזכיר — או למחוק לצמיתות.','Yami suggests items that are probably running out. Choose how often per item, or remove it for good.')+(state.follow||state.room?' <small>👨‍👩‍👧 '+T('הבחירות חלות על כל מי שמשתף את הרשימה בבית.','Choices apply to everyone sharing the list.')+'</small>':'')+'</p>'+
    (top.length?'<h4>'+(names&&names.length?T('בהצעה הזו','In this suggestion'):T('מה שכנראה נגמר עכשיו','Probably running out now'))+'</h4>'+top.map(sg98Row).join(''):'<p class="muted-note">'+T('כרגע אין הצעות 🙂','No suggestions right now 🙂')+'</p>')+
    (more.length?'<h4>⏰ '+T('בחרתם כל כמה זמן','Custom timing')+'</h4>'+more.map(sg98Row).join(''):'')+
    (muted.length?'<h4>🚫 '+T('לא מוצעים לעולם','Never suggested')+'</h4>'+muted.map(n=>'<div class="row98" data-n98="'+esc(n)+'"><b>'+esc(emojiOf(n)+' '+n)+'</b><button type="button" data-back98>↩️ '+T('להחזיר','Restore')+'</button></div>').join(''):'')+
    '<p class="tip98">🛍️ '+T('שקיות קנייה של הסופר, פיקדון, משלוח והנחות מהקבלה — יאמי יודעת שהם לא מוצר, ולא מציעה אותם. ומוצר שעניתם עליו "לא" — יחזור רק אחרי זמן ארוך יותר.','Store bags, deposits, delivery and discounts from receipts are never suggested. Items you said "no" to come back only after longer.')+'</p></div>');
  b.onchange=e=>{const s=e.target.closest('[data-ev98]');if(!s)return;const n=s.closest('[data-n98]').dataset.n98;
    sg98Set(n,s.value?{every:+s.value}:null);flash('⏰ '+(s.value?T('אזכיר את '+n+' '+sg98Lab(s.value),'Will remind '+sg98Lab(s.value)):T(n+' — אוטומטי לפי הקניות','Automatic')));};
  b.onclick=async e=>{const r=e.target.closest('[data-n98]');if(!r)return;const n=r.dataset.n98;
    if(e.target.closest('[data-back98]')){sg98Set(n,null);flash('↩️ '+T('יאמי תציע שוב את '+n,'Restored'));openSugg98(names);return;}
    if(!e.target.closest('[data-del98]'))return;
    if(!(await uiConfirm(T('בטוח למחוק לצמיתות?\nיאמי לא תציע יותר את "'+n+'" — לא בפעמון ולא בצ\'אט.\nאפשר להחזיר בכל זמן מהחלון הזה.','Remove for good? Yami will never suggest "'+n+'" again.'))))return;
    sg98Set(n,{f:1});sg98Drop(n);flash('🗑️ '+T(n+' — לא יוצע יותר','Removed'));openSugg98(names&&names.filter(x=>x!==n));};
}
/* מוצר שנמחק לצמיתות יורד גם מההצעות שכבר מחכות (פעמון, יאמי) */
function sg98Drop(n){let ch=0;inbox.forEach(x=>{if(Array.isArray(x.sugg)&&x.sugg.includes(n)){x.sugg=x.sugg.filter(y=>y!==n);x.body=x.sugg.join(', ');ch=1;}});
  inbox=inbox.filter(x=>!Array.isArray(x.sugg)||x.sugg.length);if(ch){saveInbox();updateBell(false);}
  const p=state.pending;if(p&&p.due98&&Array.isArray(p.items)){p.items=p.items.filter(y=>y!==n);if(!p.items.length)state.pending=null;save();}}
/* 🔔 בפעמון: ⚙️ ליד כל הצעה, ובלי מה שכבר נמחק */
{const _r=renderNotif;renderNotif=function(){inbox.forEach(x=>{if(Array.isArray(x.sugg)){x.sugg=x.sugg.filter(sg98Keep);sg98Shown(x.sugg);}});const r=_r.apply(this,arguments);
  inbox.forEach(x=>{if(!x.sugg||!x.sugg.length)return;const row=document.querySelector('#notifBody [data-nid="'+CSS.escape(x.id)+'"] .suggrow');
    if(row&&!row.querySelector('[data-sg98]'))row.insertAdjacentHTML('beforeend','<button class="mini" data-sg98="'+esc(x.id)+'">⚙️ '+T('לא להציע / כל כמה זמן','Stop / how often')+'</button>');});return r;};}
document.querySelector('#notifBody').addEventListener('click',e=>{const b=e.target.closest('[data-sg98]');if(!b)return;e.stopPropagation();
  const x=inbox.find(y=>y.id===b.dataset.sg98);openSugg98(x&&x.sugg);},true);
/* 🤖 הכפתור "⚙️" בהודעה של יאמי */
document.querySelector('#botMsgs').addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-qr24]');if(!b)return;
  const last=state.bot[state.bot.length-1];const c=last&&Array.isArray(last.chips)&&last.chips[+b.dataset.qr24];if(!c||c.a!=='sg98')return;
  e.stopPropagation();openSugg98(state.pending&&state.pending.due98?state.pending.items:null);},true);
/* כותבים ליאמי: "ההצעות שלי" / "אל תזכירי לי על שקיות" */
yamiStep(async raw=>{const t=String(raw||'').trim();
  if(/^(ההצעות שלי|ניהול הצעות|הצעות של יאמי|כל כמה זמן להזכיר)$/.test(t)){openSugg98();botSay('💡 '+T('פתחתי את ההצעות — אפשר לבחור לכל מוצר כל כמה זמן להזכיר, או למחוק לצמיתות.','Opened your suggestions.'));return true;}
  const m=t.match(/^(?:אל ת(?:זכירי|זכיר|ציעי|ציע)|תפסיקי להזכיר|תפסיקי להציע)(?: לי)?(?: (?:על|את|לקנות))? (.{2,40}?)[.!]?$/);
  if(m){const q=norm(m[1]);const hit=habits().prods.map(p=>p.n).filter(n=>norm(n).includes(q)||q.includes(norm(n)));const ns=hit.length?hit.slice(0,8):[m[1]];
    if(!(await uiConfirm(T('בטוח למחוק לצמיתות?\nיאמי לא תציע יותר: '+ns.join(', '),'Remove for good? '+ns.join(', ')))))return botSay(T('בסדר, לא שיניתי כלום 🙂','OK, nothing changed 🙂')),true;
    ns.forEach(n=>{sg98Set(n,{f:1});sg98Drop(n);});botSay('🗑️ '+T('הבנתי — לא אציע יותר: '+ns.join(', ')+'. אפשר להחזיר ב"ההצעות שלי".','Got it — I won\'t suggest: '+ns.join(', ')));return true;}
  return false;});
