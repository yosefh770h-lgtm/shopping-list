/* 🥚 "ביצים L" / "תבנית ביצים L" בלי מספר — יאמי שואלת כמה ביצים (12, 18 או 30) ולא מנחשת.
   "ביצים" לבד = תבנית 30 (השרת, collector/yam/api.py egg_want) — שם אין שאלה. גם בהקלטה (🎤 רשימה קולית) וגם בצ'אט עם יאמי.
   התשובה ("30", "שלושים", "🥚 18") מוסיפה "ביצים L 30" לרשימה. */
const EGG96_SIZE='(xl|l|m|s|אקס ?אל|אל|לארג\'?|מדיום|גדולות|גדולים|גדול|בינוניות|בינוני|ענק|ענקיות|קטנות)';
const EGG96_RX=new RegExp('(?:^|[\\s,])ו?((?:תבנית\\s+)?ביצ(?:ים|ה)\\s+(?:בגודל\\s+|במידה\\s+|מידה\\s+)?'+EGG96_SIZE+')(?=$|[\\s,.!?])','i');
const EGG96_N={'שש':6,'עשר':10,'עשרה':10,'תריסר':12,'שתים עשרה':12,'שתיים עשרה':12,'שנים עשר':12,'שמונה עשרה':18,'שמונה עשר':18,'עשרים':20,'שלושים':30};
const EGG96_COUNTS=[6,10,12,18,20,24,30];
const egg96Size=s=>{s=norm(s).toLowerCase().replace(/'/g,'');return /^(xl|אקס ?אל|ענק|ענקיות)$/.test(s)?'XL':/^(l|אל|לארג|גדולות|גדולים|גדול)$/.test(s)?'L':/^(m|מדיום|בינוניות|בינוני)$/.test(s)?'M':'S';};
/* מוצא "ביצים L" בלי מספר ביצים לידו (לפני: "30 ביצים L", אחרי: "ביצים L 30" — אלה ברורים) */
function egg96Find(text){const t=String(text||'');const m=t.match(EGG96_RX);if(!m)return null;
  const at=m.index+m[0].indexOf(m[1]),before=t.slice(0,at).trim().split(/\s+/).pop()||'',after=t.slice(at+m[1].length).trim().split(/\s+/)[0]||'';
  const isCount=w=>EGG96_COUNTS.includes(parseInt(w,10))||!!EGG96_N[norm(w)];
  if(isCount(before)||isCount(after))return null;
  return {phrase:m[1],name:/^תבנית/.test(m[1].trim())?'תבנית ביצים':'ביצים',size:egg96Size(m[2])};}
function egg96Count(text){const t=norm(String(text||'').replace(/🥚/g,'')).trim();const d=t.match(/^(?:ביצים\s+)?(\d{1,2})(?:\s+ביצים)?$/);if(d&&EGG96_COUNTS.includes(+d[1]))return +d[1];
  for(const k of Object.keys(EGG96_N).sort((a,b)=>b.length-a.length))if(new RegExp('^(?:ביצים\\s+)?(?:של\\s+)?'+k+'(?:\\s+ביצים)?$').test(t))return EGG96_N[k];return 0;}
/* "ביצים L 30" — מוצר מוכר (כמו "ביצים": אותה קטגוריה ואימוג'י), כדי שלא יקפוץ "מוצר חדש — לאיזו קטגוריה?" */
function egg96Known(nm){if(!P[nm]&&P['ביצים'])P[nm]=Object.assign({},P['ביצים']);NORMP[norm(nm)]=nm;}
(state.lists||[]).forEach(l=>(l.items||[]).forEach(i=>{if(/^ביצים (XL|L|M|S) \d{1,2}$/.test(i.n||''))egg96Known(i.n);}));
function egg96Ask(e){state.eggAsk96=Object.assign({ts:Date.now()},e);save();
  botSay('🥚 '+T('"'+e.name+' '+e.size+'" — כמה ביצים בתבנית? 12, 18 או 30?','"'+e.name+' '+e.size+'" — how many eggs in the pack? 12, 18 or 30?'));renderBotChips();}
const _v96BotChips=botChips;botChips=function(){const p=state.eggAsk96;if(p&&Date.now()-p.ts<15*60e3)return ['🥚 30','🥚 18','🥚 12'];return _v96BotChips.apply(this,arguments);};
const _v96BotReply=botReply;botReply=async function(raw){
  const p=state.eggAsk96;
  if(p&&Date.now()-p.ts<15*60e3){const n=egg96Count(raw);
    if(n){state.eggAsk96=null;const nm='ביצים '+p.size+' '+n;egg96Known(nm);addItem(nm,p.qty||'');renderBotChips();return botSay('רשמתי לרשימה ✅\n• '+nm+(p.qty?' ×'+p.qty:''));}
    if(/^(לא|בטל|עזוב|לא צריך)/.test(norm(raw))){state.eggAsk96=null;save();renderBotChips();return botSay('בסדר 🙂');}
    state.eggAsk96=null;save();renderBotChips();}
  const e=egg96Find(raw);
  if(e){const rest=String(raw).replace(e.phrase,' ').replace(/\s*,\s*,/g,',').replace(/\s+/g,' ').trim();
    /* נשאר עוד משהו להוסיף ("תוסיפי חלב וביצים L") — הוא עובר כרגיל, ואז השאלה */
    const left=rest.replace(/(^|\s)(תוסיפי|תוסיף|הוסיפי|הוסף|תרשמי|תרשום|רשמי|צריך|צריכה|גם|לי|בבקשה|ו)(?=\s|$)/g,' ').replace(/[\s,.!?]+/g,' ').trim();
    if(/[א-תa-z]{2}/i.test(left))await _v96BotReply.call(this,rest.replace(/\s+ו?$/,''));
    return egg96Ask(e);}
  return _v96BotReply.apply(this,arguments);};
/* 🎤 רשימה קולית: מוציאים את "ביצים L" מההקלטה, מוסיפים את השאר, ופותחים את יאמי עם השאלה */
if(typeof voiceAdd45==='function'){const _v96VoiceAdd=voiceAdd45;voiceAdd45=function(){
  const e=egg96Find((v45.fin+' '+v45.interim).trim());
  if(e){v45.fin=v45.fin.replace(e.phrase,' ').replace(/\s+/g,' ').trim();v45.interim=v45.interim.replace(e.phrase,' ').trim();
    if(voiceItems45(voiceClean45((v45.fin+' '+v45.interim).trim())).length)_v96VoiceAdd.apply(this,arguments);else voiceClose45(true);
    openBot();egg96Ask(e);return;}
  return _v96VoiceAdd.apply(this,arguments);};}
