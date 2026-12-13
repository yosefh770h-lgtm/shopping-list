"""מיקום משוער לכל סניף (לחיפוש "קרוב אליי"): לפי העיר, מ-OpenStreetMap (Nominatim).

כל עיר נבדקת פעם אחת ונשמרת במאגר. לפי כללי השימוש של Nominatim — בקשה אחת בשנייה, עם שם האתר.
"""
import re
import time

import requests

UA = "YamShoppingCollector/1.0 (+https://www.yamshopping.com)"


# רשימת היישובים של הלמ"ס ב-data.gov.il (סמל יישוב ← שם)
CITY_CODES_URL = "https://data.gov.il/api/3/action/datastore_search"
CITY_CODES_RESOURCE = "5c78e9fa-c2e2-4771-93ff-7f400a12f7ba"


def load_city_codes(con):
    """טוען את כל קודי היישובים לטבלה city_codes. מחזיר כמה נטענו (0 אם האתר לא ענה — נשארים עם מה שיש)."""
    r = requests.get(CITY_CODES_URL, params={"resource_id": CITY_CODES_RESOURCE, "limit": 5000},
                     headers={"User-Agent": "Mozilla/5.0 " + UA}, timeout=60)
    r.raise_for_status()
    out = {}
    for rec in r.json()["result"]["records"]:
        code = name = None
        for k, v in rec.items():
            k = k.strip()
            if "סמל" in k and "ישוב" in k:
                code = str(v).strip()
            elif k.startswith("שם") and "ישוב" in k and "לועזי" not in k:
                name = re.sub(r"\s+", " ", str(v)).strip()
        if code and code.isdigit() and name:
            out[str(int(code))] = name
    if out:
        con.executemany("insert or replace into city_codes(code, name) values (?, ?)", out.items())
        con.commit()
    return len(out)


# גרסת החיפוש. 2 (דצמבר 2026): חיפוש לפי "יישוב" בלבד. קודם חיפשו את שם העיר כטקסט חופשי, ו-Nominatim החזיר לפעמים
# רחוב בשם הזה בעיר אחרת — "אריאל", "אבן יהודה", "מתן" קיבלו מיקום של רחובות בירושלים.
# 3: גם שכונה לא נחשבת — "אריאל" יצא שכונה ליד רמת גן ו"אורנים" שכונה בירושלים. רק עיר, מועצה, כפר או יישוב קטן.
# 4: גם יישובים ביהודה ושומרון (ביתר עילית, מודיעין עילית, אריאל). ב-OpenStreetMap הם לא תחת il, אז חיפוש רק ב-il
#    השאיר אותם בלי מיקום — מחפשים ב-il וב-ps, ותיבת הגבולות שלמטה עדיין מגבילה לאזור.
# שורות בגרסה ישנה נבדקות שוב, ומיקום הסניפים מתעדכן לפיהן (גם אם כבר היה).
GEO_V = 4
SETTLEMENT = {"city", "town", "village", "hamlet", "municipality", "isolated_dwelling"}
IL_BOX = (29.3, 33.5, 34.2, 35.95)  # lat מינ׳/מקס׳, lng מינ׳/מקס׳


def _pick(results):
    """התוצאה הראשונה שהיא יישוב (לא רחוב, לא בניין) ובתוך גבולות הארץ."""
    for j in results or []:
        kind = j.get("addresstype") or j.get("type") or ""
        if kind not in SETTLEMENT:
            continue
        try:
            lat, lng = float(j["lat"]), float(j["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if IL_BOX[0] <= lat <= IL_BOX[1] and IL_BOX[2] <= lng <= IL_BOX[3]:
            return lat, lng
    return None


def _lookup(s, city):
    base = {"format": "json", "limit": 5, "countrycodes": "il,ps", "accept-language": "he"}
    for extra in ({"city": city}, {"q": city, "featureType": "settlement"}):
        try:
            r = s.get("https://nominatim.openstreetmap.org/search", params={**base, **extra}, timeout=20)
            hit = _pick(r.json() if r.ok else [])
        except Exception:
            hit = None
        time.sleep(1.1)  # כללי השימוש: בקשה אחת בשנייה
        if hit:
            return hit
    return None


def geocode_cities(con, max_new=150):
    try:  # מסדי נתונים ישנים
        con.execute("alter table geo_cache add column v integer not null default 0")
    except Exception:
        pass
    # קודם הערים עם הכי הרבה סניפים
    cities = [r[0] for r in con.execute(
        """select city from stores where city <> '' and city not in (select city from geo_cache where v >= ?)
           group by city order by count(*) desc""", (GEO_V,))][:max_new]
    s = requests.Session()
    s.headers["User-Agent"] = UA
    found = 0
    for city in cities:
        hit = None if city.isdigit() else _lookup(s, city)  # חלק מהרשתות כותבות קוד יישוב במקום שם
        found += bool(hit)
        lat, lng = hit or (None, None)
        con.execute("insert or replace into geo_cache(city, lat, lng, at, v) values (?,?,?,?,?)",
                    (city, lat, lng, int(time.time()), GEO_V))
        con.commit()
    # המיקום של הסניף בא רק מכאן, אז מותר לדרוס — כך גם מיקום שגוי ישן מתוקן (ואם העיר לא נמצאה — אין מיקום, לא מיקום שגוי)
    con.execute("""update stores set lat = (select g.lat from geo_cache g where g.city = stores.city),
                                     lng = (select g.lng from geo_cache g where g.city = stores.city)
                   where city in (select city from geo_cache where v >= ?)
                     and (lat is null or lng is null
                          or lat is not (select g.lat from geo_cache g where g.city = stores.city)
                          or lng is not (select g.lng from geo_cache g where g.city = stores.city))""", (GEO_V,))
    con.commit()
    return found
