/* כל לחיצה על פרסומת עוברת כאן: נספרת אצלנו, וממשיכה לאתר של המפרסם */
(function () {
  var C = window.P4P_CONFIG || {};
  var t = new URLSearchParams(location.search).get('t') || '';
  var fail = function () {
    document.getElementById('t').innerHTML = 'הקישור הזה לא תקין או שפג תוקפו. <a href="./">לדף הראשי</a>';
  };
  if (!/^[0-9a-f-]{36}$/i.test(t) || !C.SUPABASE_URL) { fail(); return; }
  fetch(C.SUPABASE_URL + '/rest/v1/rpc/p4p_click', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: C.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + C.SUPABASE_ANON_KEY },
    body: JSON.stringify({ p_token: t })
  }).then(function (r) { return r.ok ? r.json() : null; }).then(function (url) {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) location.replace(url);
    else fail();
  }).catch(fail);
})();
