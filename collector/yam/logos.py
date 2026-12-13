"""🏷️ הסמל הרשמי של כל רשת — מהאתר של הרשת עצמה (האייקון שהיא מפרסמת: apple-touch-icon / icon / favicon.ico).

משמש רק כדי לזהות את הרשת ליד השם שלה בהשוואת המחירים. לוגו שמנהל העלה באתר (chain_logos ב-Supabase) תמיד גובר.
פעם בשבוע (בריצה המלאה) — רשת שהסמל שלה כבר נשמר ב-7 הימים האחרונים לא נבדקת שוב.
בטיחות:
  • רק מהדומיין הרשמי שכתוב כאן, ורק אם בכותרת של דף הבית מופיע שם הרשת (כך כתובת שגויה לא מביאה סמל של מישהו אחר)
  • רק PNG / JPEG / GIF / WEBP / ICO, לפי הבייטים עצמם — לא SVG (קוד), עד 200KB
  • נשמר בתיקייה logos/ של השרת ומוגש מ-/logo/<CODE> עם סוג קובץ קבוע
"""
import html
import json
import logging
import os
import re
import time
from urllib.parse import urljoin, urlparse

import requests

from . import chains as C

log = logging.getLogger("yam.logos")

# הדומיין הרשמי של כל רשת + מילים שחייבת להופיע אחת מהן בכותרת דף הבית
SITES = {
    "SHUFERSAL": ("www.shufersal.co.il", ["שופרסל", "shufersal"]),
    "RAMI_LEVY": ("www.rami-levy.co.il", ["רמי לוי", "rami levy", "rami-levy"]),
    "YAYNO_BITAN_AND_CARREFOUR": ("www.carrefour.co.il", ["קרפור", "carrefour"]),
    "VICTORY_NEW_SOURCE": ("www.victoryonline.co.il", ["ויקטורי", "victory"]),
    "YOHANANOF": ("www.yochananof.co.il", ["יוחננוף", "yochananof"]),
    "OSHER_AD": ("www.osherad.co.il", ["אושר עד", "osher"]),
    "TIV_TAAM": ("www.tivtaam.co.il", ["טיב טעם", "tiv taam"]),
    "HAZI_HINAM": ("shop.hazi-hinam.co.il", ["חצי חינם", "hazi"]),
    "SUPER_PHARM": ("shop.super-pharm.co.il", ["סופר-פארם", "סופר פארם", "super-pharm", "super pharm"]),
    "GOOD_PHARM": ("www.good-pharm.co.il", ["גוד פארם", "good pharm"]),
    "KESHET": ("www.keshet-teamim.co.il", ["קשת טעמים", "keshet"]),
    "KING_STORE": ("www.kingstore.co.il", ["קינג סטור", "king store", "kingstore"]),
    "CITY_MARKET_SHOPS": ("www.citymarket-shops.co.il", ["סיטי מרקט", "city market"]),
    "YELLOW": ("www.yellow.co.il", ["יילו", "yellow"]),
    "STOP_MARKET": ("www.stopmarket.co.il", ["סטופ מרקט", "stop market"]),
    "FRESH_MARKET_AND_SUPER_DOSH": ("www.freshmarket.co.il", ["פרש מרקט", "fresh market"]),
    "ZOL_VEBEGADOL": ("www.zolvebegadol.co.il", ["זול ובגדול", "zol"]),
    "NETIV_HASED": ("app.netiv-hesed.com", ["נתיב החסד", "netiv"]),
    "MAHSANI_ASHUK_NEW_SOURCE": ("www.mahsaneyshuk.co.il", ["מחסני השוק", "mahsaney"]),
    "DOR_ALON": ("www.doralon.co.il", ["דור אלון", "dor alon"]),
    "SUPER_YUDA": ("www.superyuda.co.il", ["סופר יודה", "yuda"]),
    "SHUK_AHIR": ("www.shukhair.co.il", ["שוק העיר"]),
    "POLIZER": ("www.polizer.co.il", ["פוליצר", "polizer"]),
    "MAAYAN_2000": ("www.maayan2000.co.il", ["מעיין 2000", "maayan"]),
}
MAX_BYTES = 200_000
FRESH_DAYS = 7
UA = "Mozilla/5.0 (compatible; YamShoppingBot/1.0; +https://www.yamshopping.com)"
TYPES = {"png": "image/png", "jpg": "image/jpeg", "gif": "image/gif", "webp": "image/webp", "ico": "image/x-icon"}


def kind_of(b: bytes) -> str:
    """סוג התמונה לפי הבייטים (לא לפי מה שהשרת אומר). SVG / HTML / כל השאר → ''."""
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if b[:3] == b"\xff\xd8\xff":
        return "jpg"
    if b[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    if b[:4] == b"\x00\x00\x01\x00":
        return "ico"
    return ""


def title_ok(page: str, words) -> bool:
    m = re.search(r"<title[^>]*>(.*?)</title>", page, re.I | re.S)
    t = html.unescape(m.group(1)).lower() if m else ""
    return any(w.lower() in t for w in words)


def icon_links(page: str, base: str):
    """כל האייקונים שדף הבית מצהיר עליהם, הגדול והטוב קודם (apple-touch-icon, ואז icon לפי sizes), ובסוף /favicon.ico."""
    out = []
    for tag in re.findall(r"<link\b[^>]*>", page, re.I):
        rel = (re.search(r"\brel\s*=\s*[\"']([^\"']+)", tag, re.I) or [None, ""])[1].lower()
        href = (re.search(r"\bhref\s*=\s*[\"']([^\"']+)", tag, re.I) or [None, ""])[1].strip()
        if not href or "icon" not in rel or "mask" in rel or href.lower().split("?")[0].endswith(".svg"):
            continue
        size = max([int(x) for x in re.findall(r"(\d+)x\d+", tag)] or [0])
        score = (2 if "apple-touch" in rel else 1, size)
        out.append((score, urljoin(base, html.unescape(href))))
    out.sort(key=lambda x: x[0], reverse=True)
    return [u for _, u in out] + [urljoin(base, "/favicon.ico")]


def same_site(url: str, host: str) -> bool:
    """אייקון רק מאותו אתר (או מתת-דומיין / CDN שלו) — לא מאתר אחר שהדף מפנה אליו"""
    h = (urlparse(url).hostname or "").lower()
    root = ".".join(host.lower().split(".")[-3:]) if host.endswith(".co.il") else ".".join(host.lower().split(".")[-2:])
    return urlparse(url).scheme == "https" and (h == root or h.endswith("." + root))


def get(sess, url):
    r = sess.get(url, timeout=12, stream=True, allow_redirects=True)
    r.raise_for_status()
    b = b""
    for chunk in r.iter_content(16384):
        b += chunk
        if len(b) > max(MAX_BYTES, 600_000):
            break
    return r.url, b


def fetch_one(sess, code):
    host, words = SITES[code]
    final, page = get(sess, "https://" + host + "/")
    text = page[:600_000].decode("utf-8", "replace")
    if not title_ok(text, words):
        raise ValueError("שם הרשת לא בכותרת של " + host)
    for u in icon_links(text, final):
        if not same_site(u, host):
            continue
        try:
            _, b = get(sess, u)
        except Exception:
            continue
        k = kind_of(b)
        if k and 64 < len(b) <= MAX_BYTES:
            return k, b
    raise ValueError("לא נמצא אייקון תקין ב-" + host)


def folder(data_dir):
    d = os.path.join(data_dir, "logos")
    os.makedirs(d, exist_ok=True)
    return d


def index(data_dir):
    try:
        with open(os.path.join(data_dir, "logos", "index.json"), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def refresh(data_dir, force=False, only=None):
    """מוריד סמלים שחסרים או ישנים משבוע. מחזיר כמה נשמרו."""
    d, idx, now, n = folder(data_dir), index(data_dir), time.time(), 0
    sess = requests.Session()
    sess.headers["User-Agent"] = UA
    for code in only or SITES:
        old = idx.get(code) or {}
        if not force and now - old.get("checked", 0) < FRESH_DAYS * 86400:
            continue
        try:
            k, b = fetch_one(sess, code)
            tmp = os.path.join(d, code + ".tmp")
            with open(tmp, "wb") as f:
                f.write(b)
            os.replace(tmp, os.path.join(d, code))
            idx[code] = {"type": k, "name": C.hebrew(code), "checked": now, "ok": True}
            n += 1
        except Exception as e:  # אתר לא זמין / שינה מבנה — נשאר הסמל הקודם אם היה
            log.info("סמל %s: %s", code, e)
            idx[code] = dict(old, checked=now, err=str(e)[:200])
    with open(os.path.join(d, "index.json"), "w", encoding="utf-8") as f:
        json.dump(idx, f, ensure_ascii=False)
    return n
