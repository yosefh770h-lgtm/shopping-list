/* בק אופיס: אישורים, כל האתרים, פרסומות הבית (המשבצות שלך) והגדרות */
(function () {
  if (!sb) { notConfigured(); return; }
  var user = null, sites = [], ads = [], settings = null;

  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-tab]').forEach(function (x) { x.setAttribute('aria-selected', x === b); });
      document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== b.getAttribute('data-tab'); });
    });
  });

  sb.auth.getSession().then(async function (r) {
    user = r.data.session && r.data.session.user;
    if (!user) { $('needLogin').hidden = false; return; }
    var t = await sb.rpc('p4p_admin_totals');
    if (t.error) { $('notAdmin').hidden = false; return; }
    $('app').hidden = false;
    load();
  });

  async function act(fn, args, okText) {
    var r = await sb.rpc(fn, args);
    if (r.error) { say(errText(r.error), 'err'); return false; }
    if (okText) say(okText, 'note');
    load();
    return true;
  }

  async function load() {
    var res = await Promise.all([
      sb.rpc('p4p_admin_totals'),
      sb.from('p4p_sites').select('*').order('created_at', { ascending: false }),
      sb.from('p4p_ads').select('*').order('created_at', { ascending: false }),
      sb.from('p4p_settings').select('*').single()
    ]);
    var bad = res.find(function (x) { return x.error; });
    if (bad) { say(errText(bad.error), 'err'); return; }
    var t = res[0].data; sites = res[1].data; ads = res[2].data; settings = res[3].data;

    $('totals').innerHTML =
      '<div><b>' + num(t.sites) + '</b><span>אתרים פעילים</span></div>' +
      '<div><b>' + num(t.seen) + '</b><span>הצגות ב-30 יום</span></div>' +
      '<div><b>' + num(t.house) + '</b><span>מתוכן שלך (למכירה)</span></div>' +
      '<div><b>' + num(t.silent) + '</b><span>אתרים שהקוד לא נטען יומיים</span></div>';
    renderPending(); renderSites(); renderHouse(); renderSettings();
  }

  function siteName(id) { var s = sites.find(function (x) { return x.id === id; }); return s ? s.name : '—'; }

  /* ───── ממתינים ───── */
  function renderPending() {
    var ps = sites.filter(function (s) { return s.status === 'pending'; });
    var pa = ads.filter(function (a) { return a.status === 'pending' && !a.is_house; });
    $('pendCount').textContent = ps.length + pa.length ? '(' + (ps.length + pa.length) + ')' : '';
    var el = document.querySelector('[data-panel="pending"]');
    if (!ps.length && !pa.length) { el.innerHTML = '<p class="card">אין מה לאשר כרגע.</p>'; return; }
    el.innerHTML =
      ps.map(function (s) {
        return '<div class="card"><h3>אתר חדש: ' + esc(s.name) + '</h3>' +
          '<p style="margin:4px 0"><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" dir="ltr">' + esc(s.url) + '</a></p>' +
          '<p class="muted" style="margin:0">' + esc(s.category) + (s.monthly_visits ? ' · כ-' + num(s.monthly_visits) + ' כניסות בחודש (לפי מה שהוא כתב)' : '') + ' · נרשם ' + ago(s.created_at) + '</p>' +
          '<p class="muted">לפני שמאשרים: להיכנס לאתר ולוודא שהוא אמיתי, פעיל ומתאים.</p>' +
          '<button class="btn sm ok" data-site-ok="' + s.id + '">אישור (+' + num(settings.welcome_credits) + ' קרדיט פתיחה)</button> ' +
          '<button class="btn sm ghost" data-site-block="' + s.id + '">דחייה</button></div>';
      }).join('') +
      pa.map(function (a) {
        return '<div class="card"><h3>פרסומת של ' + esc(siteName(a.site_id)) + '</h3>' +
          '<div style="max-width:520px;margin:10px 0">' + adPreview(a) + '</div>' +
          '<p class="muted" style="margin:0 0 10px">הקישור: <a href="' + esc(a.link_url) + '" target="_blank" rel="noopener noreferrer" dir="ltr">' + esc(a.link_url) + '</a> (כדאי להיכנס ולוודא שהוא מוביל למה שכתוב)</p>' +
          '<button class="btn sm ok" data-ad-ok="' + a.id + '">אישור</button> ' +
          '<button class="btn sm ghost" data-ad-no="' + a.id + '">דחייה עם סיבה</button></div>';
      }).join('');

    el.querySelectorAll('[data-site-ok]').forEach(function (b) {
      b.onclick = function () { act('p4p_admin_site', { p_id: b.getAttribute('data-site-ok'), p_status: 'approved' }, 'האתר אושר.'); };
    });
    el.querySelectorAll('[data-site-block]').forEach(function (b) {
      b.onclick = function () {
        var why = prompt('למה? (החבר יראה את זה)');
        if (why !== null) act('p4p_admin_site', { p_id: b.getAttribute('data-site-block'), p_status: 'blocked', p_note: why });
      };
    });
    el.querySelectorAll('[data-ad-ok]').forEach(function (b) {
      b.onclick = function () { act('p4p_admin_ad', { p_id: b.getAttribute('data-ad-ok'), p_status: 'approved' }, 'הפרסומת אושרה.'); };
    });
    el.querySelectorAll('[data-ad-no]').forEach(function (b) {
      b.onclick = function () {
        var why = prompt('סיבת הדחייה (החבר יראה אותה ויוכל לתקן)');
        if (why !== null) act('p4p_admin_ad', { p_id: b.getAttribute('data-ad-no'), p_status: 'rejected', p_reason: why });
      };
    });
  }

  /* ───── כל האתרים ───── */
  function renderSites() {
    var el = document.querySelector('[data-panel="sites"]');
    if (!sites.length) { el.innerHTML = '<p class="card">עוד אין אתרים.</p>'; return; }
    el.innerHTML = '<div class="card" style="overflow:auto"><table><thead><tr>' +
      '<th>אתר</th><th>מצב</th><th>קרדיט</th><th>הציג</th><th>הוצג</th><th>לחיצות עליו</th><th>הקוד נטען</th><th></th></tr></thead><tbody>' +
      sites.map(function (s) {
        var old = !s.last_served_at || Date.now() - new Date(s.last_served_at) > 48 * 3600e3;
        var ad = ads.find(function (a) { return a.site_id === s.id; });
        return '<tr><td><b>' + esc(s.name) + '</b><br><a class="muted" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" dir="ltr">' + esc(s.url.replace(/^https?:\/\//, '')) + '</a>' +
          (ad ? '<br><span class="muted">פרסומת: ' + esc(ad.title) + ' ' + tag(ad.status) + '</span>' : '<br><span class="muted">אין פרסומת</span>') + '</td>' +
          '<td>' + tag(s.status) + '</td><td>' + num(s.credits) + '</td><td>' + num(s.shown) + '</td><td>' + num(s.received) + '</td><td>' + num(s.clicks_in) + '</td>' +
          '<td style="color:' + (old && s.status === 'approved' ? 'var(--stamp)' : 'inherit') + '">' + (ago(s.last_served_at) || 'אף פעם') + '</td>' +
          '<td style="white-space:nowrap">' +
          (s.status !== 'approved' ? '<button class="btn sm ok" data-a="approved" data-id="' + s.id + '">אישור</button> ' : '') +
          (s.status !== 'blocked' ? '<button class="btn sm ghost" data-a="blocked" data-id="' + s.id + '">חסימה</button> ' : '') +
          '<button class="btn sm ghost" data-a="credit" data-id="' + s.id + '">+ קרדיט</button>' +
          (ad && ad.status === 'approved' ? ' <button class="btn sm ghost" data-a="pausead" data-id="' + ad.id + '">השהיית הפרסומת</button>' : '') +
          '</td></tr>';
      }).join('') + '</tbody></table></div>';

    el.querySelectorAll('[data-a]').forEach(function (b) {
      var id = b.getAttribute('data-id'), a = b.getAttribute('data-a');
      b.onclick = function () {
        if (a === 'approved') act('p4p_admin_site', { p_id: id, p_status: 'approved' });
        else if (a === 'blocked') { var why = prompt('סיבת החסימה (החבר יראה אותה)'); if (why !== null) act('p4p_admin_site', { p_id: id, p_status: 'blocked', p_note: why }); }
        else if (a === 'credit') {
          var n = parseFloat(prompt('כמה הצגות להוסיף? (אפשר גם מספר שלילי)', '100'));
          if (!isNaN(n)) act('p4p_admin_site', { p_id: id, p_status: null, p_add_credits: n }, 'הקרדיט עודכן.');
        } else if (a === 'pausead') act('p4p_admin_ad', { p_id: id, p_status: 'paused' });
      };
    });
  }

  /* ───── פרסומות הבית: מה שמוצג במשבצות שלך ───── */
  function renderHouse() {
    var el = document.querySelector('[data-panel="house"]');
    var list = ads.filter(function (a) { return a.is_house; });
    el.innerHTML =
      '<p class="muted">' + Math.round(settings.house_share * 100) + '% מההצגות ברשת הן שלך. מה שמופיע כאן מוצג בהן, מתחלף באקראי. ' +
      'כשאין לחבר קרדיט, גם המקום שלו עובר לכאן. בהתחלה: פרסומת לאתר רשימת הקניות ולהצטרפות לרשת. בהמשך: מפרסמים שמשלמים.</p>' +
      list.map(function (a) {
        return '<div class="card"><div style="max-width:520px">' + adPreview(a) + '</div>' +
          '<p class="muted">' + tag(a.status) + ' · ' + num(a.views) + ' הצגות · ' + num(a.clicks) + ' לחיצות' +
          (a.views ? ' (' + (a.clicks / a.views * 100).toFixed(1) + '%)' : '') + '</p>' +
          '<button class="btn sm ghost" data-edit="' + a.id + '">עריכה</button> ' +
          '<button class="btn sm ghost" data-del="' + a.id + '">מחיקה</button></div>';
      }).join('') +
      '<form class="card" id="fHouse"><h3 id="hTitle">פרסומת בית חדשה</h3><input type="hidden" name="id">' +
      '<label>כותרת</label><input name="title" maxlength="60" required>' +
      '<label>משפט אחד <small>(רשות)</small></label><textarea name="body" maxlength="140" rows="2"></textarea>' +
      '<label>קישור</label><input name="link" type="url" dir="ltr" required>' +
      '<label>תמונה <small>(רשות)</small></label><input name="file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><input type="hidden" name="image">' +
      '<label style="font-weight:400"><input type="checkbox" name="active" checked style="width:auto"> פעילה</label>' +
      '<p style="margin:14px 0 0"><button class="btn">שמירה</button></p></form>';

    var f = $('fHouse'), E = f.elements;
    el.querySelectorAll('[data-edit]').forEach(function (b) {
      b.onclick = function () {
        var a = ads.find(function (x) { return x.id === b.getAttribute('data-edit'); });
        E.id.value = a.id; E.title.value = a.title; E.body.value = a.body || ''; E.link.value = a.link_url;
        E.image.value = a.image_url || ''; E.active.checked = a.status === 'approved';
        $('hTitle').textContent = 'עריכת פרסומת בית';
        f.scrollIntoView({ behavior: 'smooth' });
      };
    });
    el.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () { if (confirm('למחוק את הפרסומת הזו?')) act('p4p_admin_delete_ad', { p_id: b.getAttribute('data-del') }); };
    });
    f.onsubmit = async function (e) {
      e.preventDefault();
      try {
        var img = E.image.value;
        if (E.file.files[0]) img = await uploadImage(E.file.files[0], user.id);
        act('p4p_admin_house_ad', { p_id: E.id.value || null, p_title: E.title.value, p_body: E.body.value, p_image: img, p_link: E.link.value.trim(), p_active: E.active.checked }, 'נשמר.');
      } catch (err) { say(errText(err), 'err'); }
    };
  }

  /* ───── הגדרות ───── */
  function renderSettings() {
    var el = document.querySelector('[data-panel="settings"]');
    el.innerHTML = '<form class="card narrow" id="fSet">' +
      '<label>כמה מקבל אתר על כל הצגה אצלו <small>(0.8 = על 10 הצגות הוא מקבל 8)</small></label>' +
      '<input name="ratio" type="number" step="0.05" min="0.1" max="1" value="' + settings.ratio + '">' +
      '<label>איזה חלק מההצגות הולך לפרסומות הבית <small>(0.2 = 20%)</small></label>' +
      '<input name="house" type="number" step="0.05" min="0" max="0.9" value="' + settings.house_share + '">' +
      '<label>קרדיט פתיחה לאתר שאושר</label>' +
      '<input name="welcome" type="number" step="10" min="0" value="' + settings.welcome_credits + '">' +
      '<p class="note">אם משנים את היחס, כדאי לעדכן גם את הדף הראשי ("10 אצלכם ← 8 שלכם"), כדי שמה שכתוב שם יישאר נכון.</p>' +
      '<p style="margin:14px 0 0"><button class="btn">שמירה</button></p></form>';
    $('fSet').onsubmit = function (e) {
      e.preventDefault();
      var E = this.elements;
      act('p4p_admin_settings', { p_ratio: +E.ratio.value, p_house_share: +E.house.value, p_welcome: +E.welcome.value }, 'ההגדרות נשמרו.');
    };
  }
})();
