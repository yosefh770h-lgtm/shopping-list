/* הדף הראשי: פרסומת אמיתית מהרשת במקום ההדגמה (ואם עוד לא הוגדר — דוגמה קבועה) */
(function () {
  var C = window.P4P_CONFIG || {};
  var mail = document.getElementById('mail');
  if (mail && C.CONTACT_EMAIL) { mail.href = 'mailto:' + C.CONTACT_EMAIL; if (!mail.textContent) mail.textContent = C.CONTACT_EMAIL; }

  var slot = document.getElementById('demoSlot');
  if (!slot) return;
  if (C.SUPABASE_URL && C.HOUSE_KEY) {
    slot.innerHTML = '<div class="p4p-slot" data-key="' + C.HOUSE_KEY.replace(/[^a-f0-9]/gi, '') + '" data-size="banner"></div>';
    var s = document.createElement('script');
    s.src = 'embed.js';
    s.async = true;
    document.body.appendChild(s);
    return;
  }
  slot.innerHTML =
    '<div style="font-size:11px;color:#8a8579;display:flex;justify-content:space-between;margin:0 2px 3px"><span>פרסומת</span><span>פרסום 4 פרסום</span></div>' +
    '<div style="display:flex;gap:12px;align-items:center;background:#fffdf8;border:1px solid #e3ddd0;border-radius:6px;padding:10px 12px">' +
    '<span style="flex:none;width:72px;height:72px;border-radius:4px;background:#efe9dc;display:grid;place-items:center;font-size:30px">🧺</span>' +
    '<span><b style="display:block;font-size:15px">הכלבו של השכונה, עכשיו גם במשלוח</b>' +
    '<span style="display:block;font-size:13px;color:#555">מזמינים עד 12:00, מקבלים עוד היום. בלי מינימום הזמנה.</span>' +
    '<span style="display:block;font-size:12px;color:#c8321e;direction:ltr;text-align:right">example.co.il</span></span></div>';
})();
