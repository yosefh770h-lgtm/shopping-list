/* פרסום 4 פרסום — הקוד שהחברים מדביקים באתר שלהם.
 *
 *   <div class="p4p-slot" data-key="המפתח-שלכם" data-size="banner"></div>
 *   <script src="https://pirsum4pirsum.co.il/embed.js" async></script>
 *
 * data-size:  banner = פס לרוחב העמוד · side = כרטיס בצד (עד 300 פיקסלים)
 *
 * הקובץ לא נוגע בשום דבר אחר באתר: הפרסומת נבנית בתוך Shadow DOM,
 * כך שהעיצוב של האתר לא משפיע עליה והיא לא משפיעה עליו.
 */
(function () {
  'use strict';

  /* ⚙️ אותם ערכים כמו ב-js/config.js — פרויקט "פירסום4פירסום" בארגון yamshopping.com */
  var SUPABASE_URL = 'https://umguoulvboabcdyxzxfw.supabase.co';
  var SUPABASE_ANON_KEY = 'sb_publishable_kzoOav2Nh2lHMANhrL5hag_B_h9nhxw';
  /* הכתובת של הרשת: מאיפה שהקובץ הזה נטען (כך הוא עובד גם בכתובת זמנית וגם בדומיין הסופי) */
  var me = document.currentScript && document.currentScript.src;
  var SITE_URL = me ? me.replace(/\/embed\.js.*$/, '') : 'https://pirsum4pirsum.co.il';

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.fetch) return;
  if (window.P4P && window.P4P.loaded) { window.P4P.refresh(); return; }

  function rpc(name, args) {
    return fetch(SUPABASE_URL + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(args),
      keepalive: true
    }).then(function (r) { return r.ok ? r.json() : null; });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var CSS =
    ':host{all:initial;display:block;direction:rtl;font-family:system-ui,-apple-system,"Segoe UI",Arial,sans-serif}' +
    'a.ad{display:flex;gap:12px;align-items:center;text-decoration:none;color:#1d1d1b;background:#fffdf8;' +
    'border:1px solid #e3ddd0;border-radius:6px;padding:10px 12px;box-sizing:border-box;width:100%;transition:border-color .15s}' +
    'a.ad:hover{border-color:#c8321e}' +
    'a.ad:focus-visible{outline:2px solid #c8321e;outline-offset:2px}' +
    '.img{flex:none;width:72px;height:72px;border-radius:4px;object-fit:cover;background:#efe9dc}' +
    '.txt{min-width:0;flex:1}' +
    'b{display:block;font-size:15px;line-height:1.3;margin:0 0 2px}' +
    'p{margin:0;font-size:13px;line-height:1.4;color:#555}' +
    '.dom{font-size:12px;color:#c8321e;margin-top:4px;direction:ltr;text-align:right}' +
    '.side a.ad{flex-direction:column;align-items:stretch;max-width:300px;text-align:right}' +
    '.side .img{width:100%;height:auto;aspect-ratio:1.6}' +
    '.lbl{display:flex;justify-content:space-between;font-size:11px;color:#8a8579;margin:0 2px 3px}' +
    '.side .lbl{max-width:300px}' +
    '.lbl a{color:inherit;text-decoration:none}.lbl a:hover{text-decoration:underline}';

  function render(slot, ad) {
    var size = slot.getAttribute('data-size') === 'side' ? 'side' : 'banner';
    var root = slot.attachShadow ? (slot.shadowRoot || slot.attachShadow({ mode: 'open' })) : slot;
    var href = SITE_URL + '/c.html?t=' + encodeURIComponent(ad.t);
    root.innerHTML =
      '<style>' + CSS + '</style>' +
      '<div class="' + size + '">' +
      '<div class="lbl"><span>פרסומת</span><a href="' + SITE_URL + '/?ref=slot" target="_blank" rel="noopener">פרסום 4 פרסום</a></div>' +
      '<a class="ad" href="' + esc(href) + '" target="_blank" rel="sponsored noopener">' +
      (ad.image ? '<img class="img" src="' + esc(ad.image) + '" alt="" loading="lazy">' : '') +
      '<span class="txt"><b>' + esc(ad.title) + '</b>' +
      (ad.body ? '<p>' + esc(ad.body) + '</p>' : '') +
      '<span class="dom">' + esc(ad.domain) + '</span></span></a></div>';
    /* תמונה שנחסמה (סינון וכדומה) — הפרסומת נשארת, רק בלי התמונה */
    var img = root.querySelector('.img');
    if (img) img.addEventListener('error', function () { img.remove(); });
    watch(slot, ad.t);
  }

  /* נספר רק כשלפחות חצי מהפרסומת על המסך שנייה שלמה, והלשונית פתוחה */
  function watch(slot, token) {
    var done = false, timer = null;
    function report() {
      if (done) return;
      done = true;
      rpc('p4p_seen', { p_token: token });
    }
    if (!('IntersectionObserver' in window)) { setTimeout(report, 1000); return; }
    var io = new IntersectionObserver(function (entries) {
      var e = entries[entries.length - 1];
      if (e.isIntersecting && document.visibilityState === 'visible') {
        if (!timer) timer = setTimeout(function () { io.disconnect(); report(); }, 1000);
      } else if (timer) { clearTimeout(timer); timer = null; }
    }, { threshold: 0.5 });
    io.observe(slot);
  }

  function load(slot) {
    if (slot.getAttribute('data-p4p-done')) return;
    var key = slot.getAttribute('data-key');
    if (!key) return;
    slot.setAttribute('data-p4p-done', '1');
    rpc('p4p_serve', { p_key: key, p_page: location.href.slice(0, 300) })
      .then(function (ad) { if (ad && ad.t) render(slot, ad); })
      .catch(function () {});
  }

  function refresh() {
    var slots = document.querySelectorAll('.p4p-slot[data-key]');
    for (var i = 0; i < slots.length; i++) load(slots[i]);
  }

  window.P4P = { loaded: true, refresh: refresh };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
  else refresh();
})();
