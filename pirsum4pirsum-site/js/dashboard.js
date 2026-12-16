/* האזור של החבר: כניסה בקישור במייל, האתרים שלו, הקוד להדבקה, הפרסומת שלו, והמספרים */
(function () {
  if (!sb) { notConfigured(); return; }
  var user = null;
  var ready = false;

  /* קישור שפג תוקפו או כבר נוצל: Supabase מחזיר לכאן עם הסבר בסוף הכתובת */
  var h = new URLSearchParams(location.hash.slice(1));
  if (h.get('error')) {
    say(/expired|invalid/i.test(h.get('error_description') || '')
      ? 'קישור הכניסה כבר נוצל או שפג תוקפו. שלחו לעצמכם קישור חדש.'
      : 'הכניסה לא הצליחה: ' + (h.get('error_description') || h.get('error')), 'err');
    history.replaceState(null, '', location.pathname);
  }

  /* ───── כניסה ───── */
  $('fEmail').addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = this.querySelector('button');
    btn.disabled = true;
    var email = $('email').value.trim();
    var r = await sb.auth.signInWithOtp({
      email: email,
      options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname }
    });
    btn.disabled = false;
    if (r.error) { say(errText(r.error), 'err'); return; }
    say('');
    $('sentTo').textContent = email;
    $('fEmail').hidden = true;
    $('sent').hidden = false;
  });
  $('back').addEventListener('click', function () { $('sent').hidden = true; $('fEmail').hidden = false; });
  $('logout').addEventListener('click', async function (e) { e.preventDefault(); await sb.auth.signOut(); });

  sb.auth.onAuthStateChange(function (_ev, session) {
    var u = session && session.user;
    if (ready && (u && u.id) === (user && user.id)) return;
    ready = true;
    /* אחרי לחיצה על הקישור: מנקים את פרטי הכניסה מהכתובת */
    if (u && /access_token|type=magiclink/.test(location.hash)) history.replaceState(null, '', location.pathname);
    user = u || null;
    $('login').hidden = !!user;
    $('app').hidden = !user;
    $('logout').hidden = !user;
    if (user) { $('who').textContent = 'מחובר כ-' + user.email; load(); }
  });

  /* ───── הוספת אתר ───── */
  $('fSite').addEventListener('submit', async function (e) {
    e.preventDefault();
    var url = $('sUrl').value.trim();
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    var v = parseInt($('sVisits').value, 10);
    var r = await sb.rpc('p4p_register_site', { p_name: $('sName').value, p_url: url, p_category: $('sCat').value, p_visits: isNaN(v) ? null : v });
    if (r.error) { say(errText(r.error), 'err'); return; }
    this.reset();
    $('addBox').open = false;
    say('האתר נשלח לאישור. בינתיים אפשר כבר להעלות את הפרסומת ולהדביק את הקוד.', 'note');
    load();
  });

  /* ───── הצגת האתרים ───── */
  async function load() {
    var s = await sb.from('p4p_sites').select('*').order('created_at');
    var a = await sb.from('p4p_ads').select('*').eq('is_house', false);
    var st = await sb.from('p4p_settings').select('ratio').single();
    if (s.error || a.error) { say(errText(s.error || a.error), 'err'); return; }
    var ratio = st.data ? Number(st.data.ratio) : 0.8;
    var box = $('sites');
    if (!s.data.length) {
      box.innerHTML = '<p class="card">עוד לא הוספתם אתר. מתחילים מהטופס למטה.</p>';
      $('addBox').open = true;
      return;
    }
    box.innerHTML = s.data.map(function (site) {
      var ad = a.data.find(function (x) { return x.site_id === site.id; }) || null;
      return siteCard(site, ad, ratio);
    }).join('');
    s.data.forEach(function (site) {
      var ad = a.data.find(function (x) { return x.site_id === site.id; }) || null;
      wire(site, ad);
      drawDaily(site.id);
    });
  }

  function snippet(key, size) {
    return '<div class="p4p-slot" data-key="' + key + '" data-size="' + size + '"></div>\n' +
      '<script src="' + C.SITE_URL + '/embed.js" async></' + 'script>';
  }

  function siteCard(site, ad, ratio) {
    var id = site.id;
    var live = site.last_served_at
      ? '<span style="color:var(--ok)">✓ הקוד באתר שלכם פעיל. בקשה אחרונה: ' + ago(site.last_served_at) + '</span>'
      : '<span style="color:var(--warn)">עוד לא זיהינו את הקוד באתר שלכם. אחרי שתדביקו אותו, היכנסו לאתר פעם אחת ורעננו כאן.</span>';
    if (site.last_served_at && Date.now() - new Date(site.last_served_at) > 48 * 3600e3) {
      live = '<span style="color:var(--stamp)">הקוד לא נטען כבר יותר מיומיים. אולי הוא הוסר מהאתר? בינתיים הפרסומת שלכם לא מוצגת אצל אחרים.</span>';
    }
    return '<div class="card" data-site="' + id + '">' +
      '<h3>' + esc(site.name) + tag(site.status) + '</h3>' +
      '<div class="muted" dir="ltr" style="text-align:right">' + esc(site.url) + '</div>' +
      (site.status === 'pending' ? '<p class="note">האתר ממתין לאישור. בדרך כלל זה לוקח עד יום עבודה. אחרי האישור תקבלו קרדיט פתיחה, והפרסומת שלכם תתחיל להופיע.</p>' : '') +
      (site.status === 'blocked' ? '<p class="err">האתר חסום' + (site.note ? ': ' + esc(site.note) : '') + '. לשאלות: ' + esc(C.CONTACT_EMAIL) + '</p>' : '') +

      '<div class="stats">' +
      '<div><b>' + num(site.credits) + '</b><span>הצגות שנשארו לכם</span></div>' +
      '<div><b>' + num(site.shown) + '</b><span>הצגתם לאחרים</span></div>' +
      '<div><b>' + num(site.received) + '</b><span>הפרסומת שלכם הוצגה</span></div>' +
      '<div><b>' + num(site.clicks_in) + '</b><span>לחיצות עליה</span></div></div>' +
      '<div class="bars" id="bars-' + id + '" aria-hidden="true"></div>' +
      '<p class="muted" style="margin:0">14 הימים האחרונים: <span style="color:var(--stamp)">■</span> הצגתם לאחרים · <span>■</span> הפרסומת שלכם הוצגה</p>' +
      '<p class="muted">כל הצגה אצלכם מוסיפה ' + ratio + ' הצגה של הפרסומת שלכם. ' + live + '</p>' +

      '<h4>1. הקוד להדבקה באתר</h4>' +
      '<p class="muted" style="margin:0 0 6px">מדביקים במקום שבו רוצים שהפרסומות יופיעו. אפשר את שניהם, באותו עמוד או בעמודים שונים.</p>' +
      '<label style="margin-top:6px">פס לרוחב העמוד</label><pre class="code">' + esc(snippet(site.site_key, 'banner')) + '</pre>' +
      '<button class="btn sm ghost" data-copy="banner">העתקה</button>' +
      '<label>כרטיס בצד (עד 300 פיקסלים)</label><pre class="code">' + esc(snippet(site.site_key, 'side')) + '</pre>' +
      '<button class="btn sm ghost" data-copy="side">העתקה</button>' +
      '<p class="muted">אתר בוורדפרס: מוסיפים ווידג\'ט מסוג "HTML מותאם אישית" ומדביקים בו. בוויקס: "הטמעת קוד".</p>' +

      '<h4>2. הפרסומת שלכם' + (ad ? tag(ad.status) : '') + '</h4>' +
      (ad && ad.status === 'rejected' ? '<p class="err">לא אושרה' + (ad.reject_reason ? ': ' + esc(ad.reject_reason) : '') + '. אפשר לתקן ולשלוח שוב.</p>' : '') +
      '<form class="adForm">' +
      '<label>כותרת <small>(עד 60 תווים)</small></label><input name="title" maxlength="60" required value="' + esc(ad ? ad.title : '') + '">' +
      '<label>משפט אחד <small>(עד 140 תווים, רשות)</small></label><textarea name="body" maxlength="140" rows="2">' + esc(ad ? ad.body : '') + '</textarea>' +
      '<label>לאן הלחיצה מובילה</label><input name="link" type="url" dir="ltr" required value="' + esc(ad ? ad.link_url : site.url) + '">' +
      '<label>תמונה <small>(רשות, מרובעת, עד 1MB)</small></label><input name="file" type="file" accept="image/png,image/jpeg,image/webp,image/gif">' +
      '<input name="image" type="hidden" value="' + esc(ad ? ad.image_url : '') + '">' +
      (ad && ad.image_url ? '<label style="font-weight:400"><input type="checkbox" name="noimg" style="width:auto"> להסיר את התמונה</label>' : '') +
      '<label>ככה זה ייראה אצל אחרים</label><div class="pv">' + adPreview(ad || { link_url: site.url }) + '</div>' +
      '<p style="margin:14px 0 0"><button class="btn">' + (ad ? 'שמירה ושליחה לאישור' : 'שליחה לאישור') + '</button></p>' +
      '<p class="muted">כל שינוי בפרסומת עובר אישור מחדש. עד שיאושר, היא לא מוצגת.</p>' +
      '</form></div>';
  }

  function wire(site, ad) {
    var card = document.querySelector('[data-site="' + site.id + '"]');
    card.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        navigator.clipboard.writeText(snippet(site.site_key, b.getAttribute('data-copy'))).then(function () {
          b.textContent = 'הועתק ✓';
          setTimeout(function () { b.textContent = 'העתקה'; }, 1600);
        });
      });
    });
    var f = card.querySelector('.adForm');
    var preview = function () {
      var img = f.elements.noimg && f.elements.noimg.checked ? '' : (f._local || f.elements.image.value);
      f.querySelector('.pv').innerHTML = adPreview({ title: f.elements.title.value, body: f.elements.body.value, link_url: f.elements.link.value, image_url: img });
    };
    ['input', 'change'].forEach(function (ev) { f.addEventListener(ev, preview); });
    f.elements.file.addEventListener('change', function () {
      var file = f.elements.file.files[0];
      f._local = file ? URL.createObjectURL(file) : null;
      preview();
    });
    f.addEventListener('submit', async function (e) {
      e.preventDefault();
      var btn = f.querySelector('button');
      btn.disabled = true;
      try {
        var img = f.elements.noimg && f.elements.noimg.checked ? '' : f.elements.image.value;
        if (f.elements.file.files[0]) img = await uploadImage(f.elements.file.files[0], user.id);
        var r = await sb.rpc('p4p_save_ad', { p_site: site.id, p_title: f.elements.title.value, p_body: f.elements.body.value, p_image: img, p_link: f.elements.link.value.trim() });
        if (r.error) throw r.error;
        say('הפרסומת נשלחה לאישור.', 'note');
        load();
      } catch (err) {
        say(errText(err), 'err');
        btn.disabled = false;
      }
    });
  }

  async function drawDaily(siteId) {
    var r = await sb.rpc('p4p_daily', { p_site: siteId, p_days: 14 });
    var el = $('bars-' + siteId);
    if (r.error || !el) return;
    var max = Math.max.apply(null, r.data.map(function (d) { return Math.max(d.shown, d.received); }).concat([1]));
    el.innerHTML = r.data.map(function (d) {
      var t = new Date(d.day).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
      return '<i title="' + t + ': הצגתם ' + d.shown + '" style="height:' + (d.shown / max * 100) + '%"></i>' +
             '<i class="r" title="' + t + ': הוצגתם ' + d.received + '" style="height:' + (d.received / max * 100) + '%"></i>';
    }).join('');
  }
})();
