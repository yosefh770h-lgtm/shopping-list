/* 📴 "רשימת קניות אופליין" (אפליקציה נפרדת, בלי אינטרנט בכלל): בלי ענן ובלי מחירים, ועם 📡 סנכרון (js/087-offsync.js) */
var OFF_APP=/YamShoppingOffline\//.test(navigator.userAgent||'');if(OFF_APP)document.documentElement.classList.add('offapp');
/* 🕰️ טלפון בלי אינטרנט לא מכוון את השעון לבד, ולפעמים הוא זז בשעות או בימים. כל "מה השתנה אחרון" (סימון, מחיקה) נקבע לפי השעה,
   אז באופליין השעה של האתר מתוקנת לפי הטלפון המחובר לאינטרנט שסונכרן איתו (בלוטות' / QR — js/087-offsync.js) */
if(OFF_APP){try{const off=Number(localStorage.getItem('yam_off_clock'))||0;if(off&&Math.abs(off)<4e11){const _now=Date.now.bind(Date);Date.now=()=>_now()+off;}}catch(e){}}
/* 🎤 באפליקציה 1.7 ומעלה: בחלון של האפליקציה הדפדפן לא מקליט בעצמו, אז "רשימה קולית" עוברת לזיהוי הדיבור של הטלפון דרך האפליקציה.
   מתנהג כמו SpeechRecognition של הדפדפן, כך ששאר האתר לא צריך לדעת את ההבדל */
(function(){var A=window.YamApp;if(!A||typeof A.speechStart!=='function')return;var cur=null,seq=0;
  function fire(r,t,o){o.type=t;o.target=r;o.preventDefault=function(){};var h=r['on'+t],l=(r._l&&r._l[t]||[]).slice();if(typeof h==='function')l.unshift(h);
    l.forEach(function(f){try{f.call(r,o);}catch(e){setTimeout(function(){throw e;});}});}
  function SR(){this.lang='he-IL';this.interimResults=false;this.continuous=false;this.maxAlternatives=1;this.onstart=this.onaudiostart=this.onresult=this.onerror=this.onend=null;this._id=0;}
  SR.prototype.addEventListener=function(t,f){this._l=this._l||{};(this._l[t]=this._l[t]||[]).push(f);};
  SR.prototype.removeEventListener=function(t,f){var l=this._l&&this._l[t];if(l){var i=l.indexOf(f);if(i>=0)l.splice(i,1);}};
  SR.prototype.start=function(){if(cur===this){var e=new Error('already started');e.name='InvalidStateError';throw e;}
    if(cur){var o=cur;cur=null;if(o._c)o._c.kill();else try{A.speechAbort(o._id);}catch(e){}setTimeout(function(){fire(o,'end',{});},0);}
    cur=this;this._id=++seq;this._c=null;this._heard=false;this._t0=Date.now();this._got=false;if(cloudOn()){cloud(this,true);return;}watch(this);try{A.speechStart(this._id,String(this.lang||document.documentElement.lang||'he-IL'),!!this.interimResults);}
    catch(e){var me=this;cur=null;setTimeout(function(){fire(me,'error',{error:'service-not-allowed'});fire(me,'end',{});},0);}};
  SR.prototype.stop=function(){if(cur!==this)return;if(this._c)this._c.done();else try{A.speechStop(this._id);}catch(e){}};
  /* 🎤 יש הקלטה שעוד לא פוענחה (דיברו, או שהיא כבר בדרך לפענוח) — סגירה עכשיו תזרוק אותה (js/038.js שואל לפני) */
  SR.prototype.yamPending=function(){return cur===this&&!!(this._c&&this._c.pending());};
  SR.prototype.abort=function(){if(cur!==this)return;cur=null;if(this._c)this._c.kill();else try{A.speechAbort(this._id);}catch(e){}var me=this;setTimeout(function(){fire(me,'end',{});},0);};
  window.__yamSR=function(id,t,x){var r=cur;if(!r||r._id!==id)return;r._got=true;if(t!=='start'){clearTimeout(r._wd);r._wd=0;}
    if(t==='start'){fire(r,'start',{});fire(r,'audiostart',{});return;}
    if(t==='partial'||t==='final'){r._heard=true;var alt={transcript:String(x||''),confidence:t==='final'?0.9:0},res=[alt],list;res.isFinal=t==='final';res.item=function(i){return this[i];};
      list=[res];list.item=function(i){return this[i];};fire(r,'result',{resultIndex:0,results:list});return;}
    /* זיהוי הדיבור של הטלפון לא עובד (אין אפליקציית Google, או שהסינון חוסם אותה) — ממשיכים באותה הקלטה דרך האתר */
    if(t==='error'){var ms=Date.now()-r._t0;diag(x,ms);
      /* גם "לא שמעתי כלום" מיד בהתחלה (הטלפון בכלל לא הקשיב), או ביטול / תקלת מיקרופון של שירות הדיבור */
      /* "not-allowed" מיד (פחות משנייה וחצי) כשהשאלה על הרשאה לא הופיעה = לשירות הדיבור של הטלפון אין מיקרופון, לא לאפליקציה (Xiaomi F22 Pro) */
      if(!r._heard&&(FALL[x]||(x==='no-speech'&&ms<2500)||(x==='not-allowed'&&ms<1500))){cloudRemember(x);r._id=++seq;cloud(r,false);return;}}
    if(t==='error'){fire(r,'error',{error:String(x||'network')});return;}
    if(t==='end'){cur=null;fire(r,'end',{});}};
  /* ☁️ הקלטה דרך האתר: מקליטים כאן (המיקרופון של חלון האפליקציה), נעצרים לבד כשמפסיקים לדבר, ושולחים WAV קצר
     לפענוח בבינה המלאכותית (ai-chat ← transcribe). ההקלטה לא נשמרת. אחרי שהטלפון נכשל פעם אחת — 7 ימים ישר בדרך הזאת */
  var FALL={'service-not-allowed':1,'network':1,'language-not-supported':1,'aborted':1,'audio-capture':1};
  /* שירות הדיבור של הטלפון לא ענה בכלל (4 שניות בלי "מתחיל", או 8 שניות בלי שום מילה כשמבקשים גם תוצאות ביניים, 12 בלי) — עוברים להקלטה דרך האתר */
  function watch(r){clearTimeout(r._wd);r._wd=setTimeout(function(){if(cur!==r||r._c||r._heard)return;
      if(!r._got){go('no-answer');return;}r._wd=setTimeout(function(){if(cur===r&&!r._c&&!r._heard)go('hang');},r.interimResults?4000:8000);},4000);
    function go(code){var old=r._id;try{A.speechAbort(old);}catch(e){}diag(code,Date.now()-r._t0);cloudRemember(code);var f=!r._got;r._id=++seq;var nid=r._id;setTimeout(function(){if(cur===r&&r._id===nid)cloud(r,f);},500);}}
  /* כל תקלה של זיהוי הדיבור בטלפון נרשמת ביומן התקלות (עד 5 ביום מכל טלפון), כדי שנדע מה קרה בדגם הזה */
  /* דצמבר 2026: להקלטה דרך האתר מונה נפרד (15 ביום) — ב-F22 Pro חמש התקלות של שירות הדיבור מילאו את המכסה, וממה שקרה בהקלטה עצמה לא נרשם כלום */
  function diag(code,ms){try{var site=/^דרך האתר/.test(String(code)),k=site?'yam_sr_diag2':'yam_sr_diag',d=new Date().toDateString(),o=JSON.parse(localStorage.getItem(k)||'{}');if(o.d!==d)o={d:d,n:0};if(o.n>=(site?15:5))return;o.n++;localStorage.setItem(k,JSON.stringify(o));
    var c=SB();if(c)c.rpc('log_client_error',Object.assign({p_msg:'🎤 זיהוי דיבור בטלפון: '+code+' אחרי '+Math.round(ms/100)/10+' שניות',p_src:'speech',p_ua:navigator.userAgent.slice(0,200),p_ver:String(typeof APP_VERSION!=='undefined'?APP_VERSION:'')},window.errCtx?errCtx():{})).then(function(){},function(){});}catch(e){}}
  function cloudOn(){try{return Number(localStorage.getItem('yam_sr_cloud'))>Date.now();}catch(e){return false;}}
  function cloudRemember(code){try{localStorage.setItem('yam_sr_cloud',String(Date.now()+7*864e5));}catch(e){}}
  /* sb (חיבור ל-Supabase) מוגדר ב-js/006.js עם let — הוא לא נמצא על window, אז ניגשים אליו בשם */
  function SB(){try{return typeof sb!=='undefined'&&sb?sb:null;}catch(e){return null;}}
  /* אפליקציה לפני 2.3.1 חסרה הרשאת MODIFY_AUDIO_SETTINGS — בלעדיה חלון האפליקציה לא יכול לפתוח את המיקרופון (NotReadableError),
     וניסיון חוזר לא יעזור. מבקשים לעדכן (חלון העדכון פעם ביום), ולא נשארים 7 ימים בהקלטה דרך האתר — בפעם הבאה מנסים שוב את הזיהוי של הטלפון */
  function oldApp(){var v=(navigator.userAgent.match(/YamShoppingApp\/(\d+)\.(\d+)(?:\.(\d+))?/)||[]);return !!v[1]&&(+v[1]*1e4+(+v[2])*100+(+v[3]||0))<20301;}
  function oldAppMic(){try{localStorage.removeItem('yam_sr_cloud');}catch(e){}say('🎤 כדי שההקלטה תעבוד צריך לעדכן את האפליקציה','🎤 Please update the app so voice input can work');
    try{var d=new Date().toDateString();if(localStorage.getItem('yam_sr_oldupd')!==d&&window.openAppUpd66){localStorage.setItem('yam_sr_oldupd',d);setTimeout(function(){try{openAppUpd66();}catch(e){}},1200);}}catch(e){}}
  function say(he,en){try{if(window.flash)flash(window.T?T(he,en):he);}catch(e){}}
  function cloud(r,fresh){var id=r._id,dead=false,stream=null,ctx=null,chunks=[],rate=16000,heard=false,quiet=0,total=0,floor=1,blocks=0,ended=false,peak=0;
    var wait=0,c=r._c={pending:function(){return !dead&&(ended?!!wait:heard);},done:function(){if(!dead&&!ended)finish();},kill:function(){if(!dead&&ended&&wait)diag('דרך האתר: נסגר לפני שהפענוח חזר (חיכו '+((Date.now()-wait)/1000).toFixed(1)+' שניות)',Date.now()-r._t0);if(!dead&&!ended&&total)diag('דרך האתר: בוטל באמצע אחרי '+total.toFixed(1)+' שניות הקלטה'+(heard?' (נשמע דיבור)':'')+why(),Date.now()-r._t0);dead=true;cleanup();}};
    function live(){return !dead&&cur===r&&r._id===id;}
    function cleanup(){clearTimeout(wd);try{pr&&(pr.onaudioprocess=null);src&&src.disconnect();pr&&pr.disconnect();}catch(e){}try{stream&&stream.getTracks().forEach(function(t){t.stop();});}catch(e){}try{ctx&&ctx.close();}catch(e){}stream=ctx=pr=src=null;}
    /* גם תקלה בהקלטה דרך האתר נרשמת ביומן (בלי 'לא דיברו') — אחרת לא נדע למה זה לא עבד */
    function fail(code,why){cleanup();if(!live())return;if(code!=='no-speech'||why)diag('דרך האתר: '+code+(why?' · '+String(why).slice(0,200):''),Date.now()-r._t0);cur=null;fire(r,'error',{error:code});fire(r,'end',{});}
    if(fresh){fire(r,'start',{});fire(r,'audiostart',{});}
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!(window.AudioContext||window.webkitAudioContext)){setTimeout(function(){fail('service-not-allowed');},0);return;}
    /* אורח (לא מחובר): הפענוח בשרת רק למשתמשים רשומים — מציעים להתחבר (חינם), ועוצרים בלי לנסות שוב ושוב */
    if(!SB()||typeof authUser==='undefined'||!authUser){setTimeout(function(){fail('not-signed-in','לא מחובר לחשבון');
        try{if(window.uiConfirm&&typeof showLogin==='function')uiConfirm(window.T?T('🎤 בטלפון הזה ההקלטה עובדת רק עם חשבון (חינם). להתחבר עכשיו?','🎤 On this phone voice needs a (free) account. Sign in now?'):'🎤 בטלפון הזה ההקלטה עובדת רק עם חשבון (חינם). להתחבר עכשיו?').then(function(ok){if(ok)showLogin();});
          else say('🎤 כדי להקליט בטלפון הזה צריך להתחבר לחשבון','🎤 Please sign in to use voice on this phone');}catch(e){}},0);return;}
    try{if(!localStorage.getItem('yam_sr_cloud_tip')){localStorage.setItem('yam_sr_cloud_tip','1');say('🎤 בטלפון הזה ההקלטה נשלחת לפענוח בבינה המלאכותית ולא נשמרת','🎤 On this phone the recording is sent to AI for transcription and is not stored');}}catch(e){}
    /* המיקרופון עוד תפוס (שירות הדיבור של הטלפון שבוטל רגע לפני עוד לא שחרר אותו): מנסים שוב עד 3 פעמים, כל פעם אחרי 0.7 שניות */
    /* 🎤 דצמבר 2026: בחלק מהשיאומי (F22 Pro) "סינון רעשים" גורם למיקרופון לשלוח שקט מוחלט. אם בשנייה וחצי הראשונות אין שום צליל —
       מתחילים מחדש בלי הסינון, וזוכרים את זה בטלפון (yam_sr_raw) */
    var raw=false;try{
      /* מגרסה 2.3.1 המיקרופון של חלון האפליקציה עובד כמו שצריך (MODIFY_AUDIO_SETTINGS) — ה"בלי סינון" שנשמר לפני כן כבר לא נחוץ, ומקליט חלש בלי הגברה.
         מנסים פעם אחת שוב עם הגברה; אם יחזור שקט מוחלט — זה עובר לבד חזרה ל"בלי סינון" */
      var av=(navigator.userAgent.match(/YamShoppingApp\/(\d+)\.(\d+)(?:\.(\d+))?/)||[]);if(av[1]&&(+av[1]*1e4+(+av[2])*100+(+av[3]||0))>=20301&&!localStorage.getItem('yam_sr_raw231')){localStorage.setItem('yam_sr_raw231','1');localStorage.removeItem('yam_sr_raw');}
      raw=localStorage.getItem('yam_sr_raw')==='1';}catch(e){}var rawTried=raw,frames=0,pr=null,src=null,wd=0;
    /* 🎤 דצמבר 2026 (F22 Pro): בלי סינון רעשים גם בלי הגברה אוטומטית — הדיבור יוצא חלש (עוצמה 0.009) ולא עבר את הסף, אז ההקלטה "חיכתה לדיבור" עד שסגרו.
       צליל שברור מעל רעש החדר — שולחים לפענוח בכל זאת, ומגבירים את ההקלטה לפני השליחה */
    function soft(){var f=Math.min(floor,0.02);return peak>Math.max(0.003,f*4);}
    function why(){var t=stream&&stream.getAudioTracks()[0];return ' · ctx='+(ctx?ctx.state:'-')+' · track='+(t?t.readyState+(t.muted?'/muted':'')+(t.enabled?'':'/off'):'-')+' · עוצמה '+peak.toFixed(4)+(raw?' · בלי סינון':'');}
    var tries=0;function mic(){return navigator.mediaDevices.getUserMedia({audio:raw?{echoCancellation:false,noiseSuppression:false,autoGainControl:false}:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}}).catch(function(e){
      if(e&&(e.name==='NotReadableError'||e.name==='AbortError')&&!(e.name==='NotReadableError'&&oldApp())&&++tries<=3&&live())return new Promise(function(ok){setTimeout(ok,700);}).then(mic);throw e;});}
    function go(){mic().then(function(s){
      stream=s;if(!live()){cleanup();return;}
      ctx=new (window.AudioContext||window.webkitAudioContext)();src=ctx.createMediaStreamSource(s);pr=ctx.createScriptProcessor(4096,1,1);var sec=4096/ctx.sampleRate,step=ctx.sampleRate/rate;
      try{if(ctx.state==='suspended')ctx.resume();}catch(e){}
      /* אין בכלל צליל מהמיקרופון (העיבוד לא רץ) — מנסים להעיר, ואחרי 5 שניות עוצרים ורושמים למה (קודם זה נתקע בלי סוף) */
      clearTimeout(wd);wd=setTimeout(function(){if(!live()||ended||frames)return;try{ctx&&ctx.resume();}catch(e){}
        wd=setTimeout(function(){if(live()&&!ended&&!frames){ended=true;fail('audio-capture','אין קול מהמיקרופון'+why());}},2500);},2500);
      pr.onaudioprocess=function(ev){if(!live()||ended)return;frames++;var d=ev.inputBuffer.getChannelData(0),n=Math.floor(d.length/step),o=new Float32Array(n),sum=0,i;
        for(i=0;i<d.length;i++)sum+=d[i]*d[i];for(i=0;i<n;i++)o[i]=d[Math.floor(i*step)];chunks.push(o);
        var rms=Math.sqrt(sum/d.length);peak=Math.max(peak,rms);blocks++;if(blocks<=4)floor=Math.min(floor,rms);var thr=Math.max(raw?0.004:0.012,Math.min(floor,0.02)*3); /* מי שמתחיל לדבר מיד — ה"רעש" של ההתחלה הוא כבר דיבור, אז לא מעל 0.06 */
        total+=sec;if(rms>thr){heard=true;quiet=0;}else quiet+=sec;
        if(!rawTried&&total>=1.5&&peak<0.0001){rawTried=raw=true;diag('דרך האתר: המיקרופון שלח שקט מוחלט — מנסה בלי סינון רעשים'+why(),Date.now()-r._t0);
          try{localStorage.setItem('yam_sr_raw','1');}catch(e){}chunks=[];total=0;quiet=0;blocks=0;floor=1;peak=0;frames=0;cleanup();if(live())go();return;}
        /* נעצרים: 1.6 שניות שקט אחרי דיבור (דצמבר 2026: היה 2.5 — הרגיש איטי), 7 שניות בלי דיבור בכלל, או חצי דקה */
        if(heard&&quiet>1.6||total>30)finish();else if(!heard&&total>7&&soft())finish();else if(!heard&&total>7){ended=true;fail('no-speech','לא נשמע דיבור 7 שניות'+why()+(peak===0?' (המיקרופון שולח שקט מוחלט)':''));}};
      src.connect(pr);pr.connect(ctx.destination);
    }).catch(function(e){var old=e&&e.name==='NotReadableError'&&oldApp();if(old)oldAppMic();fail(e&&(e.name==='NotAllowedError'||e.name==='SecurityError')?'not-allowed':'audio-capture',e&&(e.name+': '+e.message+(tries?' · אחרי '+tries+' ניסיונות':'')+(old?' · אפליקציה ישנה (לפני 2.3.1)':'')));});}
    go();
    function finish(){ended=true;var pcm=chunks;chunks=[];cleanup();if(!live())return;if(!heard&&soft())heard=true;if(!heard){fail('no-speech','נעצר לפני שנשמע דיבור, '+total.toFixed(1)+' שניות · עוצמה '+peak.toFixed(4));return;}
      var len=0;pcm.forEach(function(a){len+=a.length;});var buf=new DataView(new ArrayBuffer(44+len*2)),p=44;
      function w(o,str){for(var i=0;i<str.length;i++)buf.setUint8(o+i,str.charCodeAt(i));}
      w(0,'RIFF');buf.setUint32(4,36+len*2,true);w(8,'WAVE');w(12,'fmt ');buf.setUint32(16,16,true);buf.setUint16(20,1,true);buf.setUint16(22,1,true);
      buf.setUint32(24,rate,true);buf.setUint32(28,rate*2,true);buf.setUint16(32,2,true);buf.setUint16(34,16,true);w(36,'data');buf.setUint32(40,len*2,true);
      var mx=0;pcm.forEach(function(a){for(var i=0;i<a.length;i++){var q=a[i]<0?-a[i]:a[i];if(q>mx)mx=q;}});var gain=mx>0&&mx<0.25?Math.min(40,0.6/mx):1;
      pcm.forEach(function(a){for(var i=0;i<a.length;i++,p+=2){var v=Math.max(-1,Math.min(1,a[i]*gain));buf.setInt16(p,v<0?v*32768:v*32767,true);}});
      var fr=new FileReader();fr.onload=function(){if(!live())return;wait=Date.now();fire(r,'yambusy',{});
        SB().functions.invoke('ai-chat',{body:{transcribe:{audio:fr.result,lang:String(r.lang||'he-IL')}}}).then(function(res){var d=res&&res.data;
          if(!live())return;
          if(d&&d.transcript){try{if(raw&&!localStorage.getItem('yam_sr_rawok')){localStorage.setItem('yam_sr_rawok','1');diag('דרך האתר: עובד בלי סינון רעשים ✅',Date.now()-r._t0);}}catch(e){}/* עובד ✅ — נרשם רק בטלפון שהייתה בו היום תקלה בהקלטה, פעם ביום (שנדע שהתיקון עזר, בלי למלא את היומן) */try{var dk='yam_sr_okday',td=new Date().toDateString();var hadErr=(JSON.parse(localStorage.getItem('yam_sr_diag2')||'{}').d===td);if(hadErr&&localStorage.getItem(dk)!==td){localStorage.setItem(dk,td);diag('דרך האתר: עובד ✅ ('+String(d.transcript).length+' תווים)',Date.now()-r._t0);}}catch(e){}r._heard=true;var alt={transcript:d.transcript,confidence:0.9},rs=[alt];rs.isFinal=true;rs.item=function(i){return this[i];};var l=[rs];l.item=function(i){return this[i];};
            cur=null;fire(r,'result',{resultIndex:0,results:l});fire(r,'end',{});return;}
          if(d&&(d.limited||d.disabled||d.banned))say(d.text||'🎤 ההקלטה לא זמינה כרגע','🎤 Voice is not available right now');
          else if(d&&d.transcript==='')return fail('no-speech','הפענוח החזיר טקסט ריק · '+total.toFixed(1)+' שניות · עוצמה '+peak.toFixed(4));
          else say('🎤 לא הצלחתי לפענח את ההקלטה — נסו שוב','🎤 Could not transcribe — try again');
          fail('network','פענוח: '+(d?(d.error||'')+' '+(d.detail||d.reason||d.text||''):'')+(res&&res.error?' '+(res.error.message||res.error):''));},function(e){fail('network','פענוח: '+(e&&e.message||e));});};
      fr.readAsDataURL(new Blob([buf.buffer],{type:'audio/wav'}));}
  }
  try{window.SpeechRecognition=SR;window.webkitSpeechRecognition=SR;}catch(e){}})();