"""דפי מחיר פתוחים לגוגל: "כמה עולה חלב בבני ברק, ואיפה הכי זול היום".

הדפים נבנים מהמאגר המקומי (אותם מחירים שהרשתות מפרסמות לפי חוק קידום התחרות בענף המזון) ומוגשים כ-HTML רגיל,
כדי שגוגל יקרא את המחירים בלי להריץ קוד. הכתובת באתר: www.yamshopping.com/api/prices/mechir/... (דרך ה-rewrite הקיים
של /api/prices ב-vercel.json, בלי לשנות את Caddy). robots.txt פותח לגוגל רק את /api/prices/mechir/.

    GET /mechir/                         כל המוצרים והערים
    GET /mechir/<מוצר>                   המחיר בכל הארץ, לפי רשת
    GET /mechir/<מוצר>/<עיר>              המחיר בכל סניף בעיר, הכי זול קודם
    GET /mechir/ir/<עיר>                 סל מוצרים בסיסי בעיר: איפה כל מוצר הכי זול
    GET /mechir/reshet/<רשת>             רשת: הסניפים שלה בכל עיר ומחירי סל בסיסי
    GET /mechir/reshet/<רשת>/<עיר>        הסניפים של הרשת בעיר ומחירי הסל בהם
    GET /mechir/sal-mishpacha/<עיר>       כמה עולה סל חודשי לזוג / 4 / 8 נפשות בעיר (מחיר רגיל נפוץ, בלי מבצעים)
    GET /mechir/hashvaa/<רשת>/<רשת>      השוואת מחירים בין שתי רשתות: אותו ברקוד, המחיר הרגיל הנפוץ בכל רשת
    GET /mechir/sitemap.xml              מפת אתר לגוגל

מוצגות רק רשתות שהמנהל פתח למשתמשים בבק אופיס (public + hidden), לפי ההגדרה שהאוסף שומר במאגר (meta: visible).
כל דף נשמר בזיכרון חצי שעה, כך שסריקה של גוגל לא מעמיסה על המאגר.
"""
import datetime as dt
import html
import json
import os
import re
import threading
import time
from urllib.parse import quote
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse, Response

from . import chains as C

BASE = os.environ.get("SEO_BASE", "https://www.yamshopping.com/api/prices/mechir").rstrip("/")
SITE = "https://www.yamshopping.com"
TTL = int(os.environ.get("SEO_CACHE_SEC", "1800"))
TOP_CITIES = int(os.environ.get("SEO_CITIES", "40"))
MIN_CITY_STORES = 3
# ערים שמקבלות דף גם כשיש בהן מעט סניפים (קהל היעד של האתר). השמות כמו אחרי norm_city.
ALWAYS_CITIES = ["בני ברק", "ירושלים", "בית שמש", "מודיעין עילית", "ביתר עילית", "אלעד", "עמנואל",
                 "רכסים", "קריית יערים", "צפת", "אשדוד", "נתיבות", "אופקים", "חריש", "טבריה", "חיפה"]
TZ = ZoneInfo("Asia/Jerusalem")

# (כתובת, שם בדף, מה מחפשים בקבצי הרשתות). הסדר הוא הסדר בדפים
PRODUCTS = [
    ("chalav", "חלב 3%", "חלב טרי 3%"),
    ("beitzim", "ביצים", "ביצים"),
    ("lechem", "לחם אחיד", "לחם אחיד"),
    ("chala", "חלה", "חלה"),
    ("cottage", "קוטג'", "קוטג"),
    ("gvina-tzehuba", "גבינה צהובה", "גבינה צהובה"),
    ("gvina-levana", "גבינה לבנה", "גבינה לבנה"),
    ("chemaa", "חמאה", "חמאה"),
    ("yogurt", "יוגורט", "יוגורט"),
    ("shamenet-metuka", "שמנת מתוקה", "שמנת מתוקה"),
    ("shemen-kanola", "שמן קנולה", "שמן קנולה"),
    ("shemen-zayit", "שמן זית", "שמן זית"),
    ("sukar", "סוכר", "סוכר לבן"),
    ("kemach", "קמח", "קמח לבן"),
    ("orez", "אורז", "אורז"),
    ("spageti", "ספגטי", "ספגטי"),
    ("ptitim", "פתיתים", "פתיתים"),
    ("kafe-names", "קפה נמס", "קפה נמס"),
    ("te", "תה", "תה"),
    ("shoko", "שוקו", "שוקו"),
    ("tchina", "טחינה גולמית", "טחינה גולמית"),
    ("tuna", "טונה", "טונה"),
    ("cornflakes", "קורנפלקס", "קורנפלקס"),
    ("bamba", "במבה", "במבה"),
    ("bisli", "ביסלי", "ביסלי"),
    ("dvash", "דבש", "דבש"),
    ("mitz-anavim", "מיץ ענבים", "מיץ ענבים"),
    ("mayim-mineralim", "מים מינרליים", "מים מינרלים"),
    ("coca-cola", "קוקה קולה", "קוקה קולה"),
    ("nerot-shabbat", "נרות שבת", "נרות שבת"),
    ("chitulim", "חיתולים", "חיתולים"),
    ("magavonim", "מגבונים לחים", "מגבונים"),
    ("neyar-toalet", "נייר טואלט", "נייר טואלט"),
    ("nozel-kelim", "נוזל כלים", "נוזל כלים"),
    ("avkat-kvisa", "אבקת כביסה", "אבקת כביסה"),
    # מכאן: מוצרים שמקבלים דף מחיר משלהם (ארצי ובכל עיר), אבל לא נכנסים לטבלת הסל בדפי העיר והרשת — כדי שהדפים האלה יישארו מהירים
    ("shamenet-chamutza", "שמנת חמוצה", "שמנת חמוצה"),
    ("gvinat-shamenet", "גבינת שמנת", "גבינת שמנת"),
    ("margarina", "מרגרינה", "מרגרינה"),
    ("chumus", "חומוס", "חומוס"),
    ("mayonez", "מיונז", "מיונז"),
    ("ketchup", "קטשופ", "קטשופ"),
    ("zeitim", "זיתים", "זיתים"),
    ("itriyot", "אטריות", "אטריות"),
    ("kuskus", "קוסקוס", "קוסקוס"),
    ("pasta", "פסטה", "פסטה"),
    ("adashim", "עדשים", "עדשים"),
    ("sheuit", "שעועית", "שעועית"),
    ("shmarim", "שמרים", "שמרים"),
    ("avkat-afiya", "אבקת אפייה", "אבקת אפייה"),
    ("melach", "מלח", "מלח ים דק"),
    ("pilpel-shachor", "פלפל שחור", "פלפל שחור"),
    ("paprika", "פפריקה", "פפריקה"),
    ("sukar-chum", "סוכר חום", "סוכר חום"),
    ("shokolad", "שוקולד חלב", "שוקולד חלב"),
    ("vaflim", "ופלים", "ופלים"),
    ("prichiyot", "פריכיות", "פריכיות"),
    ("granola", "גרנולה", "גרנולה"),
    ("mimrach-shokolad", "ממרח שוקולד", "ממרח שוקולד"),
    ("kafe-turki", "קפה טורקי", "קפה טורקי"),
    ("mitz-tapuzim", "מיץ תפוזים", "מיץ תפוזים"),
    ("soda", "סודה", "סודה"),
    ("yayin-kiddush", "יין לקידוש", "יין לקידוש"),
    ("gefilte", "גפילטע פיש", "גפילטע"),
    ("shnitzel", "שניצל", "שניצל עוף"),
    ("naknikiyot", "נקניקיות", "נקניקיות"),
    ("materna", "תמ״ל מטרנה", "מטרנה"),
    ("shampoo", "שמפו", "שמפו לשיער"),
    ("mishchat-shinayim", "משחת שיניים", "משחת שיניים"),
    ("merakech-kvisa", "מרכך כביסה", "מרכך כביסה"),
    ("akunomika", "אקונומיקה", "אקונומיקה"),
    ("sakiyot-ashpa", "שקיות אשפה", "שקיות אשפה"),
    ("magavot-neyar", "מגבות נייר", "מגבות נייר"),
    ("neyar-kesef", "נייר כסף", "רדיד אלומיניום"),
]
BASKET = PRODUCTS[:35]  # הסל הבסיסי שבטבלאות של דפי העיר והרשת
BY_SLUG = {p[0]: p for p in PRODUCTS}

router = APIRouter()
_cache, _cache_lock = {}, threading.Lock()


def _api():
    from . import api  # אחרי שה-API נטען (api.py מייבא את הקובץ הזה)
    return api


def cached(key, ttl, make):
    t = time.monotonic()
    with _cache_lock:
        hit = _cache.get(key)
        if hit and t - hit[0] < ttl:
            return hit[1]
    val = make()
    with _cache_lock:
        if len(_cache) > 4000:
            _cache.clear()
        _cache[key] = (t, val)
    return val


def clear_cache():
    with _cache_lock:
        _cache.clear()


# ---------- נתונים ----------

def visible_chains(c):
    """הרשתות שהמשתמשים רואים, לפי מה שהאוסף שמר מהבק אופיס. בלי הגדרה שמורה — אף רשת (כמו ברירת המחדל באתר)."""
    try:
        row = c.execute("select v from meta where k = 'visible'").fetchone()
        cfg = json.loads(row[0]) if row else {}
    except Exception:
        cfg = {}
    chains = [r[0] for r in c.execute("select distinct chain from stores")]
    off = C.inactive(c, int(time.time()))
    return {ch for ch in chains if C.visible(cfg, ch) and ch not in off}


def city_slug(city):
    return _api().norm_city(city).replace(" ", "-")


def slug_city(slug):
    return _api().norm_city((slug or "").replace("-", " "))


def top_cities(c):
    """הערים עם הכי הרבה סניפים (של רשתות גלויות, שיש בהם מחירים), ועוד ALWAYS_CITIES כשיש בהן לפחות סניף אחד."""
    def make():
        vis = visible_chains(c)
        if not vis:
            return []
        rows = c.execute(f"""select min(city) city, count(*) n from stores s
                             where city <> '' and coalesce(online, 0) = 0 and chain in ({','.join('?' * len(vis))})
                               and exists (select 1 from prices p where p.store = s.id)
                             group by ncity(city) order by n desc""", tuple(vis)).fetchall()
        norm = _api().norm_city
        always = {norm(x) for x in ALWAYS_CITIES}
        out = [(r["city"], r["n"]) for r in rows if r["n"] >= MIN_CITY_STORES][:TOP_CITIES]
        have = {norm(cn) for cn, _ in out}
        out += [(r["city"], r["n"]) for r in rows if norm(r["city"]) in always and norm(r["city"]) not in have]
        return out
    return cached(("cities",), TTL, make)


def city_stores(c, city):
    vis = visible_chains(c)
    if not vis:
        return []
    rows = c.execute(f"""select * from stores s where ncity(city) = ? and coalesce(online, 0) = 0
                         and chain in ({','.join('?' * len(vis))}) and exists (select 1 from prices p where p.store = s.id)""",
                     (_api().norm_city(city), *vis)).fetchall()
    return rows


def offers(c, codes, sid):
    """לכל ברקוד: המחיר בכל סניף (מהזול ליקר), עם מבצע לכולם אם יש ליחידה אחת."""
    api = _api()
    if not codes or not sid:
        return {}
    out = {}
    for i in range(0, len(sid), 400):
        part = sid[i:i + 400]
        for r in c.execute(f"""select p.store, i.code, i.name, p.price, p.updated_at from items i join prices p on p.item = i.id
                               where i.code in ({','.join('?' * len(codes))}) and p.store in ({','.join('?' * len(part))})""",
                           (*codes, *part)):
            out.setdefault(r["code"], []).append(dict(r))
    promos = api.active_promos(c, sid[:900], list(out)) if len(sid) <= 900 else {}
    for code, rows in out.items():
        for r in rows:
            pay, _, deal = api.cost(r["price"], 1, promos.get((r["store"], code)))
            r["pay"], r["deal"] = pay, deal
        rows.sort(key=lambda r: r["pay"])
    return out


def common_name(rows):
    names = {}
    for r in rows:
        names[r["name"]] = names.get(r["name"], 0) + 1
    return max(names, key=names.get)


def product_in_city(c, slug, city):
    """הנתונים לדף מוצר בעיר: כמה מוצרים מתאימים, ולכל אחד המחיר בכל סניף."""
    api = _api()
    _, _, q = BY_SLUG[slug]
    srows = city_stores(c, city)
    if not srows:
        return None
    sid = [r["id"] for r in srows]
    by_id = {r["id"]: r for r in srows}
    codes = api.candidates(c, q, k=8, stores=sid)
    of = offers(c, codes, sid)
    prods = []
    for n, code in enumerate(codes):
        rows = of.get(code)
        if rows:
            prods.append({"code": code, "name": common_name(rows), "rows": rows, "rank": n})
    if not prods:
        return None
    # המוצר הראשי: זה שנמכר בהכי הרבה סניפים בעיר (ובתיקו — זה שהכי מתאים לחיפוש)
    prods.sort(key=lambda p: (-len({r["store"] for r in p["rows"]}), p["rank"]))
    return {"stores": by_id, "products": prods[:6], "city": srows[0]["city"], "n_stores": len(srows)}


def product_national(c, slug):
    api = _api()
    _, _, q = BY_SLUG[slug]
    vis = visible_chains(c)
    if not vis:
        return None
    srows = c.execute(f"select * from stores where coalesce(online, 0) = 0 and chain in ({','.join('?' * len(vis))})", tuple(vis)).fetchall()
    by_id = {r["id"]: r for r in srows}
    codes = api.candidates(c, q, k=6)
    prods = []
    for n, code in enumerate(codes):
        rows = [dict(r) for r in c.execute("""select p.store, i.name, p.price, p.updated_at from items i join prices p on p.item = i.id
                                               where i.code = ?""", (code,)) if r["store"] in by_id]
        if rows:
            rows.sort(key=lambda r: r["price"])
            prods.append({"code": code, "name": common_name(rows), "rows": rows, "rank": n})
    if not prods:
        return None
    prods.sort(key=lambda p: (-len(p["rows"]), p["rank"]))
    return {"stores": by_id, "products": prods[:5]}


def chain_slug(name):
    return re.sub(r"[\s/|]+", "-", (name or "").strip()).strip("-")


def chain_groups(c):
    """הסניפים (הפיזיים, עם מחירים) של כל רשת גלויה, לפי השם שמוצג למשתמשים — כל תת-רשת לבד (יש חסד, שופרסל דיל...)."""
    def make():
        vis = visible_chains(c)
        if not vis:
            return {}
        api = _api()
        groups = {}
        for s in c.execute(f"""select * from stores s where coalesce(online, 0) = 0 and chain in ({','.join('?' * len(vis))})
                               and exists (select 1 from prices p where p.store = s.id)""", tuple(vis)):
            name = api.shown_chain(s["chain"], s["sub_chain"], s["name"])
            if chain_slug(name):
                groups.setdefault(name, []).append(s)
        return groups
    return cached(("chains",), TTL, make)


def chain_by_slug(c, slug):
    for name, rows in chain_groups(c).items():
        if chain_slug(name) == slug:
            return name, rows
    return None, None


def chain_cities(rows):
    """{עיר מנורמלת: (השם להצגה, הסניפים)} מהעיר עם הכי הרבה סניפים."""
    norm = _api().norm_city
    out = {}
    for s in rows:
        if (s["city"] or "").strip():
            out.setdefault(norm(s["city"]), (s["city"], []))[1].append(s)
    return dict(sorted(out.items(), key=lambda kv: -len(kv[1][1])))


# ---------- HTML ----------

def e(s):
    return html.escape(str(s or ""), quote=True)


def money(x):
    return f"₪{x:,.2f}".replace(".00", "")


def day_of(ts):
    if not ts:
        return ""
    d = dt.datetime.fromtimestamp(ts, TZ)
    return d.strftime("%d.%m.%Y")


def store_label(s):
    api = _api()
    chain = api.shown_chain(s["chain"], s["sub_chain"], s["name"])
    branch = (s["name"] or "").strip()
    return chain, branch if branch and api.norm(branch) != api.norm(chain) else "", (s["address"] or "").strip()


def url(*parts):
    return BASE + "/" + "/".join(quote(p, safe="-") for p in parts if p)


CSS = """
:root{--bg:#f6f3ec;--card:#fffdf7;--text:#23231f;--muted:#5f5f55;--accent:#1e3a5f;--line:#e3ddcf;--good:#1d6b3a;--soft:#eef4ea}
@media (prefers-color-scheme:dark){:root{--bg:#0d1118;--card:#161a22;--text:#e6e6da;--muted:#98a0ad;--accent:#9db8e0;--line:#2a303b;--good:#7fd19b;--soft:#16261c}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:Heebo,Arial,sans-serif;line-height:1.7}
header{background:#1e3a5f;color:#fff;padding:10px 16px}
header a{color:#fff;text-decoration:none;display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:18px}
header img{border-radius:50%}
main{max-width:760px;margin:20px 16px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px 18px}
@media (min-width:800px){main{margin-inline:auto}}
h1{font-size:26px;line-height:1.3;margin:0 0 8px;color:var(--accent)}
h2{font-size:19px;margin:26px 0 8px;color:var(--accent)}
p,li{font-size:16px}
a{color:var(--accent)}
a:focus-visible{outline:3px solid #ffd166;outline-offset:2px}
.crumbs{font-size:14px;color:var(--muted);margin:0 0 10px}
.best{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:12px 0;font-size:17px}
.best b{color:var(--good)}
.tbl{width:100%;border-collapse:collapse;font-size:15px}
.tbl th,.tbl td{text-align:start;padding:8px 6px;border-bottom:1px solid var(--line);vertical-align:top}
.tbl th{font-size:13.5px;color:var(--muted);font-weight:600}
.tbl td.p{white-space:nowrap;font-weight:700}
.tbl tr:first-child td.p{color:var(--good)}
.sub{display:block;color:var(--muted);font-size:13.5px}
.deal{display:inline-block;background:#fff3cd;color:#6b4e00;border-radius:6px;padding:0 6px;font-size:13px;margin-top:2px}
.cta{display:block;text-align:center;background:#1e3a5f;color:#fff;text-decoration:none;font-weight:700;font-size:17px;border-radius:12px;padding:12px 16px;margin:18px 0}
.chips{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
.chips a{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:3px 12px;text-decoration:none;font-size:14.5px}
.muted{color:var(--muted);font-size:14px}
.wrap{overflow-x:auto}
footer{text-align:center;padding:4px 16px 32px}
"""

LEGAL = ("המחירים לקוחים מקבצי המחירים שהרשתות מפרסמות לפי חוק קידום התחרות בענף המזון (שקיפות מחירים), "
         "כפי שפורסמו ביום שמופיע ליד כל מחיר. ייתכנו הבדלים בין המחיר כאן למחיר בחנות, והמחיר המחייב הוא המחיר בקופה. "
         "מבצעים מוצגים רק כשהם לכל הלקוחות וליחידה אחת (בלי מועדון ובלי כרטיס אשראי מסוים).")


def page(title, desc, canon, body, crumbs, ld=None):
    bc = {"@context": "https://schema.org", "@type": "BreadcrumbList",
          "itemListElement": [{"@type": "ListItem", "position": n + 1, "name": name, "item": href} for n, (name, href) in enumerate(crumbs)]}
    lds = [bc] + ([ld] if ld else [])
    ld_html = "".join('<script type="application/ld+json">' + json.dumps(x, ensure_ascii=False).replace("</", "<\\/") + "</script>" for x in lds)
    nav = " › ".join(f'<a href="{e(h)}">{e(n)}</a>' for n, h in crumbs[:-1]) + (" › " if len(crumbs) > 1 else "") + e(crumbs[-1][0])
    return f"""<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(canon)}">
<meta name="theme-color" content="#1e3a5f">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/icons/app-apple-180.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ים שופינג YamShopping">
<meta property="og:locale" content="he_IL">
<meta property="og:url" content="{e(canon)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{SITE}/icons/og-image-2.jpg">
{ld_html}
<style>{CSS}</style>
</head>
<body>
<header><a href="/"><img src="/logo.png" alt="" width="36" height="36">ים שופינג · השוואת מחירים</a></header>
<main>
<p class="crumbs">{nav}</p>
{body}
<p class="muted">{e(LEGAL)}</p>
</main>
<footer class="muted">© כל הזכויות שמורות ל-YAMSHOPPING2026 · <a href="/terms.html">תנאי שימוש</a> · <a href="/privacy.html">מדיניות פרטיות</a> · <a href="/accessibility.html">הצהרת נגישות</a></footer>
</body>
</html>"""


def html_response(text, status=200):
    return HTMLResponse(text, status_code=status)


def not_found(msg="הדף לא נמצא"):
    body = f'<h1>{e(msg)}</h1><p>אפשר לבחור מוצר ועיר מהרשימה:</p><a class="cta" href="{e(BASE)}/">לכל דפי המחירים</a>'
    return html_response(page(msg + " | ים שופינג", msg, BASE + "/", body, [("ים שופינג", SITE + "/"), (msg, BASE + "/")]), 404)


def chips(items):
    return '<ul class="chips">' + "".join(f'<li><a href="{e(h)}">{e(n)}</a></li>' for n, h in items) + "</ul>"


def offer_ld(name, rows, canon):
    prices = [r.get("pay", r["price"]) for r in rows]
    return {"@context": "https://schema.org", "@type": "Product", "name": name,
            "offers": {"@type": "AggregateOffer", "priceCurrency": "ILS", "lowPrice": f"{min(prices):.2f}",
                       "highPrice": f"{max(prices):.2f}", "offerCount": len(prices), "url": canon}}


def render_city_product(c, slug, city_s):
    _, title, _ = BY_SLUG[slug]
    city = slug_city(city_s)
    d = product_in_city(c, slug, city)
    if not d:
        return None
    city = d["city"]
    canon = url(slug, city_slug(city))
    main, stores = d["products"][0], d["stores"]
    seen, lines = set(), []
    for r in main["rows"]:  # סניף אחד לכל שורה, הכי זול קודם
        if r["store"] in seen:
            continue
        seen.add(r["store"])
        lines.append(r)
    best = lines[0]
    bchain, bbranch, baddr = store_label(stores[best["store"]])
    newest = max(r["updated_at"] for p in d["products"] for r in p["rows"])
    trs = []
    for r in lines[:25]:
        ch, br, ad = store_label(stores[r["store"]])
        deal = f'<span class="deal">מבצע: {e(r["deal"]["text"])}</span>' if r.get("deal") else ""
        trs.append(f'<tr><td>{e(ch)}<span class="sub">{e(" · ".join(x for x in (br, ad) if x))}</span>{deal}</td>'
                   f'<td class="p">{money(r["pay"])}</td><td class="muted">{day_of(r["updated_at"])}</td></tr>')
    others = []
    for p in d["products"][1:]:
        r = p["rows"][0]
        ch, br, _ = store_label(stores[r["store"]])
        others.append(f'<tr><td>{e(p["name"])}</td><td class="p">{money(r["pay"])}</td><td>{e(ch)}<span class="sub">{e(br)}</span></td></tr>')
    other_html = ""
    if others:
        other_html = ('<h2>עוד סוגים של ' + e(title) + ' ב' + e(city) + '</h2><div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>הכי זול</th><th>איפה</th></tr>'
                      + "".join(others) + "</table></div>")
    near = [(f"{title} ב{cn}", url(slug, city_slug(cn))) for cn, _ in top_cities(c) if _api().norm_city(cn) != _api().norm_city(city)][:12]
    more = [(t, url(s, city_slug(city))) for s, t, _ in PRODUCTS if s != slug]
    body = f"""<h1>מחיר {e(title)} ב{e(city)} — איפה הכי זול היום</h1>
<p>השוואה של {len(lines)} סניפים ב{e(city)} שמפרסמים מחירים, לפי המחיר העדכני של כל סניף.</p>
<div class="best">הכי זול כרגע: <b>{money(best["pay"])}</b> ב{e(bchain)}{e(" " + bbranch if bbranch else "")}{e(", " + baddr if baddr else "")}<span class="sub">{e(main["name"])} · ברקוד {e(main["code"])}</span></div>
<h2>{e(main["name"])}: המחיר בכל סניף</h2>
<div class="wrap"><table class="tbl"><tr><th>רשת וסניף</th><th>מחיר</th><th>עודכן</th></tr>{"".join(trs)}</table></div>
{other_html}
<a class="cta" href="/?src=mechir">להשוות את כל רשימת הקניות שלי ב{e(city)}</a>
<h2>{e(title)} בערים אחרות</h2>{chips(near)}
<h2>עוד מחירים ב{e(city)}</h2>{chips(more)}
<p><a href="{e(url("ir", city_slug(city)))}">סל קניות בסיסי ב{e(city)}: איפה כל מוצר הכי זול</a></p>
<p class="muted">עודכן לאחרונה: {day_of(newest)}</p>"""
    desc = (f"כמה עולה {title} ב{city}? הכי זול היום {money(best['pay'])} ב{bchain}. "
            f"השוואת מחיר {title} ב-{len(lines)} סניפים ב{city}, לפי קבצי המחירים של הרשתות.")
    return page(f"מחיר {title} ב{city} – איפה הכי זול היום | ים שופינג", desc, canon, body,
                [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), (title, url(slug)), (city, canon)],
                offer_ld(main["name"], lines, canon))


def render_product(c, slug):
    _, title, _ = BY_SLUG[slug]
    d = product_national(c, slug)
    if not d:
        return None
    canon = url(slug)
    main, stores = d["products"][0], d["stores"]
    per_chain = {}
    for r in main["rows"]:
        s = stores[r["store"]]
        ch = _api().shown_chain(s["chain"], s["sub_chain"], s["name"])
        per_chain.setdefault(ch, []).append(r["price"])
    chain_rows = sorted(((ch, min(v), sorted(v)[len(v) // 2], len(v)) for ch, v in per_chain.items()), key=lambda x: x[1])
    trs = "".join(f'<tr><td>{e(ch)}</td><td class="p">{money(lo)}</td><td>{money(med)}</td><td class="muted">{n}</td></tr>'
                  for ch, lo, med, n in chain_rows[:30])
    prices = [r["price"] for r in main["rows"]]
    others = "".join(f'<tr><td>{e(p["name"])}</td><td class="p">{money(p["rows"][0]["price"])}</td><td>{money(p["rows"][len(p["rows"]) // 2]["price"])}</td></tr>'
                     for p in d["products"][1:])
    other_html = ('<h2>עוד סוגים</h2><div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>הכי זול</th><th>מחיר נפוץ</th></tr>' + others + "</table></div>") if others else ""
    cities = [(f"{title} ב{cn}", url(slug, city_slug(cn))) for cn, _ in top_cities(c)]
    newest = max(r["updated_at"] for r in main["rows"])
    body = f"""<h1>מחיר {e(title)} — השוואה בין הרשתות</h1>
<div class="best">{e(main["name"])}: הכי זול <b>{money(prices[0])}</b>, מחיר נפוץ {money(prices[len(prices) // 2])}, ביקר ביותר {money(prices[-1])}<span class="sub">לפי {len(prices)} סניפים · ברקוד {e(main["code"])}</span></div>
<h2>לפי רשת</h2>
<div class="wrap"><table class="tbl"><tr><th>רשת</th><th>הכי זול</th><th>מחיר נפוץ</th><th>סניפים</th></tr>{trs}</table></div>
{other_html}
<h2>איפה הכי זול בעיר שלך?</h2>{chips(cities)}
<a class="cta" href="/?src=mechir">להשוות את כל רשימת הקניות שלי</a>
<p class="muted">עודכן לאחרונה: {day_of(newest)}</p>"""
    desc = f"כמה עולה {title}? {main['name']} מ-{money(prices[0])}. השוואת מחיר {title} בין כל רשתות הסופר, ואיפה הכי זול בכל עיר."
    return page(f"מחיר {title} בסופר – השוואה בין הרשתות | ים שופינג", desc, canon, body,
                [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), (title, canon)], offer_ld(main["name"], main["rows"], canon))


def render_city(c, city_s):
    city = slug_city(city_s)
    srows = city_stores(c, city)
    if not srows:
        return None
    city = srows[0]["city"]
    canon = url("ir", city_slug(city))
    trs, total = [], 0.0
    for slug, title, _ in BASKET:
        d = cached(("pc", slug, _api().norm_city(city)), TTL, lambda s=slug: product_in_city(c, s, city))
        if not d:
            continue
        main = d["products"][0]
        r = main["rows"][0]
        ch, br, _ = store_label(d["stores"][r["store"]])
        total += r["pay"]
        trs.append(f'<tr><td><a href="{e(url(slug, city_slug(city)))}">{e(title)}</a><span class="sub">{e(main["name"])}</span></td>'
                   f'<td class="p">{money(r["pay"])}</td><td>{e(ch)}<span class="sub">{e(br)}</span></td></tr>')
    if not trs:
        return None
    body = f"""<h1>מחירים בסופר ב{e(city)} — איפה כל מוצר הכי זול</h1>
<p>{len(srows)} סניפים ב{e(city)} מפרסמים מחירים. לכל מוצר בסל: הסניף שבו הוא הכי זול היום.</p>
<div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>הכי זול</th><th>איפה</th></tr>{"".join(trs)}</table></div>
<p class="muted">כדי לדעת באיזה סניף כל הרשימה שלכם יוצאת הכי זולה (ולא רק כל מוצר לבד), משווים את הרשימה כולה:</p>
<a class="cta" href="/?src=mechir">להשוות את כל רשימת הקניות שלי ב{e(city)}</a>
<h2>עוד מחירים ב{e(city)}</h2>{chips([(t, url(s, city_slug(city))) for s, t, _ in PRODUCTS[len(BASKET):]])}
<h2>ערים נוספות</h2>{chips([(cn, url("ir", city_slug(cn))) for cn, _ in top_cities(c) if _api().norm_city(cn) != _api().norm_city(city)])}"""
    desc = f"מחירים בסופר ב{city}: איפה הכי זול היום חלב, ביצים, לחם ועוד {len(trs)} מוצרים, לפי קבצי המחירים של {len(srows)} סניפים."
    return page(f"מחירים בסופר ב{city} – איפה הכי זול היום | ים שופינג", desc, canon, body,
                [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), (city, canon)])


NOT_AFFILIATED = ("ים שופינג הוא אתר השוואת מחירים עצמאי, ואינו קשור לרשת {name} ואינו פועל מטעמה. "
                  "שם הרשת מופיע רק כדי לתאר את המחירים שהיא עצמה מפרסמת.")


def branch_rows(stores):
    trs = []
    for s in sorted(stores, key=lambda s: (s["name"] or "")):
        _, br, ad = store_label(s)
        trs.append(f'<tr><td>{e(br or "סניף")}</td><td>{e(ad)}</td></tr>')
    return '<div class="wrap"><table class="tbl"><tr><th>סניף</th><th>כתובת</th></tr>' + "".join(trs) + "</table></div>"


def render_chain(c, slug):
    name, rows = chain_by_slug(c, slug)
    if not name:
        return None
    canon = url("reshet", slug)
    ids = {s["id"] for s in rows}
    trs = []
    for pslug, title, _ in BASKET:
        d = cached(("pn", pslug), TTL, lambda s=pslug: product_national(c, s))
        if not d:
            continue
        for p in d["products"]:
            mine = sorted(r["price"] for r in p["rows"] if r["store"] in ids)
            if mine:
                trs.append(f'<tr><td><a href="{e(url(pslug))}">{e(title)}</a><span class="sub">{e(p["name"])}</span></td>'
                           f'<td class="p">{money(mine[0])}</td><td>{money(mine[len(mine) // 2])}</td></tr>')
                break
    cities = chain_cities(rows)
    city_chips = [(f"{name} ב{cn} ({len(st)})", url("reshet", slug, city_slug(cn))) for cn, st in cities.values()]
    price_html = ("<h2>מחירי סל בסיסי ב" + e(name) + "</h2><p class=\"muted\">המחיר הנמוך והמחיר הנפוץ בין הסניפים של הרשת, לפי המחיר הרגיל על המדף.</p>"
                  '<div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>הכי נמוך ברשת</th><th>מחיר נפוץ ברשת</th></tr>'
                  + "".join(trs) + "</table></div>") if trs else ""
    others = [(n, url("reshet", chain_slug(n))) for n in sorted(chain_groups(c)) if n != name]
    vs = [pair_link(x, y) for x, y in pairs(c) if name in (x, y)]
    body = f"""<h1>{e(name)} — סניפים ומחירים</h1>
<p>{len(rows)} סניפים של {e(name)} ב-{len(cities)} ערים מפרסמים מחירים. בחרו עיר כדי לראות את הסניפים בה ואת המחירים.</p>
<h2>סניפי {e(name)} לפי עיר</h2>{chips(city_chips)}
{price_html}
<a class="cta" href="/?src=reshet">להשוות את כל רשימת הקניות שלי בין הרשתות</a>
{"<h2>השוואת מחירים מול רשתות אחרות</h2>" + chips(vs) if vs else ""}
<h2>רשתות נוספות</h2>{chips(others)}
<p class="muted">{e(NOT_AFFILIATED.format(name=name))}</p>"""
    desc = f"סניפי {name} ב-{len(cities)} ערים ומחירים עדכניים של חלב, ביצים, לחם ועוד, לפי קבצי המחירים שהרשת מפרסמת."
    return page(f"{name} – סניפים ומחירים עדכניים | ים שופינג", desc, canon, body,
                [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), (name, canon)])


def render_chain_city(c, slug, city_s):
    name, rows = chain_by_slug(c, slug)
    if not name:
        return None
    hit = chain_cities(rows).get(slug_city(city_s))
    if not hit:
        return None
    city, stores = hit
    canon = url("reshet", slug, city_slug(city))
    ids = {s["id"] for s in stores}
    trs = []
    for pslug, title, _ in BASKET:
        d = cached(("pc", pslug, _api().norm_city(city)), TTL, lambda s=pslug: product_in_city(c, s, city))
        if not d:
            continue
        for p in d["products"]:
            mine = [r for r in p["rows"] if r["store"] in ids]
            if mine:
                r = mine[0]
                _, br, _ = store_label(d["stores"][r["store"]])
                deal = f'<span class="deal">מבצע: {e(r["deal"]["text"])}</span>' if r.get("deal") else ""
                trs.append(f'<tr><td><a href="{e(url(pslug, city_slug(city)))}">{e(title)}</a><span class="sub">{e(p["name"])}</span>{deal}</td>'
                           f'<td class="p">{money(r["pay"])}</td><td>{e(br) if len(ids) > 1 else ""}<span class="sub">{day_of(r["updated_at"])}</span></td></tr>')
                break
    price_html = ("<h2>מחירים ב" + e(name) + " ב" + e(city) + "</h2>"
                  '<div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>מחיר</th><th>' + ("סניף · " if len(ids) > 1 else "") + "עודכן</th></tr>"
                  + "".join(trs) + "</table></div>") if trs else ""
    same_city = [(n, url("reshet", chain_slug(n), city_slug(city))) for n, rs in sorted(chain_groups(c).items())
                 if n != name and slug_city(city_s) in chain_cities(rs)]
    other_cities = [(f"{name} ב{cn}", url("reshet", slug, city_slug(cn))) for cn, _ in chain_cities(rows).values()
                    if _api().norm_city(cn) != _api().norm_city(city)][:16]
    body = f"""<h1>{e(name)} ב{e(city)} — סניפים ומחירים</h1>
<p>{f"{len(stores)} סניפים" if len(stores) > 1 else "סניף אחד"} של {e(name)} ב{e(city)} עם מחירים עדכניים.</p>
<h2>הסניפים</h2>{branch_rows(stores)}
{price_html}
<p><a href="{e(url("ir", city_slug(city)))}">השוואה בין כל הרשתות ב{e(city)}</a></p>
<a class="cta" href="/?src=reshet">להשוות את כל רשימת הקניות שלי ב{e(city)}</a>
{"<h2>רשתות נוספות ב" + e(city) + "</h2>" + chips(same_city) if same_city else ""}
{"<h2>" + e(name) + " בערים נוספות</h2>" + chips(other_cities) if other_cities else ""}
<p class="muted">{e(NOT_AFFILIATED.format(name=name))}</p>"""
    desc = f"{name} ב{city}: {f"{len(stores)} סניפים" if len(stores) > 1 else "סניף אחד"}, כתובות ומחירים עדכניים של מוצרים בסיסיים, לפי קבצי המחירים של הרשת."
    return page(f"{name} ב{city} – סניפים ומחירים | ים שופינג", desc, canon, body,
                [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), (name, url("reshet", slug)), (city, canon)])


# ---------- סל חודשי למשפחה ----------

# כמה יחידות בחודש לזוג / ל-4 נפשות / ל-8 נפשות. רק מוצרים מהסל הבסיסי (כך שהם כבר שמורים בזיכרון מדף העיר),
# בלי פירות, ירקות, בשר ומוצרים בשקילה. מספר אריזות (לא גודל האריזה) — שם המוצר מופיע בטבלה.
FAMILY_SIZES = ("זוג", "4 נפשות", "8 נפשות")
FAMILY = [
    ("chalav", (8, 16, 30)), ("beitzim", (2, 4, 8)), ("lechem", (4, 8, 16)), ("chala", (8, 8, 16)),
    ("cottage", (4, 8, 16)), ("gvina-tzehuba", (2, 3, 6)), ("gvina-levana", (2, 4, 8)), ("chemaa", (1, 2, 3)),
    ("yogurt", (8, 16, 32)), ("shemen-kanola", (1, 2, 3)), ("sukar", (1, 2, 3)), ("kemach", (1, 2, 4)),
    ("orez", (1, 2, 4)), ("spageti", (2, 4, 8)), ("ptitim", (1, 2, 4)), ("kafe-names", (1, 1, 2)),
    ("te", (1, 1, 2)), ("tuna", (2, 4, 8)), ("cornflakes", (1, 2, 4)), ("nerot-shabbat", (1, 1, 1)),
    ("chitulim", (0, 2, 3)), ("neyar-toalet", (1, 1, 2)), ("nozel-kelim", (1, 1, 2)), ("avkat-kvisa", (1, 1, 2)),
]
MIN_FAMILY_ITEMS = 15


def median(v):
    v = sorted(v)
    return v[len(v) // 2]


def family_basket(c, city):
    """לכל מוצר בסל: המוצר הנפוץ בעיר, המחיר הרגיל הנפוץ בין הסניפים והמחיר הרגיל הנמוך (בלי מבצעים)."""
    lines, missing = [], []
    for slug, qty in FAMILY:
        d = cached(("pc", slug, _api().norm_city(city)), TTL, lambda s=slug: product_in_city(c, s, city))
        if not d:
            missing.append(BY_SLUG[slug][1])
            continue
        main = d["products"][0]
        per_store = {}
        for r in main["rows"]:
            per_store.setdefault(r["store"], r["price"])
        prices = list(per_store.values())
        lines.append({"slug": slug, "title": BY_SLUG[slug][1], "name": main["name"], "qty": qty,
                      "med": median(prices), "low": min(prices), "n": len(prices),
                      "newest": max(r["updated_at"] for r in main["rows"])})
    return lines, missing


def render_family(c, city_s):
    city = slug_city(city_s)
    srows = city_stores(c, city)
    if not srows:
        return None
    city = srows[0]["city"]
    lines, missing = family_basket(c, city)
    if len(lines) < MIN_FAMILY_ITEMS:
        return None
    canon = url("sal-mishpacha", city_slug(city))
    med = [sum(l["med"] * l["qty"][i] for l in lines) for i in range(3)]
    low = [sum(l["low"] * l["qty"][i] for l in lines) for i in range(3)]
    boxes = "".join(f'<div class="best">{e(FAMILY_SIZES[i])}: בערך <b>{money(round(med[i]))}</b> בחודש'
                    f'<span class="sub">לפי המחיר הנפוץ בעיר · לפי המחיר הנמוך בעיר לכל מוצר: {money(round(low[i]))}</span></div>'
                    for i in range(3))
    trs = "".join(f'<tr><td><a href="{e(url(l["slug"], city_slug(city)))}">{e(l["title"])}</a><span class="sub">{e(l["name"])}</span></td>'
                  f'<td class="p">{money(l["med"])}</td>' + "".join(f"<td>{q or '–'}</td>" for q in l["qty"]) + "</tr>"
                  for l in lines)
    miss = f'<p class="muted">לא נמצאו מחירים ב{e(city)} ל: {e(", ".join(missing))}, ולכן הם לא בחישוב.</p>' if missing else ""
    newest = max(l["newest"] for l in lines)
    body = f"""<h1>כמה עולה סל קניות חודשי למשפחה ב{e(city)}</h1>
<p>הערכה של עלות {len(lines)} מוצרי יסוד לחודש לזוג, למשפחה של 4 נפשות ולמשפחה של 8 נפשות, לפי המחירים הרגילים על המדף ב-{len(srows)} סניפים ב{e(city)}.</p>
{boxes}
<p class="muted">הסל לא כולל פירות, ירקות, בשר ועוף. הכמויות הן הערכה כללית לפי מספר אריזות, וכל משפחה צורכת אחרת. המחיר הנפוץ הוא המחיר האמצעי בין הסניפים בעיר שמוכרים את אותו מוצר (אותו ברקוד), בלי מבצעים.</p>
<h2>המוצרים והכמויות</h2>
<div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>מחיר נפוץ</th><th>זוג</th><th>4</th><th>8</th></tr>{trs}</table></div>
{miss}
<p class="muted">כדי לראות באיזה סניף הרשימה שלכם עצמה יוצאת זולה יותר, עם הכמויות שלכם, משווים את כל הרשימה:</p>
<a class="cta" href="/?src=mishpacha">להשוות את רשימת הקניות שלי ב{e(city)}</a>
<p><a href="{e(url("ir", city_slug(city)))}">מחירים בסופר ב{e(city)}: כל מוצר והסניף שבו הוא הכי זול היום</a></p>
<h2>סל משפחתי בערים נוספות</h2>{chips([(cn, url("sal-mishpacha", city_slug(cn))) for cn, _ in top_cities(c) if _api().norm_city(cn) != _api().norm_city(city)])}
<p class="muted">עודכן לאחרונה: {day_of(newest)}</p>"""
    desc = (f"כמה עולה סל קניות חודשי ב{city}? זוג בערך {money(round(med[0]))}, 4 נפשות {money(round(med[1]))}, "
            f"8 נפשות {money(round(med[2]))}, לפי המחירים הרגילים של {len(lines)} מוצרי יסוד ב-{len(srows)} סניפים.")
    return page(f"כמה עולה סל קניות למשפחה ב{city} – זוג, 4 ו-8 נפשות | ים שופינג", desc, canon, body,
                [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), ("סל משפחתי", url("sal-mishpacha")), (city, canon)])


def render_family_index(c):
    canon = url("sal-mishpacha")
    rows = "".join(f'<tr><td>{e(l)}</td><td>{q}</td></tr>' for l, q in
                   ((BY_SLUG[s][1], " / ".join(str(x) for x in qty)) for s, qty in FAMILY))
    body = f"""<h1>כמה עולה סל קניות חודשי למשפחה — לפי עיר</h1>
<p>הערכה של עלות {len(FAMILY)} מוצרי יסוד לחודש, לזוג, למשפחה של 4 נפשות ולמשפחה של 8 נפשות, לפי המחירים הרגילים על המדף בסניפים בכל עיר. בחרו עיר:</p>
{chips([(cn, url("sal-mishpacha", city_slug(cn))) for cn, _ in top_cities(c)])}
<h2>מה בסל</h2>
<div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>אריזות בחודש: זוג / 4 / 8</th></tr>{rows}</table></div>
<p class="muted">הסל לא כולל פירות, ירקות, בשר ועוף, והכמויות הן הערכה כללית.</p>
<a class="cta" href="/?src=mishpacha">להשוות את רשימת הקניות שלי</a>"""
    return page("כמה עולה סל קניות למשפחה – לפי עיר וגודל משפחה | ים שופינג",
                "כמה עולה סל קניות חודשי לזוג, ל-4 נפשות ול-8 נפשות? הערכה לפי המחירים הרגילים בסופר בכל עיר, מעודכן כל יום.",
                canon, body, [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), ("סל משפחתי", canon)])


# ---------- השוואה בין שתי רשתות ----------

# כל סוגי הרשתות מקבלים דפי השוואה (גם פארם וחנויות נוחות), אבל רק זוג שיש לו מספיק מוצרים זהים (אותו ברקוד) — שלא יהיו דפים דלים
MIN_PAIR_ITEMS = 10
FEATURED_CHAINS = int(os.environ.get("SEO_PAIR_CHAINS", "12"))  # בדף הראשי: השוואות בין הרשתות עם הכי הרבה סניפים
ALWAYS_PAIR = ["יש חסד", "אושר עד", "נתיב החסד", "חצי חינם"]  # ועוד אלה תמיד בדף הראשי (קהל היעד)
# סוג הרשת, כדי לכתוב בדף שהמבחר בה שונה מסופר
PHARM_NAMES, PHARM_WORDS = {"Be"}, ("פארם",)
CONVENIENCE_NAMES, CONVENIENCE_WORDS = {"יילו"}, ("דור אלון", "AM:PM")


def chain_kind(name):
    if name in PHARM_NAMES or any(w in name for w in PHARM_WORDS):
        return "רשת פארם"
    if name in CONVENIENCE_NAMES or any(w in name for w in CONVENIENCE_WORDS):
        return "רשת חנויות נוחות"
    return ""


def pair_key(a, b):
    """סדר קבוע לכל זוג, כדי שלכל השוואה תהיה כתובת אחת."""
    return tuple(sorted((a, b), key=chain_slug))


def chain_prices(c):
    """{רשת: {מוצר בסל: {ברקוד: (שם, מחיר רגיל נפוץ, סניפים, עדכון אחרון)}}} — חישוב אחד לכל הזוגות."""
    def make():
        owner = {s["id"]: name for name, rows in chain_groups(c).items() for s in rows}
        out = {}
        for pslug, _, _ in BASKET:
            d = cached(("pn", pslug), TTL, lambda s=pslug: product_national(c, s))
            if not d:
                continue
            for p in d["products"]:
                per = {}
                for r in p["rows"]:
                    ch = owner.get(r["store"])
                    if ch:
                        per.setdefault(ch, []).append(r)
                for ch, rows in per.items():
                    out.setdefault(ch, {}).setdefault(pslug, {})[p["code"]] = (
                        p["name"], median([r["price"] for r in rows]), len(rows), max(r["updated_at"] for r in rows))
        return out
    return cached(("chainprices",), TTL, make)


def compare_chains(c, a, b):
    """לכל מוצר בסל: אותו ברקוד בשתי הרשתות (הנפוץ קודם), המחיר הרגיל הנפוץ בכל אחת (בלי מבצעים)."""
    cp = chain_prices(c)
    pa, pb = cp.get(a, {}), cp.get(b, {})
    out = []
    for pslug, title, _ in BASKET:
        ca, cb = pa.get(pslug), pb.get(pslug)
        if not ca or not cb:
            continue
        for code in ca:  # לפי הסדר של המוצר הארצי: הנפוץ ביותר קודם
            if code in cb:
                na, ma, sa, ua = ca[code]
                _, mb, sb, ub = cb[code]
                out.append({"slug": pslug, "title": title, "name": na, "code": code, "a": ma, "b": mb,
                            "na": sa, "nb": sb, "newest": max(ua, ub)})
                break
    return out


def pairs(c):
    """כל זוגות הרשתות שיש להם לפחות MIN_PAIR_ITEMS מוצרים זהים."""
    def make():
        names = sorted(chain_groups(c), key=chain_slug)
        return [(a, b) for i, a in enumerate(names) for b in names[i + 1:] if len(compare_chains(c, a, b)) >= MIN_PAIR_ITEMS]
    return cached(("pairs",), TTL, make)


def featured_pairs(c):
    groups = chain_groups(c)
    names = sorted(groups, key=lambda n: (-len(groups[n]), n))
    top = set(names[:FEATURED_CHAINS]) | {n for n in names if any(a in n for a in ALWAYS_PAIR)}
    return [(a, b) for a, b in pairs(c) if a in top and b in top]


def pair_link(a, b):
    return (f"{a} מול {b}", url("hashvaa", chain_slug(a), chain_slug(b)))


def render_pair(c, sa, sb):
    a, _ = chain_by_slug(c, sa)
    b, _ = chain_by_slug(c, sb)
    if not a or not b or a == b:
        return None
    a, b = pair_key(a, b)
    a_rows, b_rows = chain_groups(c)[a], chain_groups(c)[b]
    canon = url("hashvaa", chain_slug(a), chain_slug(b))
    lines = compare_chains(c, a, b)
    if len(lines) < MIN_PAIR_ITEMS:
        return None
    lower_a = sum(1 for l in lines if l["a"] < l["b"])
    lower_b = sum(1 for l in lines if l["b"] < l["a"])
    tot_a, tot_b = sum(l["a"] for l in lines), sum(l["b"] for l in lines)
    trs = "".join(f'<tr><td><a href="{e(url(l["slug"]))}">{e(l["title"])}</a><span class="sub">{e(l["name"])} · ברקוד {e(l["code"])}</span></td>'
                  f'<td class="p">{money(l["a"])}</td><td class="p">{money(l["b"])}</td></tr>' for l in lines)
    ca, cb = chain_cities(a_rows), chain_cities(b_rows)
    both = [ca[k][0] for k in ca if k in cb]
    city_links = [(f"{a} ב{cn}", url("reshet", chain_slug(a), city_slug(cn))) for cn in both[:8]] + \
                 [(f"{b} ב{cn}", url("reshet", chain_slug(b), city_slug(cn))) for cn in both[:8]]
    more = [pair_link(x, y) for x, y in pairs(c) if (x in (a, b) or y in (a, b)) and (x, y) != (a, b)][:24]
    kinds = " ".join(f"{n} היא {chain_kind(n)}, ולכן המבחר בה שונה מסופר רגיל; ההשוואה היא רק על מוצרים שנמכרים בשתי הרשתות."
                     for n in (a, b) if chain_kind(n))
    newest = max(l["newest"] for l in lines)
    body = f"""<h1>השוואת מחירים: {e(a)} מול {e(b)}</h1>
<p>השוואה של {len(lines)} מוצרים בסיסיים, אותו מוצר בדיוק (אותו ברקוד) בשתי הרשתות, לפי המחיר הרגיל הנפוץ על המדף בסניפים של כל רשת ({len(a_rows)} סניפים של {e(a)}, {len(b_rows)} של {e(b)}). בלי מבצעים.</p>
{f'<p class="muted">{e(kinds)}</p>' if kinds else ""}
<div class="best">ב-{lower_a} מוצרים המחיר הנפוץ נמוך יותר ב{e(a)}, ב-{lower_b} מוצרים ב{e(b)}{f", ובשאר המחיר זהה" if len(lines) - lower_a - lower_b else ""}.
<span class="sub">סכום המחירים הנפוצים של המוצרים בטבלה: {e(a)} {money(round(tot_a, 2))} · {e(b)} {money(round(tot_b, 2))}</span></div>
<p class="muted">המחיר משתנה מסניף לסניף, ולכן מה שמשתלם יותר בעיר שלכם יכול להיות שונה. המחיר הנפוץ הוא המחיר האמצעי בין הסניפים של הרשת.</p>
<div class="wrap"><table class="tbl"><tr><th>מוצר</th><th>{e(a)}</th><th>{e(b)}</th></tr>{trs}</table></div>
<a class="cta" href="/?src=hashvaa">להשוות את רשימת הקניות שלי בסניפים לידי</a>
{"<h2>הסניפים בערים שבהן יש את שתי הרשתות</h2>" + chips(city_links) if city_links else ""}
{"<h2>השוואות נוספות</h2>" + chips(more) if more else ""}
<p class="muted">{e(NOT_AFFILIATED_PAIR.format(a=a, b=b))}</p>
<p class="muted">עודכן לאחרונה: {day_of(newest)}</p>"""
    desc = (f"השוואת מחירים בין {a} ל{b}: {len(lines)} מוצרים בסיסיים באותו ברקוד, לפי המחיר הרגיל הנפוץ בסניפים. "
            f"ב-{lower_a} מוצרים המחיר נמוך יותר ב{a}, ב-{lower_b} ב{b}.")
    return page(f"{a} מול {b} – השוואת מחירים | ים שופינג", desc, canon, body,
                [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), ("השוואת רשתות", url("hashvaa")), (f"{a} מול {b}", canon)])


NOT_AFFILIATED_PAIR = ("ים שופינג הוא אתר השוואת מחירים עצמאי, ואינו קשור לרשתות {a} ו{b} ואינו פועל מטעמן. "
                       "שמות הרשתות מופיעים רק כדי לתאר את המחירים שהן עצמן מפרסמות.")


def render_pair_index(c):
    canon = url("hashvaa")
    ps = pairs(c)
    if not ps:
        return None
    count = {}
    for a, b in ps:
        count[a], count[b] = count.get(a, 0) + 1, count.get(b, 0) + 1
    body = f"""<h1>השוואת מחירים בין רשתות</h1>
<p>השוואה של מוצרים בסיסיים, אותו ברקוד בשתי הרשתות, לפי המחיר הרגיל הנפוץ על המדף. {len(ps)} השוואות בין סופרים, רשתות פארם וחנויות נוחות.</p>
<h2>השוואות בין הרשתות הגדולות</h2>{chips([pair_link(a, b) for a, b in featured_pairs(c)])}
<h2>כל ההשוואות לפי רשת</h2><p class="muted">בדף של כל רשת יש את כל ההשוואות שלה מול רשתות אחרות.</p>
{chips([(f"{n} ({count[n]})", url("reshet", chain_slug(n))) for n in sorted(count)])}
<a class="cta" href="/?src=hashvaa">להשוות את רשימת הקניות שלי</a>
<p class="muted">ים שופינג הוא אתר השוואת מחירים עצמאי, ואינו קשור לאף אחת מהרשתות ואינו פועל מטעמן.</p>"""
    return page("השוואת מחירים בין רשתות | ים שופינג",
                "השוואת מחירים בין שתי רשתות: אותם מוצרים בדיוק, לפי המחיר הרגיל הנפוץ בסניפים. סופרים, פארם וחנויות נוחות, מעודכן כל יום.",
                canon, body, [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/"), ("השוואת רשתות", canon)])


def render_index(c):
    cities = top_cities(c)
    body = f"""<h1>מחירים בסופר — כמה זה עולה ואיפה הכי זול</h1>
<p>המחירים העדכניים של מוצרים בסיסיים בכל רשתות הסופר, לפי קבצי המחירים שהרשתות מפרסמות כל יום.</p>
<h2>לפי מוצר</h2>{chips([(t, url(s)) for s, t, _ in PRODUCTS])}
<h2>לפי עיר</h2>{chips([(cn, url("ir", city_slug(cn))) for cn, _ in cities])}
<h2>לפי רשת</h2>{chips([(n, url("reshet", chain_slug(n))) for n in sorted(chain_groups(c))])}
<p><a href="{e(url("sal-mishpacha"))}">כמה עולה סל קניות חודשי למשפחה בכל עיר</a> · <a href="{e(url("hashvaa"))}">השוואת מחירים בין רשתות</a></p>
<a class="cta" href="/?src=mechir">להשוות את כל רשימת הקניות שלי</a>
<p><a href="/hashvaat-mechirim-supermarket.html">איך עובדת השוואת המחירים</a></p>"""
    return page("מחירים בסופר לפי מוצר ועיר – איפה הכי זול היום | ים שופינג",
                "כמה עולים חלב, ביצים, לחם ועוד בסופר? השוואת מחירים בין כל הרשתות, לפי עיר, מעודכן כל יום.",
                BASE + "/", body, [("ים שופינג", SITE + "/"), ("מחירים", BASE + "/")])


def sitemap(c):
    today = dt.datetime.now(TZ).date().isoformat()
    urls = [BASE + "/"] + [url(s) for s, _, _ in PRODUCTS]
    for cn, _ in top_cities(c):
        cs = city_slug(cn)
        urls.append(url("ir", cs))
        urls += [url(s, cs) for s, _, _ in PRODUCTS]
    for name, rows in sorted(chain_groups(c).items()):
        slug = chain_slug(name)
        urls.append(url("reshet", slug))
        urls += [url("reshet", slug, city_slug(cn)) for cn, _ in chain_cities(rows).values()]
    urls.append(url("sal-mishpacha"))
    urls += [url("sal-mishpacha", city_slug(cn)) for cn, _ in top_cities(c)]
    ps = pairs(c)
    if ps:
        urls.append(url("hashvaa"))
        urls += [url("hashvaa", chain_slug(a), chain_slug(b)) for a, b in ps]
    body = "".join(f"<url><loc>{html.escape(u)}</loc><lastmod>{today}</lastmod><changefreq>daily</changefreq></url>" for u in urls)
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + body + "</urlset>"


# ---------- נקודות הקצה ----------

def _serve(key, make):
    c = _api().con()
    text = cached(key, TTL, lambda: make(c))
    return html_response(text) if text else not_found()


@router.get("/mechir", include_in_schema=False)
@router.get("/mechir/", include_in_schema=False)
def seo_index():
    return _serve(("index",), render_index)


@router.get("/mechir/sitemap.xml", include_in_schema=False)
def seo_sitemap():
    c = _api().con()
    return Response(cached(("sitemap",), TTL, lambda: sitemap(c)), media_type="application/xml")


@router.get("/mechir/ir/{city}", include_in_schema=False)
def seo_city(city: str):
    if len(city) > 40:
        raise HTTPException(404)
    return _serve(("city", slug_city(city)), lambda c: render_city(c, city))


@router.get("/mechir/reshet/{chain}", include_in_schema=False)
def seo_chain(chain: str):
    if len(chain) > 60:
        return not_found()
    return _serve(("chain", chain), lambda c: render_chain(c, chain))


@router.get("/mechir/reshet/{chain}/{city}", include_in_schema=False)
def seo_chain_city(chain: str, city: str):
    if len(chain) > 60 or len(city) > 40:
        return not_found()
    return _serve(("chain-city", chain, slug_city(city)), lambda c: render_chain_city(c, chain, city))


@router.get("/mechir/sal-mishpacha", include_in_schema=False)
@router.get("/mechir/sal-mishpacha/", include_in_schema=False)
def seo_family_index():
    return _serve(("family-index",), render_family_index)


@router.get("/mechir/sal-mishpacha/{city}", include_in_schema=False)
def seo_family(city: str):
    if len(city) > 40:
        return not_found()
    return _serve(("family", slug_city(city)), lambda c: render_family(c, city))


@router.get("/mechir/hashvaa", include_in_schema=False)
@router.get("/mechir/hashvaa/", include_in_schema=False)
def seo_pair_index():
    return _serve(("pair-index",), render_pair_index)


@router.get("/mechir/hashvaa/{a}/{b}", include_in_schema=False)
def seo_pair(a: str, b: str):
    if len(a) > 60 or len(b) > 60:
        return not_found()
    return _serve(("pair",) + tuple(sorted((a, b))), lambda c: render_pair(c, a, b))


@router.get("/mechir/{slug}", include_in_schema=False)
def seo_product(slug: str):
    if slug not in BY_SLUG:
        return not_found()
    return _serve(("product", slug), lambda c: render_product(c, slug))


@router.get("/mechir/{slug}/{city}", include_in_schema=False)
def seo_city_product(slug: str, city: str):
    if slug not in BY_SLUG or len(city) > 40:
        return not_found()
    return _serve(("cp", slug, slug_city(city)), lambda c: render_city_product(c, slug, city))
