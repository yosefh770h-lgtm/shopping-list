/* משותף ללוח הבקרה ולבק אופיס */
var C = window.P4P_CONFIG || {};
var sb = null;
if (C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase) {
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
}

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function num(n) { return Math.floor(Number(n) || 0).toLocaleString('he-IL'); }

function say(text, kind) {
  var m = $('msg');
  if (!m) return;
  m.innerHTML = text ? '<p class="' + (kind || 'note') + '">' + esc(text) + '</p>' : '';
  if (text) m.scrollIntoView({ block: 'nearest' });
}

/* הודעות השגיאה של Supabase באנגלית — מתרגמים את הנפוצות */
function errText(e) {
  var t = (e && (e.message || e.error_description)) || String(e);
  if (/rate limit|security purposes/i.test(t)) return 'נשלחו יותר מדי קודים. נסו שוב בעוד דקה.';
  if (/expired|invalid.*otp|token has expired/i.test(t)) return 'הקוד לא נכון או שפג תוקפו. אפשר לבקש קוד חדש.';
  if (/violates check constraint.*url/i.test(t)) return 'הכתובת צריכה להתחיל ב-https://';
  if (/violates check constraint.*title/i.test(t)) return 'הכותרת צריכה להיות באורך 2 עד 60 תווים.';
  if (/violates check constraint.*image/i.test(t)) return 'כתובת התמונה צריכה להתחיל ב-https://';
  if (/Failed to fetch|NetworkError/i.test(t)) return 'אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.';
  return t;
}

function ago(ts) {
  if (!ts) return null;
  var m = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
  if (m < 2) return 'עכשיו';
  if (m < 60) return 'לפני ' + m + ' דקות';
  var h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : 'לפני ' + h + ' שעות';
  var d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : 'לפני ' + d + ' ימים';
}

var STATUS = { pending: 'ממתין לאישור', approved: 'פעיל', blocked: 'חסום', rejected: 'לא אושר', paused: 'מושהה' };
function tag(s) { return '<span class="tag ' + esc(s) + '">' + esc(STATUS[s] || s) + '</span>'; }

function notConfigured() {
  say('האתר עוד לא מחובר למסד נתונים. צריך למלא את js/config.js (ראו README.md).', 'err');
}

/* העלאת תמונה לפרסומת: רק לתיקייה של המשתמש, עד 1MB */
async function uploadImage(file, uid) {
  if (!file) return null;
  if (file.size > 1024 * 1024) throw new Error('התמונה גדולה מ-1MB. אפשר להקטין אותה ולנסות שוב.');
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('אפשר להעלות רק PNG, JPG, WEBP או GIF.');
  var ext = file.type.split('/')[1].replace('jpeg', 'jpg');
  var path = uid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + '.' + ext;
  var r = await sb.storage.from('p4p-ads').upload(path, file, { contentType: file.type });
  if (r.error) throw r.error;
  return sb.storage.from('p4p-ads').getPublicUrl(path).data.publicUrl;
}

/* איך הפרסומת תיראה אצל אחרים — אותו מבנה כמו ב-embed.js */
function adPreview(a) {
  var dom = String(a.link_url || '').replace(/^https?:\/\/(www\.)?([^/?#]+).*$/, '$2');
  return '<div style="font-size:11px;color:#8a8579;display:flex;justify-content:space-between;margin:0 2px 3px"><span>פרסומת</span><span>פרסום 4 פרסום</span></div>' +
    '<div style="display:flex;gap:12px;align-items:center;background:#fff;border:1px solid #e3ddd0;border-radius:6px;padding:10px 12px">' +
    (a.image_url ? '<img src="' + esc(a.image_url) + '" alt="" style="flex:none;width:72px;height:72px;border-radius:4px;object-fit:cover">' : '') +
    '<span style="min-width:0"><b style="display:block;font-size:15px">' + esc(a.title || 'הכותרת שלכם') + '</b>' +
    (a.body ? '<span style="display:block;font-size:13px;color:#555">' + esc(a.body) + '</span>' : '') +
    '<span style="display:block;font-size:12px;color:#c8321e;direction:ltr;text-align:right">' + esc(dom) + '</span></span></div>';
}
