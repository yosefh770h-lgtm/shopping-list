"""API קטן לקריאה בלבד: https://server.yamshopping.com

    GET /health                      מצב השרת
    GET /chains                      הרשתות, כמה סניפים ומתי עודכנו (רשת נפרדת על קבצים של אחרת: chain="SHUFERSAL|יש חסד")
    GET /cities?q=בני                ערים שיש בהן סניפים (להשלמה אוטומטית)
    GET /stores?city=&chain=&q=&lat=&lng=&limit=
    GET /prices?store=&items=        מחירים בסניף אחד
    GET /compare?items=&city=        השוואת רשימה בין כל הסניפים בעיר (או stores=..., או lat=&lng= לקרובים)
    GET /products?q=חלב תנובה        המוצרים שמתאימים לטקסט, לבחירת מוצר מדויק לפני ההשוואה
    GET /deals?stores=k1,k2&per=12   המבצעים הפעילים בסניפים (לכל הלקוחות, לא רק מועדון), הכי משתלמים קודם
    GET /history?code=7290004131074  איך המחיר של מוצר השתנה בימים האחרונים (הכי זול וחציון בכל יום), לגרף מחיר
    GET /updates?city=&chain=&store=  שינויי המחיר האחרונים שהרשתות העלו, החדשים קודם (סינון, מיון, ו-since= למעקב)
    GET /mechir/...                  דפי מחיר פתוחים לגוגל (HTML, ב-seo.py)

items: מוצרים מופרדים ב-| (או בשורה חדשה). כמות: "חלב*2". ברקוד: מספר של 7 ספרות ומעלה.
מוצר שנבחר מדויק: "חלב תנובה#7290004131074" — משווים רק את הברקוד, והשם שלפני ה-# הוא מה שמוצג.
CORS רק ל-yamshopping.com, הגבלת קצב לכל כתובת IP (פנייה ישירה לשרת, לא דרך האתר, מוגבלת יותר וגם ביום),
חסימת כתובות מהבק אופיס, וניטור העתקה (watch.py). תשובות נשמרות בדפדפן 5 דקות.
"""
import datetime as dt
import math
import os
import re
import threading
import time
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from . import chains as C
from . import db, logos, receipts, seo, watch, xmlparse

DATA_DIR = os.environ.get("DATA_DIR", "/var/lib/yamshopping")
DB_PATH = os.environ.get("DB_PATH", os.path.join(os.environ.get("DATA_DIR", "/var/lib/yamshopping"), "prices.db"))
ORIGINS = os.environ.get("ALLOWED_ORIGINS_REGEX", r"^https://(www\.)?yamshopping\.com$")
RATE = int(os.environ.get("RATE_PER_MIN", "120"))
SEO_RATE = int(os.environ.get("SEO_RATE_PER_MIN", "120"))  # דפי המחיר לגוגל (seo.py): מוגשים מהזיכרון, אז מכסה נפרדת
MAX_ITEMS, MAX_STORES = 60, 60

app = FastAPI(title="Yam Shopping prices", docs_url=None, redoc_url=None, openapi_url=None)

# ---------- הגבלת קצב וניטור העתקה ----------
# האתר פונה דרך Vercel (www.yamshopping.com/api/prices), ולכן מבחינת Caddy כל המשתמשים מגיעים מכמה כתובות של Vercel.
# הכתובת האמיתית של המשתמש מגיעה מ-Vercel בכותרת, ולפיה סופרים. מי שפונה ישירות לשרת (סקריפט, לא האתר) מוגבל יותר,
# וכל בקשה נרשמת לניטור (watch.py) כדי לראות בבק אופיס מי מעתיק.
DIRECT_RATE = int(os.environ.get("DIRECT_RATE_PER_MIN", "30"))     # פנייה ישירה לשרת, לא דרך האתר
DIRECT_DAY = int(os.environ.get("DIRECT_PER_DAY", "1500"))         # ...ועד כמה ביום לכל כתובת
SITE_DAY = int(os.environ.get("SITE_PER_DAY", "5000"))             # גם דרך האתר: אדם אמיתי לא מגיע לזה ביום
PEER_RATE = int(os.environ.get("PEER_RATE_PER_MIN", "1500"))       # תקרה לכל חיבור (גם אם מישהו מזייף כותרות של Vercel)
# האתר עבר מ-Vercel ל-Caddy באותו שרת, אז כותרות x-vercel-* מגיעות רק ממי שמזייף אותן (כדי לקבל "כתובת" חדשה בכל בקשה
# ולעקוף את המכסה ואת ניטור ההעתקה). סומכים עליהן רק אם מחזירים את האתר ל-Vercel: TRUST_VERCEL=1 בקובץ ההגדרות.
TRUST_VERCEL = os.environ.get("TRUST_VERCEL", "0") == "1"
WATCH_DB = os.environ.get("WATCH_DB", os.path.join(os.path.dirname(DB_PATH), "watch.db"))
BLOCKED = os.environ.get("BLOCKED_FILE", os.path.join(os.path.dirname(DB_PATH), "blocked.json"))
# 🛡️ פנייה ישירה ל-server.yamshopping.com: האתר עצמו לא עושה את זה אף פעם (הוא פונה ל-www.yamshopping.com/api/prices),
# ולכן מי שמגיע ישירות — נחסם מיד (403), חוץ מהשרת שלנו וכתובות פנימיות, ו-/health לבדיקות זמינות.
# ההבחנה לפי הכתובת שאליה הגיעה הבקשה (X-Forwarded-Host ש-Caddy כותב, אחרת Host), ולא לפי Referer שאפשר לזייף או שנטפרי מוחק.
# DIRECT_MODE=limit מחזיר את ההתנהגות הקודמת (הגבלה של 30 בדקה במקום חסימה).
DIRECT_HOSTS = {h.strip().lower() for h in os.environ.get("DIRECT_HOSTS", "server.yamshopping.com").split(",") if h.strip()}
DIRECT_MODE = os.environ.get("DIRECT_MODE", "block")
# ניסיון פריצה: חיפוש קבצים רגישים או כלי ניהול שאין אצלנו (סורקים אוטומטיים). נחסם, והשומר בשרת חוסם את הכתובת ל-24 שעות
PROBE = re.compile(r"(^|/)(\.env|\.git|\.svn|\.htaccess|\.aws|\.ssh|\.DS_Store|wp-(admin|login|content|includes|config)|xmlrpc\.php|"
                   r"phpmyadmin|pma|adminer|cgi-bin|boaform|actuator|server-status|vendor/phpunit|setup\.php|config\.php|"
                   r"shell|eval-stdin|HNAP1|owa|solr|jenkins|druid|\.well-known/security\.txt\.php)(/|$|\.|\?)|\.\./|%2e%2e|\.php$|\.asp(x)?$|\.jsp$", re.I)
SHIELD_FILE = os.environ.get("SHIELD_FILE", os.path.join(os.path.dirname(DB_PATH), "shield-api.jsonl"))
_shield_seen, _shield_lock = {}, threading.Lock()
_buckets, _daily, _lock = {}, {}, threading.Lock()
WHO_RE = re.compile(r"^[ug]:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
watcher, blocklist = watch.Watch(WATCH_DB), watch.Blocklist(BLOCKED)


def _client_ip(req: Request) -> str:
    """החיבור עצמו: מאחורי Caddy הכתובת בכותרת X-Forwarded-For (ש-Caddy כותב מחדש, כך שאי אפשר לזייף אותה)."""
    ip = req.client.host if req.client else ""
    if ip in ("127.0.0.1", "::1"):
        ip = (req.headers.get("x-forwarded-for") or ip).split(",")[0].strip()
    return ip


def who(req: Request):
    """(הכתובת של המשתמש, החיבור, דרך מה: "vercel" / "site" (Referer או Origin של האתר) / "" = ישירות לשרת)."""
    peer = _client_ip(req)
    h = req.headers
    if TRUST_VERCEL and h.get("x-vercel-id"):
        ip = (h.get("x-vercel-forwarded-for") or h.get("x-real-ip") or peer).split(",")[0].strip()[:64] or peer
        return ip, peer, "vercel"
    return peer, peer, "site" if watch.SITE.match(h.get("origin") or "") or watch.SITE.match(h.get("referer") or "") else ""


def arrival_host(req: Request) -> str:
    """לאיזו כתובת הבקשה הגיעה: Caddy כותב X-Forwarded-Host (אי אפשר לזייף מבחוץ), ובלי Caddy — Host."""
    h = req.headers.get("x-forwarded-host") or req.headers.get("host") or ""
    return h.split(",")[0].strip().lower().rsplit(":", 1)[0] if not h.startswith("[") else h.lower()


def is_own(ip) -> bool:
    return watch.is_internal(ip) or ip in blocklist.own


def shield_note(kind, ip, path, ua=""):
    """רושם אירוע לשומר בשרת (collector/bin/yam-shield קורא את הקובץ, חוסם בחומת האש ומדווח לבק אופיס).
    כל כתובת לכל סוג — פעם בדקה, והקובץ לא גדל מעל 5MB. לעולם לא מפיל בקשה."""
    try:
        t = time.time()
        with _shield_lock:
            if t - _shield_seen.get((kind, ip), 0) < 60:
                return
            if len(_shield_seen) > 20000:
                _shield_seen.clear()
            _shield_seen[(kind, ip)] = t
        if os.path.exists(SHIELD_FILE) and os.path.getsize(SHIELD_FILE) > 5_000_000:
            return
        import json
        with open(SHIELD_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": int(t), "kind": kind, "ip": ip[:64], "path": path[:120], "ua": ua[:160]}, ensure_ascii=False) + "\n")
    except Exception:
        pass


def _take(key, rate, t):
    tokens, last = _buckets.get(key, (rate, t))
    tokens = min(rate, tokens + (t - last) * rate / 60)
    if tokens < 1:
        return False
    _buckets[key] = (tokens - 1, t)
    return True


def _check(ip, peer, via):
    """None = מותר, אחרת (קוד, הודעה).
    אם Vercel לא שלח את הכתובת של המשתמש (ip == peer), כל המשתמשים נראים כמו כתובת אחת — אז רק התקרה לחיבור."""
    if blocklist.blocked(ip, peer):
        return 403, "הגישה נחסמה"
    t, day = time.monotonic(), watch.today()
    with _lock:
        if len(_buckets) > 50000:
            _buckets.clear()
        if day not in _daily:
            _daily.clear()
            _daily[day] = {}
        site = bool(via)
        if via == "vercel" and ip == peer:
            return None if _take("peer:" + peer, PEER_RATE, t) else (429, "יותר מדי בקשות, נסו שוב בעוד דקה")
        used = _daily[day].get(ip, 0)
        if used >= (SITE_DAY if site else DIRECT_DAY):
            return 429, "הגעתם למכסה היומית. נסו שוב מחר באתר www.yamshopping.com"
        _daily[day][ip] = used + 1
        if peer != ip and not _take("peer:" + peer, PEER_RATE, t):
            return 429, "יותר מדי בקשות, נסו שוב בעוד דקה"
        if not _take(ip, RATE if site else DIRECT_RATE, t):
            return 429, "יותר מדי בקשות, נסו שוב בעוד דקה"
    return None


def _note(req, ip, peer, site, status):
    try:
        q = req.query_params
        items = []
        if "items" in q or req.url.path == "/products":
            items = [re.sub(r"\s*\*\s*\d+(\.\d+)?$", "", x).strip().lower()
                     for x in re.split(r"[|\n]", q.get("items", q.get("q", "")))[:MAX_ITEMS]]
        # האתר שולח מי המשתמש ("u:<חשבון>" או "g:<מזהה אורח>"). לא מאומת — רק רמז שמוצג ככזה בבק אופיס
        hint = req.headers.get("x-yam-who", "")
        hint = hint if WHO_RE.match(hint) else ""
        watcher.note(ip, peer, site, req.headers.get("user-agent", ""), req.url.path, status,
                     store=q.get("store", "")[:40], items=[x for x in items if x], city=norm_city(q.get("city", ""))[:40], who=hint)
    except Exception:  # הניטור לעולם לא מפיל בקשה
        pass


# 🛡️ השרת מחזיר רק נתונים (JSON) — אסור שדפדפן יריץ ממנו קוד, יציג אותו בתוך מסגרת או ישלח הלאה את הכתובת
SEC_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    "X-Permitted-Cross-Domain-Policies": "none",
}


# דפי HTML לגוגל: עיצוב בתוך הדף ותמונות מהאתר, בלי שום סקריפט
SEO_HEADERS = dict(SEC_HEADERS, **{
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "Referrer-Policy": "strict-origin-when-cross-origin",
})


@app.middleware("http")
async def limits(req: Request, call_next):
    ip, peer, via = who(req)
    site = bool(via)
    path = req.url.path
    ua = req.headers.get("user-agent", "")
    if not is_own(ip) and not is_own(peer):
        # /receipt: בפרמטר יש קישור של קבלה (גם .php / .aspx של אתר הקבלות) — לא ניסיון פריצה
        if PROBE.search(path) or (path != "/receipt" and PROBE.search(req.url.query or "")):
            shield_note("probe", ip, path + ("?" + req.url.query if req.url.query else ""), ua)
            _note(req, ip, peer, False, 403)
            return JSONResponse({"error": "הגישה נחסמה"}, status_code=403)
        if DIRECT_MODE == "block" and arrival_host(req) in DIRECT_HOSTS and path != "/health":
            shield_note("direct", ip, path, ua)
            _note(req, ip, peer, False, 403)
            return JSONResponse({"error": "הגישה לשרת מותרת רק דרך האתר www.yamshopping.com"}, status_code=403)
    if path == "/mechir" or path.startswith("/mechir/"):
        # דף לגוגל ולמבקרים (בלי Referer של האתר): לא נספר במכסה של ה-API ולא בניטור ההעתקה, רק תקרה לכל כתובת
        if blocklist.blocked(ip, peer):
            return JSONResponse({"error": "הגישה נחסמה"}, status_code=403)
        with _lock:
            ok = _take("seo:" + ip, SEO_RATE, time.monotonic())
        if not ok:
            return JSONResponse({"error": "יותר מדי בקשות, נסו שוב בעוד דקה"}, status_code=429, headers={"Retry-After": "60"})
        res = await call_next(req)
        if res.status_code == 200:
            res.headers["Cache-Control"] = "public, max-age=1800"
        res.headers.update(SEO_HEADERS)
        return res
    if path.startswith("/logo/"):
        # 🏷️ סמל רשת: תמונה קטנה שנשמרת במטמון יום — לא נספרת במכסת ה-API (עמוד אחד מציג עשרות סמלים)
        if blocklist.blocked(ip, peer):
            return JSONResponse({"error": "הגישה נחסמה"}, status_code=403)
        res = await call_next(req)
        res.headers.update(SEC_HEADERS)
        return res
    bad = _check(ip, peer, via)
    if bad:
        _note(req, ip, peer, site, bad[0])
        return JSONResponse({"error": bad[1]}, status_code=bad[0], headers={"Retry-After": "60"} if bad[0] == 429 else {})
    res = await call_next(req)
    _note(req, ip, peer, site, res.status_code)
    if path.startswith("/receipt"):
        res.headers["Cache-Control"] = "private, no-store"  # קבלה אישית — לא נשמרת בשום מטמון
    elif res.status_code == 200 and "cache-control" not in res.headers:
        res.headers["Cache-Control"] = "public, max-age=300"
    res.headers.update(SEC_HEADERS)
    return res


# אחרי הגבלת הקצב, כדי שגם תשובת 429 תגיע לדפדפן עם כותרות CORS
app.add_middleware(CORSMiddleware, allow_origin_regex=ORIGINS, allow_methods=["GET"], allow_headers=["X-Yam-Who"], max_age=86400)

app.include_router(seo.router)

_local = threading.local()
_gen = 0  # reset_con() מעלה אותו, וכל חוט פותח את המאגר מחדש (גם חוטים שנשארים חיים בין בקשות)


def reset_con():
    global _gen
    _gen += 1


def con():
    c = getattr(_local, "con", None)
    if c is None or getattr(_local, "gen", None) != _gen or getattr(_local, "path", None) != DB_PATH:
        if not os.path.exists(DB_PATH):
            raise HTTPException(503, "המאגר עוד לא נבנה — מחכים לריצה הראשונה של האוסף")
        c = _local.con = db.connect(DB_PATH, readonly=True)
        _local.gen, _local.path = _gen, DB_PATH
        c.create_function("ncity", 1, norm_city, deterministic=True)
    return c


CITY_ALIAS = {"בב": "בני ברק", "תא": "תל אביב יפו", "תל אביב": "תל אביב יפו", "פתח תקוה": "פתח תקווה"}


def norm_city(s):
    """אותה עיר נכתבת אחרת בכל רשת ("בני-ברק", "בני  ברק", "ב\"ב") — משווים לפי צורה אחידה."""
    s = re.sub(r"[\"'`׳״]", "", s or "")
    s = re.sub(r"[-–_.,()]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"^קרית ", "קריית ", s)
    return CITY_ALIAS.get(s, s)


# ---------- עזרים ----------

def norm(s):
    return re.sub(r"\s+", " ", re.sub(r"['’`׳\"]", "", s or "")).strip()


def km(lat1, lng1, lat2, lng2):
    p = math.pi / 180
    a = 0.5 - math.cos((lat2 - lat1) * p) / 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * (1 - math.cos((lng2 - lng1) * p)) / 2
    return 12742 * math.asin(math.sqrt(a))


# מילים בשם תת-הרשת שהן עניין פנימי של הרשת ולא שם שהלקוח מכיר ("זכיין סופר ספיר" ← "סופר ספיר", "סופר ספיר וולט" ← "סופר ספיר")
INTERNAL_WORDS = re.compile(r"(?<!\w)(זכיינ(?:ים|ות|י)?|זכיין|זכין|זכיינות|franchise[ds]?|וולט|wolt)(?!\w)", re.I)


def brand(sub, chain_name):
    """שם תת-הרשת כשהוא אומר משהו ללקוח (שופרסל ← "BE", "דיל"), ו-"" כשהוא ריק, מספר, כללי, ראשי תיבות ("ד.מ.")
    או רק מילה פנימית ("זכיין"). מה שכבר כתוב בשם הרשת לא נכתב פעמיים ("סופר ספיר" + "ספיר בשכונה" ← "בשכונה")."""
    sub = re.sub(r"\s+", " ", INTERNAL_WORDS.sub(" ", sub or "")).strip(" -/.,")
    if sub.upper() in STANDALONE:
        return sub
    base = (chain_name or "").split()
    words = sub.split()
    while words and base and norm(words[0]) in {norm(w) for w in base}:  # "ספיר בשכונה" ← "בשכונה" (כבר יש "ספיר" בשם הרשת)
        words.pop(0)
    sub = " ".join(words)
    letters = re.sub(r"[\W\d_]", "", sub)
    if (len(letters) < 3 or norm_city(sub) == norm_city(chain_name) or norm(sub) in norm(chain_name or "")
            or sub in ("ראשי", "כללי", "רגיל", "סניפים", "חנויות")):
        return ""
    return sub[:30]


# רשתות שיושבות על קבצי המחירים של רשת אחרת, אבל ללקוח הן רשת נפרדת: מציגים אותן בשם שלהן ולא כ"שופרסל · יש חסד".
# הזיהוי לפי שם תת-הרשת בקובץ, ואם הוא ריק — לפי שם הסניף. הסדר חשוב: "יש בשכונה" נבדק לפני "יש חסד".
SPLIT = {
    "SHUFERSAL": [("יש בשכונה", ["יש בשכונה", "ישבשכונה"]), ("יש חסד", ["יש חסד"]), ("גוד מרקט", ["גוד מרקט", "good market"]),
                  ("המפיץ סיטונאות", ["המפיץ"]), ("דן דיל", ["דן דיל"]),
                  ("שערי רווחה", ["שערי רווחה"])],
    "NETIV_HASED": [("ברכל טוב", ["ברכל", "בר כל"]), ("שירה מרקט", ["שירה מרקט"])],
    # לפי הרשימה של משרד הכלכלה: רמי לוי כולל סופר קופיקס וקוויק, וקרפור כולל קוויק וביתן אונליין
    "RAMI_LEVY": [("סופר קופיקס", ["קופיקס", "cofix"]), ("קוויק", ["קוויק", "quik"])],
    # בקבצים של סופר קופיקס יושבים גם סניפי "רמי לוי בשכונה" ("ר.ל.בשכונה", "רמילוי בשכונה") ו"שוויצריה הקטנה"
    "COFIX": [("רמי לוי בשכונה", ["בשכונה", "בשכ "]), ("שוויצריה הקטנה", ["שוויצריה", "שווצריה"])],
    "YAYNO_BITAN_AND_CARREFOUR": [("קוויק", ["קוויק", "quik"]), ("ביתן אונליין", ["ביתן אונליין", "bitan online"]),
                                  ("יינות ביתן", ["יינות ביתן"]), ("שוק מהדרין", ["שוק מהדרין"]), ("קרפור סיטי", ["קרפור סיטי"]),
                                  ("קרפור מרקט", ["קרפור מרקט"]), ("קרפור היפר", ["קרפור היפר", "היפר "])],
    # פרש מרקט וסופר דוש: כל רשת שבקבצים שלהן בשם שלה
    "FRESH_MARKET_AND_SUPER_DOSH": [("סופר יודה", ["סופר יודה", "יודה -"]), ("סופר דוש", ["סופר דוש"]), ("חביב", ["חביב"]),
                                    ("טיפ טוב", ["טיפ טוב", "טיפ טופ"]), ("היפר דודו", ["היפר דודו"]), ("מחסני להב", ["מחסני להב"]),
                                    ("מחסני מזון", ["מחסני מזון"]), ("סופר כרמים", ["סופר כרמים"])],
    "MESHMAT_YOSEF_1": [("קיטי מרקט", ["קיטי"])],
    # הקבצים של superbareket נקראים "עוף והודו ברקת", אבל הרשת היא סופר ברקת
    "BAREKET": [("סופר ברקת", ["ברקת"])],
    "SUPER_SAPIR": [("המכולת", ["המכולת"])],
}


def split_chain(chain, sub, name=""):
    """השם שמוצג ללקוח כשהסניף שייך לרשת נפרדת (יש חסד / יש בשכונה / ברכל טוב), ואחרת ""."""
    for label, words in SPLIT.get(chain, ()):
        for text in (sub or "", name or ""):
            t = re.sub(r"\s+", " ", text).lower()
            if any(w in t for w in words):
                return label
    return ""


def chain_filter(chain):
    """chain= מהאתר: קוד רשת ("SHUFERSAL") או רשת נפרדת שיושבת על הקבצים שלה ("SHUFERSAL|יש חסד").
    מחזיר (הקוד לשאילתה, פונקציה שבודקת סניף). בקוד לבד — בלי הרשתות הנפרדות, שמופיעות בבחירה בשם שלהן."""
    base, _, label = (chain or "").partition("|")
    if not base:
        return "", lambda r: True
    if label:
        return base, lambda r: split_chain(base, r["sub_chain"], r["name"]) == label
    if base in SPLIT:
        return base, lambda r: not split_chain(base, r["sub_chain"], r["name"])
    return base, lambda r: True


# תת-רשת שזה השם שלה בפני עצמו, בלי להוסיף לפניו את שם הרשת
STANDALONE = {"BE"}


def shown_chain(chain, sub, name=""):
    """כל תת-רשת מוצגת כרשת נפרדת: יש חסד, יש בשכונה, ברכל טוב, BE, "שופרסל דיל", "שופרסל שלי" וכו'.
    תת-רשת בלי שם הרשת בתוכה ("דיל") מקבלת את שם הרשת לפניה; כשאין תת-רשת שאומרת משהו — שם הרשת."""
    base = C.hebrew(chain)
    own = split_chain(chain, sub, name)
    if own:
        return own
    b = brand(sub, base)
    if not b:
        return base
    if norm(base) in norm(b) or b.upper() in STANDALONE:
        return b[:40]
    return f"{base} {b}"[:40]


def store_json(r, lat=None, lng=None):
    d = {"store": r["key"], "chain": r["chain"], "chain_name": C.hebrew(r["chain"]), "name": r["name"],
         "address": r["address"], "city": r["city"], "lat": r["lat"], "lng": r["lng"]}
    if "online" in r.keys() and r["online"]:
        d["online"] = True
    d["chain_name"] = shown_chain(r["chain"], r["sub_chain"], r["name"])
    if lat is not None and r["lat"] is not None:
        d["km"] = round(km(lat, lng, r["lat"], r["lng"]), 1)
    return d


def parse_items(raw):
    out = []
    for part in re.split(r"[|\n]", raw or ""):
        part = part.strip()
        if not part:
            continue
        qty, kg = 1, 0
        m = re.match(r"^(.*?)\s*\*\s*(\d+(?:\.\d+)?)(k?)$", part)
        if m:  # "במבה*3" = 3 יחידות · "עגבניות*1.5k" = 1.5 ק"ג (מוצר במשקל)
            part = m.group(1).strip()
            if m.group(3):
                kg = round(max(0.05, min(50, float(m.group(2)))), 3)
            else:
                qty = max(1, min(99, float(m.group(2))))
        code = ""
        m = re.match(r"^(.*?)\s*#\s*(\d{7,14})$", part)  # מוצר שנבחר מדויק: "חלב תנובה#7290004131074"
        if m:
            part, code = m.group(1).strip() or m.group(2), m.group(2).lstrip("0")
        if part:
            w = {"q": part[:80], "qty": qty}
            if code:
                w["code"] = code
            if kg:
                w["kg"] = kg
            out.append(w)
    if len(out) > MAX_ITEMS:
        raise HTTPException(400, f"עד {MAX_ITEMS} מוצרים בבקשה")
    return out


# בקשה חופשית ← איך המוצר נקרא בקבצי הרשתות. "סיגריות" לא מופיע בשם של "מרלבורו גולד 20",
# ו"מסכת פנים" נכתב בקבצים "מסכות פנים" / "מסיכה". המפתח מנורמל (בלי גרשיים ורווחים כפולים)
SYNONYMS = {
    "סיגריות": ["סיגריות", "מרלבורו", "ווינסטון", "קאמל", "פרלמנט", "קנט", "נובלס", "טבק"],
    "סיגריה": ["סיגריות", "מרלבורו", "ווינסטון", "קאמל", "פרלמנט", "קנט", "נובלס", "טבק"],
    "סגריות": ["סיגריות", "מרלבורו", "ווינסטון", "קאמל", "פרלמנט", "קנט", "נובלס", "טבק"],
    "טבק": ["טבק", "טבק לגלגול", "ניירות גלגול", "פילטרים לגלגול"],
    "מסכת פנים": ["מסכות פנים", "מסכה רפואית", "מסיכה", "מסכה לפנים", "מסכות כירורגיות", "מסכת פנים"],
    "מסכה": ["מסכות פנים", "מסכה רפואית", "מסיכה", "מסכה"],
    "מסיכה": ["מסכות פנים", "מסכה רפואית", "מסיכה", "מסכה"],
    "מסכות": ["מסכות פנים", "מסכה רפואית", "מסיכה", "מסכות"],
    "טישו": ["טישו", "ממחטות", "ממחטות נייר"],
    "חד פעמי": ["חד פעמי", "צלחות חד", "כוסות חד", "סכום חד"],
    "כלים חד פעמיים": ["צלחות חד", "כוסות חד", "סכום חד", "חד פעמי"],
    "סוללות": ["סוללות", "סוללה", "בטריות", "דורסל", "אנרגייזר"],
    "בטריות": ["סוללות", "סוללה", "בטריות", "דורסל"],
    "חיתולים": ["חיתולים", "האגיס", "פמפרס", "טיטולים"],
    "טיטולים": ["חיתולים", "האגיס", "פמפרס", "טיטולים"],
    "קולה": ["קוקה קולה", "קולה", "פפסי"],
    "גז": ["גז לבישול", "מיכל גז", "בלון גז"],
    "מצית": ["מצית", "מציתים"],
    "גפרורים": ["גפרורים", "גפרור"],
    "שקיות": ["שקיות", "שקית"],
    "אלכוגל": ["אלכוג", "גל לחיטוי", "חיטוי ידיים"],
}


def _stems(t):
    """צורות של מילה בעברית לחיפוש רחב: רבים/יחיד (מסכות ← מסכ), סמיכות (מסכת ← מסכה), כתיב מלא/חסר (מסיכה ← מסכה)."""
    out = [t]
    if not re.fullmatch(r"[א-ת]+", t) or len(t) < 3:
        return out
    if len(t) >= 5 and t[-2:] in ("ות", "ים"):
        out.append(t[:-2])
    if len(t) >= 4 and t[-1] in "תה":
        out.append(t[:-1])
    if len(t) >= 6 and t[-3:] == "ייה":  # עגבנייה ← עגבני (עגבניות)
        out.append(t[:-2])
    if len(t) >= 4 and t[-1] == "י":  # תפוחי (אדמה) ← תפוח
        out.append(t[:-1])
    if len(t) >= 4 and t[1] in "יו":
        out.append(t[0] + t[2:])
    out += [x[:-1] + FINAL[x[-1]] for x in out if x[-1] in FINAL]  # מלפפונים ← מלפפונ ← מלפפון (אות סופית)
    return list(dict.fromkeys(x for x in out if len(x) >= 3))


FINAL = {"נ": "ן", "מ": "ם", "צ": "ץ", "פ": "ף", "כ": "ך"}


def _fts(c, match):
    return c.execute("""select i.code, i.name, bm25(items_fts) r, coalesce(pp.stores, 0) pop
                        from items_fts join items i on i.id = items_fts.rowid left join item_pop pp on pp.code = i.code
                        where items_fts match ? order by r limit 400""", (match,)).fetchall()


def _ranked(rows, first, bonus=0.0):
    best = {}
    for r in rows:
        name = norm(r["name"])
        score = -r["r"] + (2.5 if name.startswith(first) else 0) + math.log1p(r["pop"]) - len(name) / 60 + bonus
        if score > best.get(r["code"], (-1e9,))[0]:
            best[r["code"]] = (score, name)
    return best


def _toks(q):
    return [t for t in re.findall(r"\w+", norm(q)) if len(t) >= 2 or t.isdigit()][:6]


# מילים שהופכות מוצר בסיסי לגרסה מיוחדת. בחיפוש בלי המילה — הגרסה יורדת למטה (לא נעלמת)
VARIANT = re.compile(r"(?<!\w)(מועשר|חלבון|סויה|שקדים|שיבולת|עיזים|עזים|כבשים|בטעם|שוקו|משקה|נטול|לקטוז|מרוכז|אבקה|תינוקות|קפה|לקפה|הקצפה|להקצפה|וניל|תות|בננה|פרו(?!\w)|קרמל)")


# מה שרוב האנשים מתכוונים אליו כשכותבים רק את המילה: "חלב" = חלב בשקית או בקרטון (בפיקוח), לא 2 ליטר או להקצפה
BASIC = {"חלב": ("שקית", "בשקית", "קרטון", "בקרטון")}


def candidates(c, q, k=8, stores=None):
    """הברקודים שהכי מתאימים לטקסט — לפי התאמה לשם ולפי כמה סניפים מוכרים את המוצר.
    stores: רק מוצרים שיש להם מחיר באחד מהסניפים האלה (אחרת בעיר שהרשתות שלה מוכרות מוצרים אחרים לא נמצא כלום).
    כשהשם המדויק לא מוצא מספיק — מחפשים גם במילים נרדפות (סיגריות ← מרלבורו) ובצורות אחרות של המילה (מסכת ← מסכות)."""
    digits = re.sub(r"\D", "", q)
    if len(digits) >= 7 and len(digits) >= len(q.replace(" ", "")) - 1:
        return [digits.lstrip("0")]
    toks = _toks(q)
    if not toks:
        return []
    q_ = lambda ts: " AND ".join('"' + t.replace('"', "") + '"*' for t in ts)
    # עם סניפים — רק מה שנמכר בהם, אחרת "חלב"* נתקע ב-400 התוצאות הראשונות מכל הארץ וחלב בשקית לא נכנס
    best = _ranked(_fts_in(c, q_(toks), stores) if stores else _fts(c, q_(toks)), toks[0])
    if len(best) < k:
        key = " ".join(toks)
        alts = SYNONYMS.get(key) or []
        for n, alt in enumerate(alts):
            at = _toks(alt)
            if at and at != toks:
                for code, v in _ranked(_fts(c, q_(at)), at[0], bonus=-0.5 - n * 0.1).items():
                    if v[0] > best.get(code, (-1e9,))[0]:
                        best[code] = v
        if len(best) < k:  # צורות אחרות של כל מילה: ("מסכת"* OR "מסכ"*) AND ("פנים"* OR "פני"*)
            groups = ["(" + " OR ".join('"' + s.replace('"', "") + '"*' for s in _stems(t)) + ")" for t in toks]
            for code, v in _ranked(_fts(c, " AND ".join(groups)), toks[0], bonus=-1.5).items():
                best.setdefault(code, v)
    qn = " " + " ".join(toks) + " "
    def plain(v):  # "חלב" = חלב רגיל (שקית / קרטון), לא "חלב מועשר בחלבון", חלב עיזים או משקה סויה — אלא אם ביקשו
        extra = {w for w in VARIANT.findall(v[1]) if w not in qn}
        words = set(re.findall(r"\w+", v[1]))
        part = any(t not in words for t in toks if not t.isdigit())  # "חלב" שנמצא רק בתוך "חלבה" / "חלבי"
        basic = any(w in words for w in BASIC.get(" ".join(toks), ()))
        return v[0] - 3 * bool(extra) - 3 * part + 3 * basic
    ranked = [code for code, _ in sorted(best.items(), key=lambda kv: -plain(kv[1]))]
    if stores:
        sold = set()
        for i in range(0, len(ranked), 200):
            part = ranked[i:i + 200]
            sold.update(r[0] for r in c.execute(
                f"""select distinct i.code from items i join prices p on p.item = i.id
                    where i.code in ({','.join('?' * len(part))}) and p.store in ({','.join('?' * len(stores))})""",
                (*part, *stores)))
        ranked = [code for code in ranked if code in sold]
    return ranked[:k]


# פירות, ירקות ובשר לפי משקל: בלי מוצרים מעובדים (חמוצים, מרוסק, קפוא...) — אלא אם ביקשו אותם במפורש
PROCESSED = re.compile(r"(חומץ|במלח|כבוש|מוחמץ|חמוצ|מרוסק|רסק|מיץ|קפוא|מיובש|שימורים|משומר|חתוך|קלוי|ממרח|רוטב|ברוטב|אבקה|מגי|צ'?יפס|חטיף|סלט|תבלין|מבושל|מטוגן|מעושן|כתוש|גרוס|פירה|ריבה|טחינה|במיץ|צנצנת|פחית|בקופסה|מרק|קטשופ|לבבות|פרוס|נקניק|שניצל|קציצ|ממולא|תרסיס|שמפו|סבון|גבינ|יוגורט|משקה|טעם|בטעם|מוגז|נקטר|סחוט|לייט|ספריי|סטיק|דאודורנט|קורניש|גלידה|בורקס|קרפלך|פריכיות|בפלות|עוגה|עוגיות|קפוא|מוקפא|מוקפאים|קצוץ|חתוכ|קצוצ|מוחמצ|לקוביות|מקולפ|פאסאטה|פסאט|שקשוק|בשמן|לחות|קלופ|תרכיז|\bמרו\b|מחית|עגבני\w* שלמ|A2\.?5|עגבני.*קובי|עגבני\w* יבש|קוביות עגבני|פולפה|פלופה|בבקבוק|\bמלח\b)")
# סוג אחר של אותו פרי/ירק — לא מה שמתכוונים כשכותבים רק "עגבניות" או "תפוחים"
OTHER_KIND = re.compile(r"(שרי|אדמה|תמר|מיני|בייבי|אורגני|גמדי|ננסי|קורניש|סגול|צהוב|ליים|פומלה|פומלית|קלמנטינ|ספירה|אשכולות|לב השור)")
GRAMS = re.compile(r"\d+\s*(?:גרם|גר|ג|g)(?![א-ת])")
PACKED = re.compile(r"(\d|גרם|גר'|ק\"ג|ק״ג|קג|ליטר|מ\"ל|יח'|יחידות|מארז|חבילה|שקית)")


def _fts_in(c, match, stores, limit=600):
    """כמו _fts, אבל רק מוצרים שנמכרים בסניפים האלה — כדי ש"עגבני"* לא ייתקע ב-400 התוצאות הראשונות מכל הארץ."""
    return c.execute(f"""select i.code, i.name, bm25(items_fts) r, coalesce(pp.stores, 0) pop, i.weighted
                         from items_fts join items i on i.id = items_fts.rowid left join item_pop pp on pp.code = i.code
                         where items_fts match ? and exists (select 1 from prices p where p.item = i.id and p.store in ({','.join('?' * len(stores))}))
                         order by r limit {int(limit)}""", (match, *stores)).fetchall()


# שם ביתי ← איך זה כתוב בקבצי הרשתות ("גמבה" לא מופיעה בשם, רק "פלפל אדום"; בלי זה נמצאו "תמר מג'הול גמבו")
FRESH_ALIAS = {"גמבה": "פלפל אדום", "גמבות": "פלפל אדום", "עגבינה": "עגבניה", "עגבינות": "עגבניות"}


def _fresh_match(toks):
    return " AND ".join("(" + " OR ".join('"' + x.replace('"', "") + '"*' for x in _stems(t)) + ")" for t in toks)


def fresh_by_store(c, q, stores):
    """לכל סניף — המוצר הטרי שלו לפי השם שלו בסניף (שאילתה אחת לכל הסניפים). כשברשימה של כל העיר
    העגבניה של סניף מסוים לא נכנסה (אושר עד חיפה: "עגבניה" 6.90, אבל יצא "לא נמצא")."""
    toks = _toks(FRESH_ALIAS.get(norm(q), q))
    if not toks or not stores:
        return {}
    # קודם השמות (מהירה: בלי מחירים), ורק לפריטים שעברו — המחירים בסניפים. join ישיר של FTS עם המחירים לקח 7 שניות באלעד
    good = {r["id"]: (r["code"], r["name"], r["pop"]) for r in c.execute(
        """select i.id, i.code, i.name, coalesce(pp.stores, 0) pop from items_fts join items i on i.id = items_fts.rowid
           left join item_pop pp on pp.code = i.code where items_fts match ? limit 5000""", (_fresh_match(toks),))
        if fresh_rank(q, r["name"]) == 2}
    out, ids = {}, list(good)
    for i in range(0, len(ids), 500):
        part = ids[i:i + 500]
        for r in c.execute(f"select store, item from prices where item in ({','.join('?' * len(part))}) and store in ({','.join('?' * len(stores))})", (*part, *stores)):
            code, name, pop = good[r["item"]]
            out.setdefault(r["store"], []).append((len(name) < 30, pop, code))
    return {st: [x[2] for x in sorted(v, reverse=True)[:12]] for st, v in out.items()}


def fresh_candidates(c, q, k=16, stores=None):
    """מוצר טרי לפי משקל ("עגבניות", "חזה עוף"): גם ביחיד/ברבים, בלי מעובדים (חמוצים, מרוסק, קפוא, מיץ...),
    השם צריך להתחיל במוצר עצמו ("עגבניה" כן, "שוופס תפוח" לא), והשם הקצר והפשוט קודם ("עגבניה" לפני "עגבניות שרי")."""
    q = FRESH_ALIAS.get(norm(q), q)
    toks = _toks(q)
    if not toks:
        return []
    nq = norm(q)
    heads = _stems(toks[0])
    rows = _fts_in(c, _fresh_match(toks), stores) if stores else _fts(c, _fresh_match(toks))
    strict, loose, other = {}, {}, set()
    for r in rows:
        name = norm(r["name"])
        if PROCESSED.search(name) and not PROCESSED.search(nq):
            continue
        if OTHER_KIND.search(name) and not OTHER_KIND.search(nq):  # "תפוחים" ≠ תפוח אדמה, "עגבניות" ≠ שרי / תמר
            extra = 1
            other.add(r["code"])
        else:
            extra = 0
        words = name.split()
        lead = words[1] if len(words) > 1 and words[0] in ("מארז", "סלסלת", "ארגז") else (words[0] if words else "")
        # bm25 רק במשקל קטן: "עגבניות קוביות" מתאים לכל צורות המילה (עגבניות*, עגבני*) וקיבל ציון גבוה מ"עגבניה" הטרייה
        score = (-0.3 * r["r"] + math.log1p(r["pop"]) - 0.9 * max(0, len(words) - len(toks)) - 2.5 * extra
                 + (0 if PACKED.search(name) else 1.5) + (1.0 if ("weighted" in r.keys() and r["weighted"]) else 0))
        if any(lead.startswith(h) for h in heads):
            strict[r["code"]] = max(score, strict.get(r["code"], -1e9))
        else:
            loose[r["code"]] = max(score, loose.get(r["code"], -1e9))
    pick = strict or loose
    # סוג אחר (שרי, תמר, אדמה...) תמיד אחרי הרגיל — גם כשהוא פופולרי יותר ("עגבניה" 8.90 לפני "עגבניות שרי" 20.90 באושר עד)
    ranked = [code for code, _ in sorted(pick.items(), key=lambda kv: (kv[0] in other, -kv[1]))][:k]
    if ranked:
        return ranked
    # אין בכלל טרי — החיפוש הרגיל, עדיין בלי מעובדים
    out = candidates(c, q, k=k * 2, stores=stores)
    if out and not PROCESSED.search(nq):
        names = {r[0]: norm(r[1]) for r in c.execute(f"select code, name from items where code in ({','.join('?' * len(out))})", out)}
        out = [x for x in out if not PROCESSED.search(names.get(x, ""))]  # עדיף בלי מחיר מאשר מחיר של חמוצים
    return weighted_first(c, out[:k])


def same_thing(q, name):
    """קוד פנימי קצר ("402", "5") הוא מוצר אחר בכל רשת: ברשת אחת עגבניה ובאחרת "עמלת החזרת צ'ק".
    מקבלים קוד כזה בסניף רק כשהשם שלו שם מתאים לבקשה."""
    toks = _toks(FRESH_ALIAS.get(norm(q), q))
    n = norm(name)
    return not toks or any(h in n for h in _stems(toks[0]))


def fresh_rank(q, name):
    """אותו ברקוד נקרא אחרת בכל רשת: ברשת אחת "עגבניה" ובאחרת "עגבניות קוביות יכין". לכן בודקים שוב לפי השם *בסניף עצמו*:
    2 = המוצר הרגיל ("עגבניה"), 1 = בבקשה של כמה מילים, שם שלא מתחיל במוצר ("עוף חזה"), 0 = לא זה: מעובד (מרוסק, רוטב, קוביות),
    אריזה בגרמים
    או סוג אחר (שרי, תמר, אשכולות) — לא מחליפים בלי אישור הלקוח, עדיף "לא נמצא"."""
    q = FRESH_ALIAS.get(norm(q), q)
    nq, n = norm(q), norm(name)
    if (PROCESSED.search(n) and not PROCESSED.search(nq)) or (OTHER_KIND.search(n) and not OTHER_KIND.search(nq)) or not same_thing(q, name):
        return 0
    if GRAMS.search(n) and not GRAMS.search(nq):  # "עגבניות מחנה יהודה 400ג", "עגבניות לשקשוקה 240 גרם" — אריזה, לא טרי לפי ק"ג
        return 0
    toks, words = _toks(q), n.split()
    lead = words[1] if len(words) > 1 and words[0] in ("מארז", "סלסלת", "ארגז") else (words[0] if words else "")
    if bool(toks) and any(lead.startswith(h) for h in _stems(toks[0])):
        return 2
    # השם לא מתחיל במוצר: בבקשה של מילה אחת זה תמיד משהו אחר ("ברוסקטות עם עגבניות", "היינץ מתבל עגבניות")
    return 1 if len(toks) > 1 else 0


SIZE_WORDS = {"גדול": "l", "גדולות": "l", "לארג": "l", "בינוני": "m", "בינוניות": "m", "מדיום": "m", "מידיום": "m", "קטן": "s", "קטנות": "s", "ענק": "xl"}


def _marks(name):
    """המילים בשם המוצר, ובנפרד מה שמבדיל בין גרסאות של אותו מוצר: מספרים (30, 18, 500) ומידות (L, M, XL — וגם "גדול", "בינוני")."""
    words = {SIZE_WORDS.get(w, w) for w in re.findall(r"\w+", norm(name).lower())}
    return words, {w for w in words if w.isdigit() or re.fullmatch(r"x{0,2}[sml]", w)}


def closest_to(c, code, q, stores, pool=None, k=12):
    """המוצר המדויק שנבחר לא נמכר בסניף — מה הכי דומה *לו*, לא לשם ברשימה.
    "תבנית 30 L" ← קודם תבנית של 30 במידה L ("ביצים 30 יח' גדול"), ולא "ביצים M 18" רק כי היא הכי נפוצה.
    לאותו מוצר (ביצים, ירקות) יש ברקוד אחר בכל רשת — לכן מחפשים רחב (השם שנבחר, השם ברשימה וכל מילה לבד),
    ומדרגים: אותה כמות באריזה, אותם מספרים ומידה, כמה שיותר מילים משותפות. רק הצעה — הלקוח מחליט אם להחליף."""
    pool = pool or candidates
    ref = c.execute("select name, qty, unit from items where code = ? limit 1", (code,)).fetchone()
    found = pool(c, q, k=30, stores=stores)
    if not ref:
        return found[:k]
    for t in [ref["name"]] + _toks(q):
        if not t.isdigit():
            found += candidates(c, t, k=30, stores=stores)
    found = list(dict.fromkeys(found))
    if not found:
        return []
    words, marks = _marks(ref["name"])
    words |= _marks(q)[0]
    info = {r["code"]: r for r in c.execute(f"select code, name, qty, unit from items where code in ({','.join('?' * len(found))})", found)}

    def score(n_code):
        n, cd = n_code
        r = info.get(cd)
        if not r:
            return (-99, n)
        w, m = _marks(r["name"])
        same_pack = bool(ref["qty"]) and r["qty"] == ref["qty"] and norm(r["unit"]) == norm(ref["unit"])
        return (3 * len(m & marks) - 3 * len(m - marks) + len(w & words) + (4 if same_pack else 0), -n)

    return [cd for _, cd in sorted(enumerate(found), key=score, reverse=True)][:k]


# ביצים: "ביצים" בלי מספר = תבנית של 30 — מה שמשפחה קונה. בקבצים התבניות של 12/18 הכי נפוצות (ברקוד אחד לכל הרשתות),
# ולכל רשת ברקוד משלה ל-30, אז בלי זה יצא "ביצים 18 M" ו"הכי זול" השווה 18 ביצים מול 30.
# מה שהלקוח כותב קובע: "12 ביצים", "ביצים M", "ביצים 18 L".
EGG_QWORDS = {"ביצים", "ביצה", "ביצי", "תבנית", "תבניות", "טריות", "טריים", "ארוזות", "ארוז", "משק", "יח", "יחידות", "של", "רגילות",
              "l", "m", "s", "xl", "גדולות", "גדול", "בינוניות", "בינוני", "קטנות", "קטן", "ענק", "לארג", "מדיום"}
EGG_COUNTS = (6, 10, 12, 15, 18, 20, 24, 30)
EGG_DEFAULT = 30
EGG_JUNK = re.compile(r"(סלט|אטרי|איטרי|נודלס|קינדר|שוקולד|פסטה|מיונז|ממרח|הפתעה|חביתה|אבקת|מקושקש|קשות|מבושל|קרם|עוגה|עוגי|ביסקוו|חלה|לחמני|ספגטי|פתיתים|"
                      r"לביבות|קציצ|ביצי דג|קפוא|פסחא|צבע|מחזיק|קופסת|מתקן|קרטון ריק|שליו|אווז|ברווז|הודו|דגים|ממולא|במילוי|תבנית אפיה|תבנית לאפיה|סיליקון|מאפין|עגול|מלבנ)")
EGG_KIND = re.compile(r"(אורגני|אומגה|חופש|כפרי|ביולוג|מועשר|שמש|דיאט|ללא כלוב)")


def egg_want(q):
    """אם הבקשה היא ביצים רגילות — (כמה ביצים, מידה או ""). אחרת None (גם "סלט ביצים", "ביצים אורגניות")."""
    words = [SIZE_WORDS.get(w, w) for w in re.findall(r"\w+", norm(q).lower())]
    if not any(w.startswith("ביצ") for w in words) or not all(w in EGG_QWORDS or w.isdigit() or w in ("l", "m", "s", "xl") for w in words):
        return None
    nums = [int(w) for w in words if w.isdigit() and int(w) in EGG_COUNTS]
    size = next((w for w in words if w in ("l", "m", "s", "xl")), "")
    return (nums[0] if nums else EGG_DEFAULT, size)


def egg_pack(name, qty=None):
    """תבנית ביצים לפי השם בסניף: (כמה ביצים, מידה, סוג אחר?) — או None כשזה לא ביצים לקנייה ("סלט ביצים", "אטריות ביצים")."""
    n = norm(name).lower()
    if not ("ביצ" in n or "תבנית" in n) or EGG_JUNK.search(n) or GRAMS.search(n):
        return None
    marks = _marks(n)[1]
    nums = {int(x) for x in re.findall(r"(?<![\d.])\d{1,2}(?![\d.])", n) if int(x) in EGG_COUNTS}  # "30יח", "18יח'" — המספר צמוד למילה
    count = nums.pop() if len(nums) == 1 else (int(qty) if qty and int(qty) in EGG_COUNTS and qty == int(qty) else 0)
    size = next((m for m in ("xl", "l", "m", "s") if m in marks), "")
    if "ביצ" not in n and not (count and size):  # "תבנית 30 L" כן; "תבנית קפיץ 30" (כלי אפייה) לא
        return None
    return count, size, bool(EGG_KIND.search(n))


def egg_label(pack, price):
    """מה מציגים ליד השם: כמה ביצים, איזו מידה (גם כשהרשת לא כתבה), ומחיר לביצה — להשוות 12 מול 30."""
    count, size, _ = pack
    if not count:
        return None
    return {"eggs": count, "size": size.upper(), "per_egg": round(price / count, 2) if price else None}


def egg_candidates(c, want, stores, k=40):
    """כל תבניות הביצים שנמכרות בסניפים, מסודרות: קודם הכמות שביקשו (30 כברירת מחדל), אחר כך המידה שביקשו
    (ובלי מידה — L ואז M), רגילות לפני אורגניות/אומגה, ושם שכתוב בו המידה לפני שם בלי מידה.
    מחזיר (בכמות שביקשו, כל השאר)."""
    count, size = want
    rows = []
    for m in ('"ביצ"*', '"תבנית"*'):
        rows += _fts_in(c, m, stores, limit=1500) if stores else _fts(c, m)
    info = {r["code"]: r for r in c.execute(f"select code, name, qty from items where code in ({','.join('?' * len(rows))})",
                                            [r["code"] for r in rows])} if rows else {}
    pop = {r["code"]: r["pop"] for r in rows}
    exact, other = [], []
    for code in dict.fromkeys(r["code"] for r in rows):
        r = info.get(code)
        pk = r and egg_pack(r["name"], r["qty"])
        if not pk or len(code) < 7:
            continue
        n, sz, kind = pk
        score = (3 if size and sz == size else 0) - (2 if size and sz and sz != size else 0) \
            + (0 if size else {"l": 4, "m": 2, "xl": 1}.get(sz, 0)) - 6 * kind + math.log1p(pop.get(code, 0)) / 3
        # בלי מידה: L בכל סניף שיש (השוואה הוגנת), לא M רק כי היא פופולרית יותר; אומגה/אורגני תמיד אחרי רגילות
        (exact if n == count else other).append((score - abs(n - count) / 6 if n else score - 5, code))
    by = lambda xs: [cd for _, cd in sorted(xs, reverse=True)]
    return by(exact)[:k], by(other)[:k]


def assumed_per_kg(name, price, pk, weighted):
    """פרי/ירק בלי נתון משקל בקובץ ("מלפפון" 7.90, בלי גרם/יחידות בשם) — ברשתות המחיר הזה הוא לק"ג. מסומן כהערכה."""
    if pk:
        return pk, False
    if weighted is not None and not weighted:
        return None, False
    n = norm(name)
    if not PACKED.search(n) and not PROCESSED.search(n) and price and 0.3 <= price <= 300:
        return float(price), True
    return None, False


def weighted_first(c, codes):
    """מוצרי שקילה לפני ארוזים (כשמבקשים לפי משקל), ובלי לשנות את הסדר בתוך כל קבוצה."""
    if not codes:
        return codes
    w = {r[0] for r in c.execute(f"select distinct code from items where weighted = 1 and code in ({','.join('?' * len(codes))})", codes)}
    return [x for x in codes if x in w] + [x for x in codes if x not in w]


def active_promos(c, stores, codes):
    if not stores or not codes:
        return {}
    t = time.strftime("%Y-%m-%d %H:%M:%S")
    qs, qc = ",".join("?" * len(stores)), ",".join("?" * len(codes))
    rows = c.execute(f"""select pi.store, pi.code, pr.description, pr.min_qty, pr.discounted_price, pr.ends
                         from promo_items pi join promos pr on pr.store = pi.store and pr.promo_id = pi.promo_id
                         where pi.store in ({qs}) and pi.code in ({qc}) and pr.public = 1
                           and (pr.starts = '' or pr.starts <= ?) and (pr.ends = '' or pr.ends >= ?)""",
                     (*stores, *codes, t, t)).fetchall()
    out = {}
    for r in rows:
        if xmlparse.no_price_deal(r["description"], r["min_qty"]):  # רק בסיבוס / בכרטיס, או מתנה — לא המחיר שכולם משלמים
            continue
        out.setdefault((r["store"], r["code"]), dict(r))
    return out


def cost(price, qty, promo):
    """כמה משלמים על qty יחידות, עם המבצע אם הוא חל."""
    regular = round(price * qty, 2)
    if not promo or not promo.get("discounted_price"):
        return regular, regular, None
    n, dp = max(1, int(round(promo.get("min_qty") or 1))), promo["discounted_price"]
    if n == 1:
        dp = xmlparse.unit_deal_price(price, dp, promo.get("description"))
        if not dp:
            return regular, regular, None
    if n > 1 and dp < price * n:  # "3 ב-20"
        sets = int(qty // n)
        total = sets * dp + (qty - sets * n) * price
    elif dp < price:  # מחיר מבצע ליחידה
        n, total = 1, dp * qty
    else:
        return regular, regular, None
    deal = {"text": promo["description"], "min_qty": n, "price": dp, "until": (promo.get("ends") or "")[:10]}
    return round(min(total, regular), 2), regular, deal


KG_UNIT = re.compile(r"ק\"?ג|קילו|קג|kg", re.I)
G_UNIT = re.compile(r"גרם|גר\b|גר$|ג$|gr|^g$", re.I)


def per_kg(price, qty, unit, weighted):
    """המחיר לק"ג. מוצר שקילה (bIsWeighted): ItemPrice הוא המחיר ליחידת המידה (בדרך כלל ק"ג, לפעמים 100 גרם).
    מוצר ארוז במשקל ידוע ("שרי 500 גרם"): מחיר האריזה חלקי המשקל. None = אי אפשר לדעת (יחידות, ליטר...)."""
    u = norm(unit or "")
    m = re.search(r"\d+(?:\.\d+)?", u)
    n = float(m.group(0)) if m else 0
    q = qty if qty and qty > 0 else 0
    if KG_UNIT.search(u):
        kgs = (n or 1) if weighted else (q or 1) * (n or 1)
    elif G_UNIT.search(u):
        kgs = (n or (q if q >= 50 else 1000)) / 1000 if weighted else (q or 1) * (n or 1) / 1000
    elif weighted and not u:
        kgs = 1
    else:
        return None
    if not kgs or kgs <= 0:
        return None
    v = round(price / kgs, 2)
    return v if 0.3 <= v <= 1500 else None


def kg_cost(price, kg, pk, weighted, promo):
    """כמה עולים kg ק"ג: מוצר שקילה ← לפי המחיר לק"ג (ומבצע לק"ג אם יש), ארוז ← כמה אריזות צריך."""
    if weighted:
        ratio = pk / price  # כמה "יחידות מחיר" יש בק"ג אחד (1 כשהמחיר לק"ג, 10 כשהמחיר ל-100 גרם)
        t, reg, deal = cost(price, kg * ratio, promo)
        return round(t, 2), round(reg, 2), deal, None
    pkg = price / pk  # משקל אריזה אחת בק"ג
    n = max(1, math.ceil(kg / pkg - 0.15))  # 1.05 ק"ג ← אריזה של 1 ק"ג מספיקה
    t, reg, deal = cost(price, n, promo)
    return t, reg, deal, n


def excluded(exclude, c):
    """רשתות שהמנהל הסתיר בבק אופיס (האתר שולח אותן ב-exclude=A,B), ורשתות כבויות או בלי עדכון כמה ימים (chains.inactive),
    כדי שמחיר ישן לא ייכנס להשוואה כאילו הוא עדכני."""
    return {x.strip() for x in (exclude or "").split(",") if x.strip()} | C.inactive(c, db.now())


def online_stores(c, chain="", skip=()):
    """אתר ההזמנות של כל רשת (שופרסל ONLINE...) — משלוח לכל הארץ, אז נכנס להשוואה בכל עיר. אחד לכל רשת: זה עם הכי הרבה מחירים."""
    chain, ok = chain_filter(chain)
    try:
        rows = c.execute("""select s.*, (select count(*) from prices p where p.store = s.id) n from stores s
                            where s.online = 1""" + (" and s.chain = ?" if chain else ""), (chain,) if chain else ()).fetchall()
    except Exception:  # מסד נתונים שעוד לא עודכן (אין עמודת online)
        return []
    best = {}
    for r in rows:
        if r["n"] and r["chain"] not in skip and ok(r) and r["n"] > best.get(r["chain"], (None, 0))[1]:
            best[r["chain"]] = (r, r["n"])
    return [r for r, _ in best.values()]


def mix_chains(rows):
    """עיר גדולה (בירושלים כ-150 סניפים) כשאפשר להשוות רק חלק: סניף מכל רשת לפי התור, ולא הראשונים במאגר —
    אחרת רשת שנוספה מאוחר (יש חסד) לא נכנסה בכלל להשוואה."""
    groups = {}
    for r in rows:
        groups.setdefault(shown_chain(r["chain"], r["sub_chain"], r["name"]), []).append(r)
    out, queues = [], list(groups.values())
    while queues:
        out += [q.pop(0) for q in queues]
        queues = [q for q in queues if q]
    return out


def pick_stores(c, stores="", city="", chain="", lat=None, lng=None, limit=30, exclude="", online=True):
    limit = max(1, min(MAX_STORES, limit))
    whole, (chain, ok) = chain, chain_filter(chain)
    if stores:
        keys = [s for s in stores.split(",") if s][:MAX_STORES]
        rows = c.execute(f"select * from stores where key in ({','.join('?' * len(keys))})", keys).fetchall()
    elif city:
        q = "select * from stores where ncity(city) = ?" + (" and chain = ?" if chain else "")
        rows = c.execute(q, (norm_city(city), chain) if chain else (norm_city(city),)).fetchall()
    elif lat is not None and lng is not None:
        d = 0.45  # בערך 50 ק"מ
        rows = c.execute("select * from stores where lat between ? and ? and lng between ? and ?" + (" and chain = ?" if chain else ""),
                         (lat - d, lat + d, lng - d, lng + d, *([chain] if chain else []))).fetchall()
    else:
        raise HTTPException(400, "צריך לבחור עיר, סניפים או מיקום")
    skip = excluded(exclude, c)
    rows = [r for r in rows if r["chain"] not in skip and (stores or ok(r))]
    if not stores:  # סניפים בלי אף מחיר (בית מרקחת, סניף שהקבצים שלו עוד לא ירדו) לא תופסים מקום ברשימה
        has = with_prices(c, [r["id"] for r in rows])
        if has:
            rows = [r for r in rows if r["id"] in has]
    if lat is not None and lng is not None:
        rows = sorted(rows, key=lambda r: km(lat, lng, r["lat"], r["lng"]) if r["lat"] is not None else 1e9)
    elif not stores and len(rows) > limit:
        rows = mix_chains(rows)
    rows = rows[:limit]
    if online and not stores:  # ההזמנה מהאתר של הרשת — גם כשאין לה סניף בעיר
        have = {r["id"] for r in rows}
        extra = [r for r in online_stores(c, whole, skip) if r["id"] not in have]
        rows = rows[:max(1, limit - len(extra))] + extra
    return rows


def with_prices(c, ids):
    out = set()
    for i in range(0, len(ids), 500):
        part = ids[i:i + 500]
        out.update(r[0] for r in c.execute(
            f"select id from stores s where id in ({','.join('?' * len(part))}) and exists (select 1 from prices p where p.store = s.id)", part))
    return out


# ---------- נקודות הקצה ----------

@app.get("/health")
def health():
    c = con()
    st = c.execute("select max(last_ok) t, count(*) n from chain_status where last_ok is not null").fetchone()
    return {"ok": True, "stores": c.execute("select count(*) from stores").fetchone()[0],
            "chains": st["n"], "updated": st["t"]}


@app.get("/logos")
def logos_list():
    """🏷️ הסמלים הרשמיים שנשמרו (yam/logos.py): שם הרשת כפי שמוצג ← קוד, לכתובת /logo/<קוד>"""
    idx = logos.index(DATA_DIR)
    return {v.get("name") or C.hebrew(k): k for k, v in idx.items() if v.get("type") and k in logos.SITES}


@app.get("/logo/{code}")
def logo_file(code: str):
    if code not in logos.SITES:
        raise HTTPException(404, "אין סמל")
    k = (logos.index(DATA_DIR).get(code) or {}).get("type")
    try:
        with open(os.path.join(DATA_DIR, "logos", code), "rb") as f:
            b = f.read(logos.MAX_BYTES + 1)
    except OSError:
        raise HTTPException(404, "אין סמל")
    if not k or logos.kind_of(b) != k:
        raise HTTPException(404, "אין סמל")
    return Response(b, media_type=logos.TYPES[k], headers={"Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff"})


@app.get("/chains")
def chains_list():
    c = con()
    rows = c.execute("""select s.chain, count(*) stores, cs.last_ok, cs.items, cs.error from stores s
                        left join chain_status cs on cs.chain = s.chain group by s.chain order by stores desc""").fetchall()
    # רשת נפרדת שיושבת על הקבצים של רשת אחרת (יש חסד בקבצים של שופרסל) מופיעה בשם שלה, כדי שאפשר יהיה לבחור רק אותה
    split = {}
    if SPLIT:
        for s in c.execute(f"select chain, sub_chain, name from stores where chain in ({','.join('?' * len(SPLIT))})", list(SPLIT)):
            label = split_chain(s["chain"], s["sub_chain"], s["name"])
            if label:
                split[(s["chain"], label)] = split.get((s["chain"], label), 0) + 1
    off = C.inactive(c, db.now())
    out = []
    for r in rows:
        if r["chain"] in off:  # כבויה / לא התעדכנה כמה ימים / בלי מוצרים: לא מוצגת כרשת תקינה עם מחירים ישנים
            continue
        own = sum(n for (ch, _), n in split.items() if ch == r["chain"])
        common = {"items": r["items"] or 0, "updated": r["last_ok"], "ok": not r["error"], "base": r["chain"]}
        if r["stores"] > own:
            out.append({"chain": r["chain"], "name": C.hebrew(r["chain"]), "stores": r["stores"] - own, **common})
        out += [{"chain": f"{ch}|{label}", "name": label, "stores": n, **common} for (ch, label), n in split.items() if ch == r["chain"]]
    return out


@app.get("/cities")
def cities(q: str = Query("", max_length=40)):
    c = con()
    rows = c.execute("""select min(city) city, count(*) n, avg(lat) lat, avg(lng) lng from stores
                        where city <> '' and ncity(city) like ? group by ncity(city) order by n desc limit 40""", (norm_city(q) + "%",)).fetchall()
    return [{"city": r["city"], "stores": r["n"], "lat": r["lat"], "lng": r["lng"]} for r in rows]


@app.get("/stores")
def stores(city: str = Query("", max_length=40), chain: str = Query("", max_length=40), q: str = Query("", max_length=60),
           lat: float = Query(None, ge=29, le=34), lng: float = Query(None, ge=34, le=36.5), limit: int = Query(50, ge=1, le=200),
           exclude: str = Query("", max_length=1000)):
    c = con()
    where, args = [], []
    if city:
        where.append("ncity(city) = ?")
        args.append(norm_city(city))
    chain, ok = chain_filter(chain)
    if chain:
        where.append("chain = ?")
        args.append(chain)
    for w in q.split()[:5]:  # "רמי לוי בני ברק": כל מילה צריכה להופיע בשם הרשת, בשם הסניף, בכתובת או בעיר
        codes = [k for k, v in C.HEBREW.items() if w in v or w.upper() in k]
        part = "name like ? or address like ? or city like ? or sub_chain like ? or ncity(city) = ?"
        args += [f"%{w}%"] * 4 + [norm_city(w)]
        if codes:
            part += f" or chain in ({','.join('?' * len(codes))})"
            args += codes
        for ch, splits in SPLIT.items():  # "ברכל טוב" בקובץ נקרא "ברכל"
            for label, words in splits:
                if w in label:
                    for x in words:
                        part += " or (chain = ? and (sub_chain like ? or name like ?))"
                        args += [ch, f"%{x}%", f"%{x}%"]
        where.append("(" + part + ")")
    if lat is not None and lng is not None and not city:
        where.append("lat between ? and ? and lng between ? and ?")
        args += [lat - 0.45, lat + 0.45, lng - 0.45, lng + 0.45]
    if not where:
        raise HTTPException(400, "צריך עיר, רשת, חיפוש או מיקום")
    skip = excluded(exclude, c)
    rows = [r for r in c.execute("select * from stores where " + " and ".join(where) + " limit 2000", args).fetchall() if r["chain"] not in skip and ok(r)]
    if lat is not None and lng is not None:
        rows = sorted(rows, key=lambda r: km(lat, lng, r["lat"], r["lng"]) if r["lat"] is not None else 1e9)
    return [store_json(r, lat, lng) for r in rows[:limit]]


@app.get("/prices")
def prices(store: str = Query(..., max_length=40), items: str = Query(..., max_length=4000)):
    c = con()
    s = c.execute("select * from stores where key = ?", (store,)).fetchone()
    if not s:
        raise HTTPException(404, "הסניף לא נמצא")
    if s["chain"] in C.inactive(c, db.now()):
        raise HTTPException(404, "הרשת הזאת לא מתעדכנת כרגע, אז לא מציגים מחירים ישנים")
    out = []
    for it in parse_items(items):
        def find(codes):
            if not codes:
                return []
            return c.execute(f"""select i.code, i.name, p.price, p.unit_price, p.updated_at, i.qty, i.unit, i.weighted from prices p join items i on i.id = p.item
                                 where p.store = ? and i.code in ({','.join('?' * len(codes))})""", (s["id"], *codes)).fetchall()
        similar = False
        codes = [it["code"]] if it.get("code") else []
        rows = find(codes)
        egg = None if codes or it.get("kg") else egg_want(it["q"])
        if egg:  # "ביצים" = תבנית 30; כשאין בסניף בכמות שביקשו — רק הצעה (similar), לא נכנס לסכום
            exact, other = egg_candidates(c, egg, [s["id"]])
            codes = exact
            rows = find(exact)
            if not rows:
                similar, codes = True, other
                rows = find(other)
        elif not rows:  # בלי מוצר מדויק, או שהמוצר שנבחר לא נמכר בסניף הזה — ההתאמות הקרובות
            pool = fresh_candidates if it.get("kg") else candidates
            if codes:
                similar = True
                codes = closest_to(c, codes[0], it["q"], [s["id"]], pool)
            else:
                codes = pool(c, it["q"], k=12, stores=[s["id"]])
            rows = [r for r in find(codes) if len(r["code"]) >= 7 or same_thing(it["q"], r["name"])]
            if it.get("kg"):  # לפי השם בסניף הזה — לא "עגבניות קוביות" רק כי ברשת אחרת אותו ברקוד נקרא "עגבניה"
                rows = [r for r in rows if fresh_rank(it["q"], r["name"])]
        rank = {code: n for n, code in enumerate(codes)}
        rows = sorted(rows, key=lambda r: (-fresh_rank(it["q"], r["name"]) if it.get("kg") and not it.get("code") else 0, rank.get(r["code"], 99)))[:5]
        promos = active_promos(c, [s["id"]], [r["code"] for r in rows])
        found = []
        for r in rows:
            pk = per_kg(r["price"], r["qty"], r["unit"], r["weighted"])
            guess = False
            if it.get("kg") and not pk:
                pk, guess = assumed_per_kg(r["name"], r["price"], pk, r["weighted"])
            promo = promos.get((s["id"], r["code"]))
            x = {"code": r["code"], "name": r["name"], "price": r["price"], "unit_price": r["unit_price"], "updated": r["updated_at"]}
            if it.get("kg") and pk:
                total, regular, deal, pkgs = kg_cost(r["price"], it["kg"], pk, r["weighted"] or guess, promo)
                x.update(kg=it["kg"], weighted=bool(r["weighted"] or guess), **({"pkgs": pkgs} if pkgs else {}))
            else:
                total, regular, deal = cost(r["price"], it["qty"], promo)
            if pk:
                x["per_kg"] = pk
            x.update(cost=total, regular=regular, deal=deal)
            if similar:
                x["similar"] = True
            if guess:
                x["per_kg_guess"] = True
            pack = egg and egg_pack(r["name"], r["qty"])
            if pack and egg_label(pack, x["cost"] / max(1, it["qty"])):
                x["pack"] = egg_label(pack, x["cost"] / max(1, it["qty"]))
            found.append(x)
        if it.get("kg"):  # מה שידוע המחיר שלו לק"ג קודם
            found.sort(key=lambda m: 0 if m.get("per_kg") else 1)
        out.append({k: v for k, v in it.items() if k != "code"} | {"matches": found})
    return {"store": store_json(s), "items": out}


@app.get("/compare")
def compare(items: str = Query(..., max_length=4000), city: str = Query("", max_length=40), stores: str = Query("", max_length=2400),
            chain: str = Query("", max_length=40), lat: float = Query(None, ge=29, le=34), lng: float = Query(None, ge=34, le=36.5),
            limit: int = Query(30, ge=1, le=MAX_STORES), exclude: str = Query("", max_length=1000), online: int = Query(1, ge=0, le=1)):
    c = con()
    wanted = parse_items(items)
    if not wanted:
        raise HTTPException(400, "אין מוצרים להשוואה")
    srows = pick_stores(c, stores, city, chain, lat, lng, limit, exclude, online=bool(online))
    sid = [r["id"] for r in srows]
    if not sid:
        return {"items": wanted, "stores": [], "missing": [w["q"] for w in wanted]}
    per_item = []
    all_codes = set()
    for w in wanted:
        if w.get("code"):  # מוצר שנבחר מדויק — רק הוא, בכל הסניפים
            codes = [w["code"]]
        elif not w.get("kg") and egg_want(w["q"]):  # ביצים: רק בכמות שביקשו (30), שלא ישווה 18 ביצים מול 30
            codes = egg_candidates(c, egg_want(w["q"]), sid, k=80)[0]
        else:  # לפי משקל: יותר אפשרויות, כי לכל רשת קוד פנימי משלה לעגבניה בשקילה (ומה שחסר — בסניף עצמו, למטה)
            codes = fresh_candidates(c, w["q"], k=60, stores=sid) if w.get("kg") else candidates(c, w["q"], stores=sid)
        per_item.append(codes)
        all_codes.update(codes)
    have = {}
    kg_codes = {code for n, codes in enumerate(per_item) if wanted[n].get("kg") for code in codes}

    def load(codes, stores):
        if not codes:
            return
        qc, qs = ",".join("?" * len(codes)), ",".join("?" * len(stores))
        for r in c.execute(f"""select p.store, i.code, i.name, p.price, i.qty, i.unit, i.weighted from items i join prices p on p.item = i.id
                               where i.code in ({qc}) and p.store in ({qs})""", (*codes, *stores)):
            pk = per_kg(r["price"], r["qty"], r["unit"], r["weighted"])
            wtd = r["weighted"]
            if not pk and r["code"] in kg_codes:  # פרי/ירק בלי נתון משקל — המחיר לק"ג (הערכה)
                pk, guess = assumed_per_kg(r["name"], r["price"], None, r["weighted"])
                wtd = wtd or guess
            have.setdefault(r["store"], {})[r["code"]] = (r["name"], r["price"], pk, wtd, r["qty"])

    def pick(s, n, codes):
        by_kg = bool(wanted[n].get("kg"))
        best = 0
        for code in codes:  # אותו מוצר בכל הסניפים כשאפשר — ואם אין, ההתאמה הבאה (לפי משקל: רק מה שיודעים את המחיר שלו לק"ג)
            if code in have.get(s, {}) and (not by_kg or have[s][code][2]) and (len(code) >= 7 or same_thing(wanted[n]["q"], have[s][code][0])):
                if not by_kg or wanted[n].get("code"):
                    chosen[(s, n)] = code
                    return 2
                fr = fresh_rank(wanted[n]["q"], have[s][code][0])  # לפי השם בסניף הזה: רגיל קודם, מעובד אף פעם
                if fr > best:
                    chosen[(s, n)], best = code, fr
                    if fr == 2:
                        break
        return best

    load(list(all_codes), sid)
    chosen = {}
    for n, codes in enumerate(per_item):
        weak = [s for s in sid if pick(s, n, codes) < 2]
        if weak and wanted[n].get("kg") and not wanted[n].get("code"):
            # ברשימה של כל העיר המוצר הטרי של הסניף לא נכנס — חיפוש בסניפים האלה עצמם, לפי השם בכל סניף
            own = fresh_by_store(c, wanted[n]["q"], weak)
            extra = {x for v in own.values() for x in v}
            kg_codes.update(extra)
            load(list(extra), weak)
            for s in weak:
                pick(s, n, own.get(s, []) + codes)
    promos = active_promos(c, sid, list({v for v in chosen.values()}))
    result = []
    for r in srows:
        lines, total, regular = [], 0.0, 0.0
        for n, w in enumerate(wanted):
            code = chosen.get((r["id"], n))
            if not code:
                lines.append({"q": w["q"], "qty": w["qty"], "found": False})
                continue
            name, price, pk, wtd, pq = have[r["id"]][code]
            line = {"q": w["q"], "qty": w["qty"], "found": True, "code": code, "name": name, "price": price}
            if w.get("kg"):
                t, reg, deal, pkgs = kg_cost(price, w["kg"], pk, wtd, promos.get((r["id"], code)))
                line.update(kg=w["kg"], per_kg=pk, weighted=bool(wtd))
                if pkgs:
                    line["pkgs"] = pkgs
            else:
                t, reg, deal = cost(price, w["qty"], promos.get((r["id"], code)))
                if pk and wtd:
                    line["per_kg"] = pk
                pack = egg_want(w["q"]) and egg_pack(name, pq)
                if pack and egg_label(pack, t / max(1, w["qty"])):
                    line["pack"] = egg_label(pack, t / max(1, w["qty"]))
            total, regular = total + t, regular + reg
            line.update(cost=t, regular=reg, deal=deal)
            lines.append(line)
        d = store_json(r, lat, lng)
        d.update(total=round(total, 2), regular=round(regular, 2), found=sum(1 for x in lines if x["found"]), lines=lines)
        result.append(d)
    result.sort(key=lambda x: (-x["found"], x["total"]))
    missing = [w["q"] for n, w in enumerate(wanted) if not any((s, n) in chosen for s in sid)]
    return {"items": wanted, "stores": result, "missing": missing}


MAX_DEAL_STORES, MAX_PER_STORE = 8, 25


def store_deals(c, sid, per):
    """המבצעים הפעילים בסניף אחד: מוצר אחד לדוגמה לכל מבצע (זה שחוסכים בו הכי הרבה), הכי משתלמים קודם."""
    t = time.strftime("%Y-%m-%d %H:%M:%S")
    rows = c.execute("""select pr.promo_id, pr.description, pr.min_qty, pr.discounted_price, pr.ends,
                               i.code, i.name, p.price
                        from promos pr
                        join promo_items pi on pi.store = pr.store and pi.promo_id = pr.promo_id
                        join items i on i.code = pi.code and i.chain = (select chain from stores where id = pr.store)
                        join prices p on p.store = pr.store and p.item = i.id
                        where pr.store = ? and pr.public = 1
                          and (pr.starts = '' or pr.starts <= ?) and (pr.ends = '' or pr.ends >= ?)
                        limit 20000""", (sid, t, t)).fetchall()
    best, count = {}, {}
    for r in rows:
        if xmlparse.no_price_deal(r["description"], r["min_qty"]) or not r["price"]:
            continue
        count[r["promo_id"]] = count.get(r["promo_id"], 0) + 1
        n = max(1, int(round(r["min_qty"] or 1)))
        total, regular, deal = cost(r["price"], n, dict(r))
        if not deal:
            continue
        save = round(regular - total, 2)
        if regular and save >= regular * 0.95:  # "30 ב-3.30" — כמעט בחינם = טעות בקובץ הרשת
            continue
        old = best.get(r["promo_id"])
        if old is None or save > old["save"]:
            best[r["promo_id"]] = {"code": r["code"], "name": r["name"], "price": r["price"], "qty": deal["min_qty"],
                                   "deal_price": deal["price"], "regular": regular, "save": save,
                                   "pct": round(100 * save / regular) if regular else 0,
                                   "text": deal["text"], "until": deal["until"]}
    out = []
    for pid, d in best.items():
        if count[pid] > 1500:  # "כל החנות בהנחה" — לא מבצע על מוצר מסוים
            continue
        d["more"] = count[pid] - 1  # עוד כמה מוצרים באותו מבצע
        out.append(d)
    out.sort(key=lambda d: (-d["pct"], -d["save"]))
    return out[:per]


@app.get("/deals")
def deals(stores: str = Query(..., max_length=400), per: int = Query(12, ge=1, le=MAX_PER_STORE),
          exclude: str = Query("", max_length=1000)):
    """המבצעים הפעילים בכמה סניפים (למשל הסניפים הכי קרובים ללקוח). רק מבצעים לכל הלקוחות, עם מחיר רגיל ומחיר מבצע."""
    c = con()
    keys = [s for s in stores.split(",") if s][:MAX_DEAL_STORES]
    if not keys:
        raise HTTPException(400, "צריך לבחור סניפים")
    skip = excluded(exclude, c)
    rows = c.execute(f"select * from stores where key in ({','.join('?' * len(keys))})", keys).fetchall()
    order = {k: n for n, k in enumerate(keys)}
    rows = sorted((r for r in rows if r["chain"] not in skip), key=lambda r: order.get(r["key"], 99))
    return {"stores": [{"store": store_json(r), "deals": store_deals(c, r["id"], per)} for r in rows]}


@app.get("/products")
def products(q: str = Query(..., min_length=2, max_length=80), limit: int = Query(8, ge=1, le=12),
             exclude: str = Query("", max_length=1000), fresh: int = Query(0, ge=0, le=1)):
    """המוצרים שמתאימים לטקסט, כדי לבחור מוצר מדויק לפני ההשוואה: "חלב תנובה" ← קרטון 1 ליטר / שקית / בקבוק 2 ליטר.
    לכל מוצר: הברקוד, השם הנפוץ בקבצי הרשתות, היצרן, בכמה סניפים ורשתות הוא נמכר, ומחיר מינימום / חציון / מקסימום."""
    c = con()
    skip = excluded(exclude, c)
    fresh = fresh_pick(c, q, skip) if fresh else None  # רק בחירת מוצר ברשימה (js/070.js); סל העיר צריך ברקודים
    out = [fresh] if fresh else []
    for code in candidates(c, q, k=limit + (8 if fresh else 0)):
        if len(out) >= limit:
            break
        rows = [r for r in c.execute("""select i.chain, i.name, i.manufacturer, p.price, i.qty, i.unit, i.weighted from items i join prices p on p.item = i.id
                                        where i.code = ?""", (code,)).fetchall() if r["chain"] not in skip]
        if not rows:
            continue
        if fresh and any(fresh_rank(q, r["name"]) == 2 for r in rows):
            continue  # כבר בתוך "מלפפון (טרי, לפי ק״ג)" למעלה — לא עוד ריבוע לכל רשת
        names, makers = {}, {}
        for r in rows:
            names[r["name"]] = names.get(r["name"], 0) + 1
            if r["manufacturer"]:
                makers[r["manufacturer"]] = makers.get(r["manufacturer"], 0) + 1
        prices = sorted(r["price"] for r in rows)
        out.append({"code": code, "name": max(names, key=names.get), "manufacturer": max(makers, key=makers.get) if makers else "",
                    "stores": len(rows), "chains": len({r["chain"] for r in rows}),
                    "min": prices[0], "median": prices[len(prices) // 2], "max": prices[-1]})
        pks = sorted(v for v in (per_kg(r["price"], r["qty"], r["unit"], r["weighted"]) for r in rows) if v)
        if pks:  # מוצר שקילה / ארוז במשקל ידוע: המחיר החציוני לק"ג
            out[-1].update(per_kg=pks[len(pks) // 2], weighted=any(r["weighted"] for r in rows))
    return out


def fresh_pick(c, q, skip=()):
    """פרי / ירק / בשר טרי ("מלפפון"): ריבוע אחד ראשון — "מלפפון (טרי, לפי ק״ג)" עם המחיר לק״ג בכל הרשתות.
    בלי ברקוד: בהשוואה כל סניף מקבל את הירק הרגיל שלו (fresh_rank), ולא חמוצים או מוצר של רשת אחת.
    None כשאין כזה (מוצר ארוז רגיל, או שביקשו במפורש "מלפפון חמוץ")."""
    codes = fresh_candidates(c, q, k=40)
    if not codes:
        return None
    rows = c.execute(f"""select i.chain, i.name, p.price, i.qty, i.unit, i.weighted from items i join prices p on p.item = i.id
                         where i.code in ({','.join('?' * len(codes))})""", codes).fetchall()
    pks, chains, n = [], set(), 0
    for r in rows:
        if r["chain"] in skip or not r["weighted"] or fresh_rank(q, r["name"]) != 2:  # רק במשקל: לא "חזה עוף 500 גרם" ארוז
            continue
        v = per_kg(r["price"], r["qty"], r["unit"], r["weighted"])
        if v and 0.5 <= v <= 400:
            pks.append(v)
            chains.add(r["chain"])
            n += 1
    if n < 3:
        return None
    pks.sort()
    lo, hi = pks[len(pks) // 20], pks[-1 - len(pks) // 20]  # בלי 5% הקיצוניים (טעויות בקבצים)
    name = norm(FRESH_ALIAS.get(norm(q), q))
    return {"code": "", "fresh": True, "name": name, "manufacturer": "", "stores": n, "chains": len(chains),
            "min": round(lo, 2), "median": round(pks[len(pks) // 2], 2), "max": round(hi, 2),
            "per_kg": round(pks[len(pks) // 2], 2), "weighted": True}


HISTORY_SHOW_DAYS = int(os.environ.get("HISTORY_DAYS", "60"))  # כמו HISTORY_DAYS באוסף (נובמבר 2026: 60 במקום 14): היסטוריה ישנה יותר כבר נמחקה


# ---------- 🔗 קבלה דיגיטלית מקישור (receipts.py) ----------
RECEIPT_RATE = int(os.environ.get("RECEIPT_PER_MIN", "6"))     # לכל משתמש: מספיק לכמה קבלות ברצף, לא לשימוש כמעבר לאתרים אחרים
RECEIPT_DAY = int(os.environ.get("RECEIPT_PER_DAY", "60"))
_rc_daily = {}


def _rc_allow(req: Request):
    """רק דרך האתר, ובמכסה של קבלות לכל משתמש (בדקה וביום)"""
    ip, peer, via = who(req)
    if not via and not is_own(ip):
        raise HTTPException(403, "רק דרך האתר")
    t, day = time.monotonic(), watch.today()
    with _lock:
        if day not in _rc_daily:
            _rc_daily.clear()
            _rc_daily[day] = {}
        used = _rc_daily[day].get(ip, 0)
        if used >= RECEIPT_DAY or not _take("rc:" + ip, RECEIPT_RATE, t):
            raise HTTPException(429, "יותר מדי קבלות מקישור — נסו שוב מאוחר יותר")
        _rc_daily[day][ip] = used + 1


@app.get("/receipt")
def receipt(req: Request, u: str = Query(..., min_length=10, max_length=2000)):
    """הקישור של קבלה דיגיטלית ← הקבלה (אושר עד / Pairzon, Weezmo) או התוכן של הדף לקריאה. לא נשמר כלום"""
    _rc_allow(req)
    out, err = receipts.fetch(u)
    if err:
        return JSONResponse({"error": err[1], **(err[2] if len(err) > 2 else {})}, status_code=err[0])
    return out


@app.post("/receipt/parse")
async def receipt_parse(req: Request):
    """האפליקציה הביאה מהטלפון את הנתונים של אתר קבלות מוכר (אושר עד חוסם את השרת) ← הקבלה המסודרת. לא נשמר כלום"""
    _rc_allow(req)
    raw = await req.body()
    if len(raw) > 3_000_000:
        raise HTTPException(413, "הקבלה גדולה מדי")
    try:
        body = __import__("json").loads(raw)
    except ValueError:
        raise HTTPException(400, "נתונים לא תקינים")
    kind = body.get("kind") if isinstance(body, dict) else None
    if kind not in ("pairzon", "weezmo"):
        raise HTTPException(400, "אתר קבלות לא מוכר")
    rc = receipts.to_receipt(kind, body.get("data"))
    if not rc or not rc["items"]:
        return JSONResponse({"error": "לא מצאתי מוצרים בקבלה"}, status_code=422)
    return {"kind": "receipt", "receipt": rc, "host": "pairzon.com" if kind == "pairzon" else "receipts.weezmo.com"}


@app.get("/history")
def history(code: str = Query(..., pattern=r"^\d{5,14}$"), days: int = Query(HISTORY_SHOW_DAYS, ge=2, le=HISTORY_SHOW_DAYS),
            exclude: str = Query("", max_length=1000)):
    """גרף מחיר למוצר אחד ("האם היה זול יותר בשבוע שעבר?"): לכל יום — המחיר הכי זול, החציון והיקר בכל הסניפים, בסוף היום.
    המחיר של סניף ביום מסוים משוחזר מ-price_history (שבה נשמר המחיר הקודם ברגע שהשתנה): השינוי הראשון אחרי סוף היום
    אומר מה היה המחיר אז; אם אין שינוי כזה — המחיר הנוכחי, אבל רק אם הוא כבר היה בתוקף (מוצר שנוסף לסניף אחר כך לא נספר)."""
    c = con()
    skip = excluded(exclude, c)
    items = [r for r in c.execute("select id, chain, name from items where code = ?", (code,)).fetchall() if r["chain"] not in skip]
    if not items:
        raise HTTPException(404, "המוצר לא נמצא")
    chain_of = {r["id"]: r["chain"] for r in items}
    ids = list(chain_of)
    qi = ",".join("?" * len(ids))
    cur = c.execute(f"select store, item, price, updated_at from prices where item in ({qi})", ids).fetchall()
    tz = ZoneInfo("Asia/Jerusalem")
    today = dt.datetime.now(tz).date()
    ends = []  # סוף כל יום (חצות), והיום — עכשיו
    for n in range(days - 1, -1, -1):
        d = today - dt.timedelta(days=n)
        end = dt.datetime.combine(d + dt.timedelta(days=1), dt.time(), tz).timestamp()
        ends.append((d, min(end, time.time())))
    since = ends[0][1] - 86400
    hist = {}
    for r in c.execute(f"select store, item, price, at from price_history where item in ({qi}) and at > ? order by at", (*ids, since)):
        hist.setdefault((r["store"], r["item"]), []).append((r["at"], r["price"]))
    names = {}
    for r in items:
        names[r["name"]] = names.get(r["name"], 0) + 1
    out = []
    for d, t in ends:
        vals = []
        for r in cur:
            later = next((p for at, p in hist.get((r["store"], r["item"]), ()) if at > t), None)
            if later is not None:
                vals.append((later, chain_of[r["item"]]))
            elif r["updated_at"] <= t:
                vals.append((r["price"], chain_of[r["item"]]))
        if not vals:
            out.append({"day": d.isoformat(), "n": 0})
            continue
        vals.sort()
        ps = [v for v, _ in vals]
        out.append({"day": d.isoformat(), "n": len(ps), "min": ps[0], "median": ps[len(ps) // 2], "max": ps[-1],
                    "min_chain": C.hebrew(vals[0][1])})
    return {"code": code, "name": max(names, key=names.get), "days": out}


# ---------- 🕘 עדכוני מחירים: מה כל רשת העלתה לאחרונה ----------
UPD_SCAN = int(os.environ.get("UPDATES_SCAN", "60000"))  # כמה שינויים לכל היותר נקראים לבקשה אחת (כל הארץ = הרבה מאוד)
UPD_JUMP = 3  # שינוי של פי 3 ויותר למעלה או למטה = כנראה טעות בקובץ, לא מוצג
UPD_FLIP = 6 * 3600  # שינוי שהתבטל (א ← ב ← א) בתוך 6 שעות באותו סניף = רעש מהקבצים, לא שינוי מחיר — לא מוצג
UPD_TTL = 300  # אותה בקשה בדיוק בתוך 5 דקות ← מהזיכרון (המחירים מתעדכנים פעם בשעה)
_upd_cache, _upd_lock = {}, threading.Lock()


def _csv(raw, n, rx=None):
    out = []
    for x in (raw or "").split(","):
        x = x.strip()
        if x and (not rx or re.fullmatch(rx, x)) and x not in out:
            out.append(x)
    return out[:n]


@app.get("/updates")
def updates(req: Request, store: str = Query("", max_length=1000), city: str = Query("", max_length=40),
            chain: str = Query("", max_length=400), code: str = Query("", max_length=600), q: str = Query("", max_length=60),
            direction: str = Query("all", alias="dir", pattern="^(all|up|down)$"), sort: str = Query("new", pattern="^(new|down|up)$"),
            hours: int = Query(24, ge=1, le=24 * 14), since: int = Query(0, ge=0), limit: int = Query(40, ge=1, le=60),
            offset: int = Query(0, ge=0, le=600), exclude: str = Query("", max_length=1000), cname: str = Query("", max_length=60)):
    """שינויי המחיר האחרונים שהרשתות העלו (מקבצי שקיפות המחירים), החדשים קודם.
    סינון: store=k1,k2 (סניפים) · city= · chain=SHUFERSAL,RAMI_LEVY · cname=השם שמוצג ("שופרסל דיל") · code=ברקודים · q=טקסט חופשי של מוצר.
    dir=up/down: רק התייקרויות / רק הוזלות. sort=new (החדשים) / down (הכי הוזל) / up (הכי התייקר).
    hours: כמה שעות אחורה (עד 14 יום). since=זמן יוניקס: רק מה שהשתנה אחריו (למעקב — "מה חדש מאז שבדקתי").
    שינוי זהה (אותו מוצר, אותו מחיר לפני ואחרי) בכמה סניפים של אותה רשת מוצג פעם אחת, עם מספר הסניפים."""
    key = str(sorted(req.query_params.multi_items()))
    t = time.monotonic()
    with _upd_lock:
        hit = _upd_cache.get(key)
        if hit and t - hit[0] < UPD_TTL:
            return hit[1]
    out = _updates(con(), store, city, chain, code, q, direction, sort, hours, since, limit, offset, exclude, cname.strip())
    with _upd_lock:
        if len(_upd_cache) > 400:
            for k in [k for k, v in _upd_cache.items() if t - v[0] >= UPD_TTL] or list(_upd_cache)[:200]:
                _upd_cache.pop(k, None)
        _upd_cache[key] = (t, out)
    return out


def _updates(c, store, city, chain, code, q, direction, sort, hours, since, limit, offset, exclude, cname=""):
    skip = excluded(exclude, c)
    keys = _csv(store, 20, r"[\w.-]{1,20}:[\w.-]{1,20}")
    chains = [x for x in _csv(chain, 10, r"[A-Z0-9_]{2,40}") if x not in skip]
    where, args = ["h.at > ?"], []
    t0 = max(since, db.now() - hours * 3600)
    args.append(t0)
    if keys or city:
        sq, sa = "select id from stores where ", []
        if keys:
            sq += f"key in ({','.join('?' * len(keys))})"
            sa += keys
        else:
            sq += "ncity(city) = ?"
            sa.append(norm_city(city))
        if chains:
            sq += f" and chain in ({','.join('?' * len(chains))})"
            sa += chains
        ids = [r[0] for r in c.execute(sq, sa)]
        if not ids:
            return {"since": t0, "total": 0, "items": [], "chains": [], "capped": False}
        where.append(f"h.store in ({','.join('?' * len(ids))})")
        args += ids
    elif chains:
        where.append(f"h.store in (select id from stores where chain in ({','.join('?' * len(chains))}))")
        args += chains
    codes = _csv(code, 30, r"\d{5,14}")
    if q.strip():
        codes += [x for x in candidates(c, q, k=12) if x not in codes]
    if codes or q.strip():
        iids = [r[0] for r in c.execute(f"select id from items where code in ({','.join('?' * len(codes))})", codes)] if codes else []
        if not iids:
            return {"since": t0, "total": 0, "items": [], "chains": [], "capped": False}
        where.append(f"h.item in ({','.join('?' * len(iids))})")
        args += iids
    rows = c.execute(f"select h.store, h.item, h.price, h.at from price_history h where {' and '.join(where)} order by h.at desc limit ?",
                     (*args, UPD_SCAN + 1)).fetchall()
    capped = len(rows) > UPD_SCAN
    rows = rows[:UPD_SCAN]
    # המחיר החדש של כל שינוי: המחיר "הקודם" של השינוי הבא באותו מוצר ובאותו סניף, ובשינוי האחרון — המחיר של עכשיו
    later, changes, need = {}, [], {}
    for s, i, prev, at in rows:
        k = (s, i)
        changes.append([s, i, prev, later.get(k), at])
        if k not in later:
            need.setdefault(s, []).append(i)
        later[k] = prev
    cur = {}
    for s, items in need.items():
        for n in range(0, len(items), 500):
            part = items[n:n + 500]
            for r in c.execute(f"select item, price from prices where store = ? and item in ({','.join('?' * len(part))})", (s, *part)):
                cur[(s, r[0])] = r[1]
    for ch in changes:
        if ch[3] is None:
            ch[3] = cur.get((ch[0], ch[1]))
    # שינוי שחזר למחיר הקודם תוך זמן קצר (16.90 ← 14.30 ← 16.90) — לא השתנה כלום בפועל, לא מציגים את שניהם
    seq, drop = {}, set()
    for n in range(len(changes) - 1, -1, -1):  # מהישן לחדש
        ch = changes[n]
        k = (ch[0], ch[1])
        b = seq.get(k)
        if b is not None and b not in drop and ch[3] is not None and abs(ch[3] - changes[b][2]) < 0.005 \
                and ch[4] - changes[b][4] <= UPD_FLIP:
            drop.update((b, n))
            seq.pop(k)
            continue
        seq[k] = n
    if drop:
        changes = [ch for n, ch in enumerate(changes) if n not in drop]
    # קפיצה של פי 3 ויותר (4 ← 34.90) היא כמעט תמיד טעות בקובץ של הרשת (מחיר ליחידה מול מארז, ספרה שנשמטה) ולא שינוי מחיר — לא מציגים
    changes = [ch for ch in changes if ch[3] is not None and ch[2] > 0 and ch[3] > 0 and abs(ch[3] - ch[2]) >= 0.005
               and 1 / UPD_JUMP < ch[3] / ch[2] < UPD_JUMP]
    st = _rows_by_id(c, "stores", {ch[0] for ch in changes})
    it = _rows_by_id(c, "items", {ch[1] for ch in changes})
    one_store = len(keys) == 1
    groups, summary = {}, {}
    for s, i, prev, new, at in changes:
        sr, ir = st.get(s), it.get(i)
        if not sr or not ir or sr["chain"] in skip:
            continue
        cn = shown_chain(sr["chain"], sr["sub_chain"], sr["name"])
        sm = summary.setdefault(cn, {"chain": sr["chain"], "name": cn, "changes": 0, "up": 0, "down": 0, "last": at})
        sm["changes"] += 1
        sm["up" if new > prev else "down"] += 1
        if (direction == "up" and new < prev) or (direction == "down" and new > prev) or (cname and cn != cname):
            continue
        # אותו שם, אותו שינוי — כמה ברקודים (ריחות / טעמים של אותו מוצר) מוצגים כשורה אחת, עם מספר הסוגים
        gk = (cn, ir["name"] or ir["code"], prev, new, s if one_store else 0)
        g = groups.get(gk)
        if not g:
            g = groups[gk] = {
                "chain": sr["chain"], "chain_name": cn, "code": ir["code"], "name": ir["name"], "old": prev, "new": new,
                "pct": round((new - prev) / prev * 100, 1), "at": at, "stores": 0, "kinds": 1, "_st": [], "_s": set(), "_c": {ir["code"]}}
        elif ir["code"] not in g["_c"]:
            g["_c"].add(ir["code"])
            g["kinds"] += 1
        if s not in g["_s"]:
            g["_s"].add(s)
            g["stores"] += 1
            if len(g["_st"]) < 3:
                g["_st"].append(sr)
    items = list(groups.values())
    if sort == "down":
        items.sort(key=lambda g: (g["pct"], -g["at"]))
    elif sort == "up":
        items.sort(key=lambda g: (-g["pct"], -g["at"]))
    else:
        items.sort(key=lambda g: (-g["at"], -g["stores"]))
    page = items[offset:offset + limit]
    for g in items:
        g.pop("_s", None)
        g.pop("_c", None)
    for g in page:
        ss = g.pop("_st")
        if g["stores"] == 1:
            g["store"] = store_json(ss[0])
        else:
            g["cities"] = list(dict.fromkeys(r["city"] for r in ss if r["city"]))
    for g in items[offset + limit:]:
        g.pop("_st", None)
    last = {r["chain"]: r["last_ok"] for r in c.execute("select chain, last_ok from chain_status")}
    chs = sorted(summary.values(), key=lambda x: -x["last"])
    for x in chs:
        x["updated"] = last.get(x["chain"])
    return {"since": t0, "total": len(items), "items": page, "chains": chs[:40], "capped": capped}


def _rows_by_id(c, table, ids):
    ids, out = list(ids), {}
    for n in range(0, len(ids), 500):
        part = ids[n:n + 500]
        for r in c.execute(f"select * from {table} where id in ({','.join('?' * len(part))})", part):
            out[r["id"]] = r
    return out
