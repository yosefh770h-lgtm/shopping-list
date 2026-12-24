"""בדיקות לאוסף המחירים בלי אינטרנט: קבצים לדוגמה בכל הפורמטים, המאגר המקומי, ה-API והשהיית השבת.
    cd collector && python -m pytest -q tests
"""
import datetime as dt
import gzip
import io
import os
import sys
import zipfile
from zoneinfo import ZoneInfo

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from yam import chains, db, shabbat, watch, xmlparse  # noqa: E402


@pytest.fixture(autouse=True)
def no_network_city_codes(monkeypatch):
    """ריצות האוסף בבדיקות לא פונות ל-data.gov.il."""
    from yam import geo
    monkeypatch.setattr(geo, "load_city_codes", lambda con: 0)

STORES_UPPER = """<?xml version="1.0" encoding="utf-8"?>
<asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values>
<CHAINID>7290027600007</CHAINID><STORES>
<STORE><CHAINID>7290027600007</CHAINID><SUBCHAINID>1</SUBCHAINID><STOREID>1</STOREID><STORENAME>שלי ת"א- בן יהודה</STORENAME>
<ADDRESS>בן יהודה 79</ADDRESS><CITY>תל אביב</CITY><ZIPCODE>6343504</ZIPCODE></STORE>
<STORE><CHAINID>7290027600007</CHAINID><SUBCHAINID>2</SUBCHAINID><STOREID>202</STOREID><STORENAME>דיל בני ברק</STORENAME>
<ADDRESS>ז'בוטינסקי 80</ADDRESS><CITY>בני ברק</CITY></STORE>
</STORES></asx:values></asx:abap>"""

STORES_NESTED = """<?xml version="1.0" encoding="UTF-16"?>
<Root><ChainId>7290058140886</ChainId><SubChains><SubChain><SubChainId>001</SubChainId><SubChainName>רמי לוי</SubChainName>
<Stores><Store><StoreId>39</StoreId><StoreName>בני ברק</StoreName><Address>רח' השומר 4 &amp; 6</Address><City>בני ברק</City></Store></Stores>
</SubChain></SubChains></Root>"""

PRICE_ITEMS = """<?xml version="1.0" encoding="utf-8"?>
<root><ChainId>7290027600007</ChainId><SubChainId>001</SubChainId><StoreId>202</StoreId>
<Items Count="3">
<Item><PriceUpdateDate>2026-10-20 08:00</PriceUpdateDate><ItemCode>7290004131074</ItemCode><ItemType>1</ItemType>
<ItemName>חלב טרי 3% בקרטון תנובה 1 ליטר</ItemName><ManufacturerName>תנובה</ManufacturerName><Quantity>1</Quantity>
<UnitQty>ליטר</UnitQty><bIsWeighted>0</bIsWeighted><ItemPrice>7.10</ItemPrice><UnitOfMeasurePrice>7.10</UnitOfMeasurePrice></Item>
<Item><ItemCode>7290000066318</ItemCode><ItemName>במבה אסם 80 גרם</ItemName><ItemPrice>5,90</ItemPrice></Item>
<Item><ItemCode>0000000123</ItemCode><ItemName>עגבניות</ItemName><ItemPrice>6.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>111</ItemCode><ItemName>מוצר בלי מחיר</ItemName><ItemPrice>0</ItemPrice></Item>
</Items></root>"""

PRICE_PRODUCTS_LOWER = """<?xml version="1.0" encoding="utf-16"?>
<prices><chainid>7290058140886</chainid><storeid>039</storeid><products>
<product><itemcode>7290004131074</itemcode><itemname>חלב 3% תנובה קרטון</itemname><itemprice>6.50</itemprice></product>
<product><itemcode>7290000066318</itemcode><itemname>במבה 80 גר'</itemname><itemprice>4.90</itemprice></product>
</products></prices>"""

PROMOS = """<?xml version="1.0" encoding="utf-8"?>
<Root><ChainId>7290027600007</ChainId><StoreId>202</StoreId><Promotions>
<Promotion><PromotionId>9001</PromotionId><PromotionDescription>במבה 3 ב-12</PromotionDescription>
<PromotionStartDate>2026-01-01</PromotionStartDate><PromotionStartHour>00:00:00</PromotionStartHour>
<PromotionEndDate>2099-12-31</PromotionEndDate><PromotionEndHour>23:59:00</PromotionEndHour>
<MinQty>3</MinQty><DiscountedPrice>12</DiscountedPrice><Clubs><ClubId>0</ClubId></Clubs>
<PromotionItems><Item><ItemCode>7290000066318</ItemCode><ItemType>1</ItemType></Item></PromotionItems></Promotion>
<Promotion><PromotionId>9002</PromotionId><PromotionDescription>רק לחברי מועדון</PromotionDescription>
<PromotionEndDate>2099-12-31</PromotionEndDate><MinQty>1</MinQty><DiscountedPrice>1</DiscountedPrice><Clubs><ClubId>3</ClubId></Clubs>
<PromotionItems><Item><ItemCode>7290004131074</ItemCode></Item></PromotionItems></Promotion>
</Promotions></Root>"""

SALES = """<?xml version="1.0" encoding="windows-1255"?>
<Promos><ChainID>7290000000001</ChainID><StoreID>5</StoreID><Sales>
<Sale><PromotionID>77</PromotionID><ItemCode>7290000066318</ItemCode><PromotionDescription>1+1</PromotionDescription><PromotionEndDate>2099-01-01</PromotionEndDate></Sale>
<Sale><PromotionID>77</PromotionID><ItemCode>7290004131074</ItemCode><PromotionDescription>1+1</PromotionDescription></Sale>
</Sales></Promos>"""


def gz(s, enc="utf-8"):
    return gzip.compress(s.encode(enc))


def zipped(s, enc="utf-16"):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("PriceFull7290058140886-001-039-20261020-0300.xml", s.encode(enc))
    return b.getvalue()


# ---------- פענוח ----------

def test_stores_uppercase_namespace():
    st = xmlparse.parse_stores(gz(STORES_UPPER))
    assert [s["store_id"] for s in st] == ["1", "202"]
    assert st[0]["city"] == "תל אביב" and st[1]["address"].startswith("ז'בוטינסקי")
    assert st[0]["chain_id"] == "7290027600007"


def test_stores_nested_utf16():
    st = xmlparse.parse_stores(STORES_NESTED.encode("utf-16"))
    assert st == [dict(st[0])] and st[0]["store_id"] == "39" and st[0]["chain_id"] == "7290058140886"
    assert st[0]["sub_chain_name"] == "רמי לוי" and "&" in st[0]["address"]


def test_prices_items_gz():
    chain_id, store_id, items = xmlparse.parse_prices(gz(PRICE_ITEMS), "PriceFull7290027600007-001-202-20261020-0300.gz")
    assert (chain_id, store_id) == ("7290027600007", "202")
    assert [i["code"] for i in items] == ["7290004131074", "7290000066318", "123"]
    assert items[1]["price"] == 5.9 and items[2]["weighted"] == 1 and items[0]["weighted"] == 0


def test_prices_products_lowercase_utf16_zip():
    chain_id, store_id, items = xmlparse.parse_prices(zipped(PRICE_PRODUCTS_LOWER))
    assert (chain_id, store_id) == ("7290058140886", "39")
    assert len(items) == 2 and items[0]["price"] == 6.5


def test_utf16_without_bom_and_filename_ids():
    raw = PRICE_PRODUCTS_LOWER.replace("<chainid>7290058140886</chainid><storeid>039</storeid>", "").encode("utf-16-le")
    chain_id, store_id, items = xmlparse.parse_prices(raw, "Price7290058140886-001-039-202610201200.xml")
    assert (chain_id, store_id) == ("7290058140886", "39") and len(items) == 2


def test_promos_and_sales():
    chain_id, store_id, promos = xmlparse.parse_promos(gz(PROMOS))
    by = {p["promo_id"]: p for p in promos}
    assert by["9001"]["codes"] == {"7290000066318"} and by["9001"]["public"] == 1 and by["9001"]["min_qty"] == 3
    assert by["9002"]["public"] == 0
    _, sid, sales = xmlparse.parse_promos(SALES.encode("windows-1255"))
    assert sid == "5" and sales[0]["codes"] == {"7290000066318", "7290004131074"}


def test_payment_only_promos():
    """"הנחת סיבוס 50 ש\"ח" — רק למי שמשלם בסיבוס, אז לא מבצע שמוצג לכולם."""
    for d in ('הנחת סיבוס 50 ש"ח', "10% הנחה בכרטיס ישראכרט", "Cibus 30 off", "הנחה בתשלום בתן ביס"):
        assert xmlparse.payment_only(d), d
    for d in ("במבה 3 ב-12", "1+1", "קפה כאלה ואחרים 2 ב-20", ""):
        assert not xmlparse.payment_only(d), d
    xml = PROMOS.replace("<PromotionDescription>במבה 3 ב-12</PromotionDescription>", '<PromotionDescription>הנחת סיבוס 50 ש"ח</PromotionDescription>')
    by = {p["promo_id"]: p for p in xmlparse.parse_promos(gz(xml))[2]}
    assert by["9001"]["public"] == 0


def test_kind_of():
    assert xmlparse.kind_of("PriceFull7290027600007-001-202") == "pricefull"
    assert xmlparse.kind_of("Price7290027600007-001-202") == "price"
    assert xmlparse.kind_of("PromoFull7290027600007") == "promofull"
    assert xmlparse.kind_of("Stores7290027600007-000") == "stores"


# ---------- מאגר + API ----------

@pytest.fixture()
def built(tmp_path, monkeypatch):
    path = str(tmp_path / "prices.db")
    con = db.connect(path)
    db.upsert_stores(con, "SHUFERSAL", xmlparse.parse_stores(gz(STORES_UPPER)))
    db.upsert_stores(con, "RAMI_LEVY", xmlparse.parse_stores(STORES_NESTED.encode("utf-16")))
    for chain, raw in (("SHUFERSAL", gz(PRICE_ITEMS)), ("RAMI_LEVY", zipped(PRICE_PRODUCTS_LOWER))):
        cid, sid, items = xmlparse.parse_prices(raw)
        store = db.store_id_for(con, chain, cid, sid)
        db.save_prices(con, db.ItemCache(con, chain), store, items, full=True)
    cid, sid, promos = xmlparse.parse_promos(gz(PROMOS))
    db.save_promos(con, db.store_id_for(con, "SHUFERSAL", cid, sid), promos, full=True)
    con.execute("update stores set lat=32.08, lng=34.83 where city='בני ברק'")
    con.commit()
    db.rebuild_popularity(con)
    import yam.api as api
    monkeypatch.setattr(api, "DB_PATH", path)
    api._local.con = None
    api._buckets.clear()
    api._daily.clear()
    monkeypatch.setattr(api, "watcher", watch.Watch(str(tmp_path / "watch.db")))
    monkeypatch.setattr(api, "blocklist", watch.Blocklist(str(tmp_path / "blocked.json")))
    return con, api


def test_full_file_replaces_and_history(built):
    con, _ = built
    store = con.execute("select id from stores where key='7290027600007:202'").fetchone()[0]
    cache = db.ItemCache(con, "SHUFERSAL")
    changed = db.save_prices(con, cache, store, [{"code": "7290004131074", "name": "חלב טרי 3% בקרטון תנובה 1 ליטר", "price": 7.5}], full=True)
    assert changed == 3  # מחיר אחד השתנה ושניים נעלמו
    assert con.execute("select count(*) from prices where store=?", (store,)).fetchone()[0] == 1
    assert con.execute("select price from price_history").fetchone()[0] == 7.1


def test_representative_and_deals(built):
    con, _ = built
    rep = {r["code"]: r for r in db.representative(con, "SHUFERSAL", 100)}
    assert rep["7290000066318"]["price"] == 5.9
    deals = db.chain_deals(con, "SHUFERSAL")
    assert "7290000066318" in deals and "7290004131074" not in deals  # מבצע מועדון לא נכנס


def test_api_compare_and_cors(built):
    _, api = built
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    r = c.get("/compare", params={"items": "חלב|במבה*3", "city": "בני ברק"}, headers={"Origin": "https://www.yamshopping.com"})
    assert r.status_code == 200, r.text
    assert r.headers["access-control-allow-origin"] == "https://www.yamshopping.com"
    body = r.json()
    assert {s["chain"] for s in body["stores"]} == {"SHUFERSAL", "RAMI_LEVY"}
    shu = next(s for s in body["stores"] if s["chain"] == "SHUFERSAL")
    bamba = shu["lines"][1]
    assert bamba["code"] == "7290000066318" and bamba["cost"] == 12 and bamba["regular"] == 17.7
    rami = next(s for s in body["stores"] if s["chain"] == "RAMI_LEVY")
    assert rami["lines"][0]["code"] == "7290004131074"  # אותו מוצר בדיוק בשתי הרשתות
    # רשת שהמנהל הסתיר בבק אופיס לא מופיעה
    hid = c.get("/compare", params={"items": "חלב", "city": "בני ברק", "exclude": "RAMI_LEVY"}).json()
    assert {s["chain"] for s in hid["stores"]} == {"SHUFERSAL"}
    assert all(s["chain"] != "RAMI_LEVY" for s in c.get("/stores", params={"city": "בני ברק", "exclude": "RAMI_LEVY"}).json())
    bad = c.get("/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_inactive_chain_not_shown_as_current(built):
    """רשת כבויה באיסוף או בלי עדכון 4 ימים: לא ב-/chains, לא בהשוואה ולא במחירי סניף. הנתונים נשארים, וכשהיא מתעדכנת שוב היא חוזרת."""
    con, api = built
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    now = db.now()
    db.set_status(con, "SHUFERSAL", last_ok=now - 3600, items=10)
    db.set_status(con, "RAMI_LEVY", last_ok=now - 5 * 86400, items=10)  # לא התעדכנה 5 ימים
    con.commit()
    api._local.con = None
    names = lambda: {x["chain"] for x in c.get("/chains").json()}
    chains_in = lambda: {s["chain"] for s in c.get("/compare", params={"items": "חלב", "city": "בני ברק"}).json()["stores"]}
    rami = con.execute("select key from stores where chain='RAMI_LEVY'").fetchone()[0]
    assert "RAMI_LEVY" not in names() and chains_in() == {"SHUFERSAL"}
    assert all(s["chain"] != "RAMI_LEVY" for s in c.get("/stores", params={"city": "בני ברק"}).json())
    assert c.get("/prices", params={"store": rami, "items": "חלב"}).status_code == 404
    assert con.execute("select count(*) from items where chain='RAMI_LEVY'").fetchone()[0] > 0  # לא נמחק כלום
    db.set_status(con, "RAMI_LEVY", last_ok=now - 600)  # חזרה לפעולה
    con.commit()
    assert "RAMI_LEVY" in names() and chains_in() == {"SHUFERSAL", "RAMI_LEVY"}
    con.execute("insert or replace into meta(k, v) values ('visible', ?)", ('{"public": true, "hidden": [], "off": ["RAMI_LEVY"]}',))
    con.commit()  # כובתה עכשיו בבק אופיס: יוצאת מיד, בלי לחכות 4 ימים
    assert "RAMI_LEVY" not in names() and chains_in() == {"SHUFERSAL"}
    db.set_status(con, "RAMI_LEVY", items=0)
    con.execute("delete from meta where k='visible'")
    con.commit()  # בלי אף מוצר (קופיקס): לא מוצגת
    assert "RAMI_LEVY" not in names()


def test_compare_by_weight(built):
    """מוצר במשקל: "עגבניות*1.5k" = 1.5 ק"ג ← המחיר לק"ג כפול המשקל, לא מחיר של "יחידה"."""
    _, api = built
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    body = c.get("/compare", params={"items": "עגבניות*1.5k|במבה*2", "city": "בני ברק"}).json()
    assert body["items"][0] == {"q": "עגבניות", "qty": 1, "kg": 1.5}
    shu = next(s for s in body["stores"] if s["chain"] == "SHUFERSAL")
    tom = shu["lines"][0]
    assert tom["found"] and tom["weighted"] and tom["per_kg"] == 6.9 and tom["kg"] == 1.5 and tom["cost"] == 10.35
    assert shu["lines"][1]["cost"] == 11.8 and "kg" not in shu["lines"][1]
    one = c.get("/prices", params={"store": "7290027600007:202", "items": "עגבניות*0.5k"}).json()["items"][0]
    assert one["kg"] == 0.5 and one["matches"][0]["cost"] == 3.45
    assert api.per_kg(3.5, 1, "100 גרם", 1) == 35 and api.per_kg(10, 500, "גרם", 0) == 20 and api.per_kg(7.1, 1, "ליטר", 0) is None
    assert api.kg_cost(10, 1.2, 20, 0, None)[3] == 3  # 1.2 ק"ג מאריזות של חצי ק"ג ← 3 אריזות
    # יחיד/רבים: "עגבנייה" מוצא את "עגבניות" הטריות
    sg = c.get("/prices", params={"store": "7290027600007:202", "items": "עגבנייה*1k"}).json()["items"][0]["matches"]
    assert sg and sg[0]["per_kg"] == 6.9 and sg[0]["cost"] == 6.9
    # בלי חמוצים / מרוסק כשמבקשים ירק טרי; פרי/ירק בלי נתון משקל ← המחיר לק"ג (הערכה)
    assert api.PROCESSED.search("מלפפון במלח 13-17 בית השיטה") and api.PROCESSED.search("עגבניות מרוסקות יכין") and not api.PROCESSED.search("מלפפון")
    assert api.assumed_per_kg("מלפפון", 7.9, None, None) == (7.9, True)
    assert api.assumed_per_kg("עגבניות שרי 250 גרם", 6.9, None, None) == (None, False)
    assert api.assumed_per_kg("מלפפון", 7.9, 7.9, 1) == (7.9, False)


FRESH = """<?xml version="1.0" encoding="utf-16"?>
<prices><chainid>7290058140886</chainid><storeid>039</storeid><products>
<product><itemcode>501</itemcode><itemname>עגבניות שרי</itemname><itemprice>20.90</itemprice></product>
<product><itemcode>502</itemcode><itemname>עגבניה</itemname><itemprice>7.90</itemprice></product>
<product><itemcode>503</itemcode><itemname>עגבניות מרוסקות 180 גרם</itemname><itemprice>5.00</itemprice></product>
<product><itemcode>504</itemcode><itemname>מלפפונים קורנישונים 670 גרם</itemname><itemprice>15.90</itemprice></product>
<product><itemcode>505</itemcode><itemname>דאו ספריי דאב מלפפון</itemname><itemprice>41.40</itemprice></product>
<product><itemcode>506</itemcode><itemname>מלפפון</itemname><itemprice>7.90</itemprice></product>
<product><itemcode>507</itemcode><itemname>שוופס תפוח מוגז 1.5 ליטר</itemname><itemprice>7.20</itemprice></product>
<product><itemcode>508</itemcode><itemname>תפוח אדמה לבן</itemname><itemprice>4.90</itemprice></product>
<product><itemcode>509</itemcode><itemname>תפוח עץ גרני סמית</itemname><itemprice>9.90</itemprice></product>
<product><itemcode>510</itemcode><itemname>חזה עוף קפוא פרימה</itemname><itemprice>24.90</itemprice></product>
<product><itemcode>511</itemcode><itemname>חזה עוף טרי עטרה</itemname><itemprice>39.90</itemprice></product>
<product><itemcode>512</itemcode><itemname>אפרסמון</itemname><itemprice>12.90</itemprice></product>
</products></prices>"""


def test_fresh_by_weight_real_names(built):
    """שמות אמיתיים מהרשתות: "עגבניות" ← עגבניה רגילה (לא שרי / מרוסקות), "מלפפונים" ← מלפפון (לא חמוצים / דאודורנט),
    "תפוחים" ← תפוח עץ (לא שוופס / תפוח אדמה), "תפוחי אדמה" ← תפוח אדמה, "חזה עוף" ← טרי (לא קפוא)."""
    con, api = built
    cid, sid, items = xmlparse.parse_prices(zipped(FRESH))
    db.save_prices(con, db.ItemCache(con, "RAMI_LEVY"), db.store_id_for(con, "RAMI_LEVY", cid, sid), items, full=False)
    con.commit()
    db.rebuild_popularity(con)
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    rami = next(s["store"] for s in c.get("/stores", params={"city": "בני ברק"}).json() if s["chain"] == "RAMI_LEVY")
    got = c.get("/prices", params={"store": rami, "items": "עגבניות*1k|מלפפונים*1k|תפוחים*1k|תפוחי אדמה*1k|חזה עוף*1k"}).json()["items"]
    first = [it["matches"][0]["name"] if it["matches"] else "" for it in got]
    assert first == ["עגבניה", "מלפפון", "תפוח עץ גרני סמית", "תפוח אדמה לבן", "חזה עוף טרי עטרה"], first
    names = {m["name"] for it in got for m in it["matches"]}
    assert not names & {"עגבניות מרוסקות 180 גרם", "מלפפונים קורנישונים 670 גרם", "דאו ספריי דאב מלפפון", "שוופס תפוח מוגז 1.5 ליטר", "אפרסמון"}, names
    assert got[0]["matches"][0]["cost"] == 7.9
    # מי שכותב "עגבניות שרי" מקבל שרי
    cherry = c.get("/prices", params={"store": rami, "items": "עגבניות שרי*0.5k"}).json()["items"][0]["matches"]
    assert cherry[0]["name"] == "עגבניות שרי"


def test_api_stores_prices_cities(built):
    _, api = built
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    near = c.get("/stores", params={"lat": 32.09, "lng": 34.84}).json()
    assert near and near[0]["city"] == "בני ברק" and "km" in near[0]
    assert c.get("/cities", params={"q": "בני"}).json()[0]["stores"] == 2
    p = c.get("/prices", params={"store": "7290027600007:202", "items": "7290000066318"}).json()
    assert p["items"][0]["matches"][0]["price"] == 5.9
    # מוצר מדויק שלא נמכר בסניף הזה → ההתאמה הקרובה לפי השם, מסומנת "דומה"
    name = p["items"][0]["matches"][0]["name"]
    sim = c.get("/prices", params={"store": "7290027600007:202", "items": name + "#7290000000999"}).json()["items"][0]["matches"]
    assert sim and sim[0]["similar"] is True
    exact = c.get("/prices", params={"store": "7290027600007:202", "items": name + "#7290000066318"}).json()["items"][0]["matches"]
    assert exact[0]["code"] == "7290000066318" and "similar" not in exact[0]
    assert c.get("/compare", params={"items": "חלב"}).status_code == 400


def test_prices_exact_pick_falls_back_to_same_size(built):
    """נבחרה "תבנית 30 L" (ברקוד של רשת אחת) שלא נמכרת בסניף ← ההצעה היא תבנית 30 "גדול" של הסניף,
    לא "ביצים 18 בינוני" ולא 30 "בינוני" — ומסומנת similar (הלקוח מחליט אם להחליף)."""
    con, api = built
    from fastapi.testclient import TestClient

    def add(chain, xml):
        cid, sid, items = xmlparse.parse_prices(xml.encode())
        db.save_prices(con, db.ItemCache(con, chain), db.store_id_for(con, chain, cid, sid), items, full=False)
    add("RAMI_LEVY", """<?xml version="1.0" encoding="utf-8"?><prices><chainid>7290058140886</chainid><storeid>039</storeid><products>
<product><itemcode>7290006680006</itemcode><itemname>תבנית 30 L ארוז</itemname><itemprice>36.35</itemprice><quantity>30</quantity><unitqty>יחידה</unitqty></product>
</products></prices>""")
    add("SHUFERSAL", """<?xml version="1.0" encoding="utf-8"?><root><ChainId>7290027600007</ChainId><StoreId>202</StoreId><Items>
<Item><ItemCode>7290001201619</ItemCode><ItemName>תבנית ביצים 18 יח בינוני</ItemName><ItemPrice>19.90</ItemPrice><Quantity>18</Quantity><UnitQty>יחידה</UnitQty></Item>
<Item><ItemCode>7290001201510</ItemCode><ItemName>ביצים 30 יח בינוני ל</ItemName><ItemPrice>33.40</ItemPrice><Quantity>30</Quantity><UnitQty>יחידה</UnitQty></Item>
<Item><ItemCode>7290011778323</ItemCode><ItemName>ביצים 30 יח' גדול מן</ItemName><ItemPrice>35.90</ItemPrice><Quantity>30</Quantity><UnitQty>יחידה</UnitQty></Item>
</Items></root>""")
    con.commit()
    c = TestClient(api.app)
    m = c.get("/prices", params={"store": "7290027600007:202", "items": "תבנית ביצים#7290006680006"}).json()["items"][0]["matches"]
    assert m[0]["code"] == "7290011778323" and m[0]["similar"] is True and m[0]["cost"] == 35.9
    assert api._marks("ביצים גדול 18")[1] == {"l", "18"}


def test_absurd_deal_price_uses_description(built):
    """שוק העיר: DiscountedPrice 0.07 ל"פלפל ירוק 6.9 מוגבל 6 ק\"ג" ← 6.90, לא 4 אגורות. בלי מחיר סביר בתיאור — בלי מבצע."""
    _, api = built
    t, reg, deal = api.cost(9.9, 0.6, {"discounted_price": 0.07, "min_qty": 1, "description": 'פלפל ירוק 6.9 מוגבל 6 ק"ג'})
    assert (t, reg, deal["price"]) == (4.14, 5.94, 6.9)
    assert api.cost(9.9, 1, {"discounted_price": 0.07, "min_qty": 1, "description": "מבצע"}) == (9.9, 9.9, None)
    assert xmlparse.unit_deal_price(10, 7.5, "") == 7.5


def test_fresh_tomato_beats_canned_and_short_codes_per_chain(built):
    """אושר עד: "עגבניות" לפי ק"ג החזיר "עגבניות קוביות יכין" (שימורים) ולא "עגבניה" הטרייה.
    וקוד פנימי קצר הוא מוצר אחר בכל רשת — "402" עגבניה בשופרסל אבל לא ברמי לוי."""
    con, api = built
    from fastapi.testclient import TestClient

    def add(chain, xml):
        cid, sid, items = xmlparse.parse_prices(xml.encode())
        db.save_prices(con, db.ItemCache(con, chain), db.store_id_for(con, chain, cid, sid), items, full=False)
    canned = "".join(f"<Item><ItemCode>72900002074{i:02d}</ItemCode><ItemName>עגבניות קוביות יכין {i}</ItemName><ItemPrice>9.9</ItemPrice></Item>" for i in range(14))
    add("SHUFERSAL", """<?xml version="1.0" encoding="utf-8"?><root><ChainId>7290027600007</ChainId><StoreId>202</StoreId><Items>
<Item><ItemCode>7290009000122</ItemCode><ItemName>עגבניה</ItemName><ItemPrice>8.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>8005110170300</ItemCode><ItemName>עגבניות חתוכות דק 3*400</ItemName><ItemPrice>19.9</ItemPrice></Item>
<Item><ItemCode>402</ItemCode><ItemName>עגבניה..</ItemName><ItemPrice>7.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>7290009000115</ItemCode><ItemName>עגבניות שרי</ItemName><ItemPrice>20.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>""" + canned + "</Items></root>")
    add("RAMI_LEVY", """<?xml version="1.0" encoding="utf-8"?><prices><chainid>7290058140886</chainid><storeid>039</storeid><products>
<product><itemcode>402</itemcode><itemname>עמלת החזרת צק</itemname><itemprice>28</itemprice><bisweighted>1</bisweighted></product>
</products></prices>""")
    con.execute("insert or replace into item_pop(code, stores, chains) values ('7290009000115', 900, 12)")  # שרי פופולרית מאוד
    con.commit()
    c = TestClient(api.app)
    m = c.get("/prices", params={"store": "7290027600007:202", "items": "עגבניות*1k"}).json()["items"][0]["matches"]
    assert m[0]["weighted"] and m[0]["name"].startswith("עגבני") and "שרי" not in m[0]["name"] and not any("קוביות" in x["name"] or "חתוכות" in x["name"] for x in m)
    body = c.get("/compare", params={"items": "עגבניות*1k", "city": "בני ברק"}).json()
    rami = next(s for s in body["stores"] if s["chain"] == "RAMI_LEVY")
    assert not rami["lines"][0]["found"]  # לא "עמלת החזרת צ'ק" במקום עגבניות
    assert api.PROCESSED.search("מלפפון מלח 15/20 יבנה") and not api.PROCESSED.search("מלפפון")
    add("SHUFERSAL", """<?xml version="1.0" encoding="utf-8"?><root><ChainId>7290027600007</ChainId><StoreId>202</StoreId><Items>
<Item><ItemCode>667</ItemCode><ItemName>פלפל אדום</ItemName><ItemPrice>9.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>475017</ItemCode><ItemName>תמר מגהול גמבו במשקל</ItemName><ItemPrice>49</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
</Items></root>""")
    con.commit()
    g = c.get("/prices", params={"store": "7290027600007:202", "items": "גמבה*0.6k"}).json()["items"][0]["matches"]
    assert g[0]["name"] == "פלפל אדום"
    # אותו ברקוד, שם אחר בכל רשת: ברמי לוי "עגבניה", בסניף הזה "עגבניות קוביות" — לא נבחר כאן. ו"אשכולות" רק אחרי הרגילה
    add("RAMI_LEVY", """<?xml version="1.0" encoding="utf-8"?><prices><chainid>7290058140886</chainid><storeid>039</storeid><products>
<product><itemcode>7290000207438</itemcode><itemname>עגבניה</itemname><itemprice>6.9</itemprice><bisweighted>1</bisweighted></product>
</products></prices>""")
    add("SHUFERSAL", """<?xml version="1.0" encoding="utf-8"?><root><ChainId>7290027600007</ChainId><StoreId>202</StoreId><Items>
<Item><ItemCode>7290000207438</ItemCode><ItemName>עגבניות קוביות A2.5 יכין</ItemName><ItemPrice>9.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>7290000999901</ItemCode><ItemName>עגבניה אשכולות</ItemName><ItemPrice>15.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
</Items></root>""")
    con.execute("insert or replace into item_pop(code, stores, chains) values ('7290000207438', 950, 14), ('7290000999901', 940, 13)")
    con.commit()
    for n in ("עגבניות לקוביות יכין", "עגבניות איטלקיות קוביות שלישיה", "עגבניות מוחמצות", "עגבניות שרי", "עגבניות תמר", "עגבניה אשכולות",
              "עגבניות מחנה יהודה ווינפוד 400ג", "ברוסקטות עם עגבניות 150ג", "היינץ מתבל עגבניות 7", "עגבניות פסאטה יכין 6",
              "עגבניות חתוכ400*3 מוריני", "עגבניות איטלקיות מרו",
              "עגבניות לחות (תקוע)", "עגבניות קלופות שלמות", "עגבניות שלישייה קובי", "עגבניה לב השור", "עגבניות יבשות שקית"):
        assert api.fresh_rank("עגבניות", n) == 0, n  # מעובד או סוג אחר — לא מחליפים בלי אישור
    assert api.fresh_rank("עגבניות", "עגבניה") == 2 and api.fresh_rank("עגבניות שרי", "עגבניות שרי") == 2
    for q in ("עגבניות*1k", "עגבינה*1k", "עגבניה*2k"):
        m = c.get("/prices", params={"store": "7290027600007:202", "items": q}).json()["items"][0]["matches"]
        assert m[0]["name"].startswith("עגבני") and not any(w in m[0]["name"] for w in ("שרי", "אשכולות")) and not any("קוביות" in x["name"] for x in m), (q, m)
        body = c.get("/compare", params={"items": q, "city": "בני ברק"}).json()
        for st in body["stores"]:
            ln = st["lines"][0]
            assert not ln["found"] or (ln["name"].startswith("עגבני") and "קוביות" not in ln["name"] and "אשכולות" not in ln["name"]), (q, st["chain"], ln)


def test_compare_finds_store_tomato_missing_from_city_list(built, monkeypatch):
    """אושר עד חיפה: העגבניה של הסניף לא נכנסה לרשימת המועמדים של כל העיר — חיפוש בסניף עצמו מוצא אותה."""
    con, api = built
    from fastapi.testclient import TestClient
    cid, sid, items = xmlparse.parse_prices("""<?xml version="1.0" encoding="utf-8"?><root><ChainId>7290103152017</ChainId><StoreId>30</StoreId><Items>
<Item><ItemCode>7290009000122</ItemCode><ItemName>עגבניה</ItemName><ItemPrice>6.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>7290009000115</ItemCode><ItemName>עגבניות שרי</ItemName><ItemPrice>20.9</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>7290000208100</ItemCode><ItemName>עגבניות שלמות מקולפות יכין 800ג</ItemName><ItemPrice>9.9</ItemPrice></Item>
</Items></root>""".encode())
    db.save_prices(con, db.ItemCache(con, "OSHER_AD"), db.store_id_for(con, "OSHER_AD", cid, sid), items, full=False)
    con.commit()
    monkeypatch.setattr(api, "fresh_candidates", lambda c, q, k=16, stores=None: ["7290009000115", "7290000208100"])
    body = TestClient(api.app).get("/compare", params={"items": "עגבניות*1k", "stores": "7290103152017:30"}).json()
    ln = body["stores"][0]["lines"][0]
    assert ln["found"] and ln["name"] == "עגבניה" and ln["price"] == 6.9, ln


def test_products_offers_plain_fresh_cucumber_first(built):
    """"מלפפון" במוצר מדויק: ריבוע ראשון "מלפפון" טרי לפי ק״ג מכל הרשתות, בלי ריבוע לכל רשת — והחמוצים אחריו."""
    con, api = built
    from fastapi.testclient import TestClient
    for chain, cid, sid, code, name, price in [("OSHER_AD", "7290103152017", "31", "7290009000201", "מלפפון", 4.9),
                                               ("OSHER_AD", "7290103152017", "32", "7290009000201", "מלפפון", 5.9),
                                               ("YOHANANOF", "7290803800003", "5", "2000123", "מלפפון.", 6.9)]:
        _, _, items = xmlparse.parse_prices(f"""<?xml version="1.0" encoding="utf-8"?><root><ChainId>{cid}</ChainId><StoreId>{sid}</StoreId><Items>
<Item><ItemCode>{code}</ItemCode><ItemName>{name}</ItemName><ItemPrice>{price}</ItemPrice><bIsWeighted>1</bIsWeighted></Item>
<Item><ItemCode>7290000301122</ItemCode><ItemName>מלפפון במלח 18-25 560 גר</ItemName><ItemPrice>8.9</ItemPrice></Item>
</Items></root>""".encode())
        db.save_prices(con, db.ItemCache(con, chain), db.store_id_for(con, chain, cid, sid), items, full=False)
    con.commit()
    ps = TestClient(api.app).get("/products", params={"q": "מלפפון", "fresh": 1}).json()
    assert ps[0]["fresh"] and ps[0]["code"] == "" and ps[0]["name"] == "מלפפון" and ps[0]["stores"] == 3, ps
    assert ps[0]["min"] == 4.9 and ps[0]["max"] == 6.9
    assert not any(p.get("code") in ("7290009000201", "2000123") for p in ps[1:]), ps
    assert any("במלח" in p["name"] for p in ps[1:]), ps
    assert not any(p.get("fresh") for p in TestClient(api.app).get("/products", params={"q": "מלפפון במלח", "fresh": 1}).json())
    assert not any(p.get("fresh") for p in TestClient(api.app).get("/products", params={"q": "מלפפון"}).json())


def test_rate_limit(built, monkeypatch):
    _, api = built
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api, "RATE", 3)
    monkeypatch.setattr(api, "DIRECT_RATE", 2)
    api._buckets.clear()
    c = TestClient(api.app)
    site = {"Referer": "https://www.yamshopping.com/"}
    codes = [c.get("/health", headers=site).status_code for _ in range(5)]
    assert codes[:3] == [200, 200, 200] and 429 in codes
    # ישירות לשרת (לא דרך האתר) — מוגבל יותר
    api._buckets.clear()
    codes = [c.get("/health").status_code for _ in range(4)]
    assert codes[:2] == [200, 200] and codes[2] == 429


VERCEL = {"x-vercel-id": "fra1::abc", "x-real-ip": "185.220.101.7"}


def test_vercel_users_counted_one_by_one(built, monkeypatch):
    """דרך Vercel כולם מגיעים מאותו חיבור — סופרים לפי הכתובת של המשתמש, ויש תקרה לחיבור."""
    _, api = built
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api, "TRUST_VERCEL", True)
    monkeypatch.setattr(api, "RATE", 3)
    monkeypatch.setattr(api, "PEER_RATE", 8)
    c = TestClient(api.app)
    a = [c.get("/health", headers=VERCEL).status_code for _ in range(4)]
    b = [c.get("/health", headers=dict(VERCEL, **{"x-real-ip": "185.220.101.8"})).status_code for _ in range(3)]
    assert a[:3] == [200] * 3 and a[3] == 429 and b == [200] * 3
    many = [c.get("/health", headers=dict(VERCEL, **{"x-real-ip": f"185.220.101.{20 + i}"})).status_code for i in range(6)]
    assert 429 in many  # מי שמזייף כתובות שונות נעצר בתקרה של החיבור
    # Vercel לא שלח כתובת — לא מגבילים את כל המשתמשים כאילו הם אחד
    api._buckets.clear()
    monkeypatch.setattr(api, "PEER_RATE", 100)
    assert all(c.get("/health", headers={"x-vercel-id": "x"}).status_code == 200 for _ in range(10))


def test_fake_vercel_headers_ignored(built, monkeypatch):
    """האתר כבר לא ב-Vercel: מי שמזייף x-vercel-* לא מקבל "כתובת" חדשה בכל בקשה ולא עוקף את המכסה."""
    _, api = built
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api, "DIRECT_RATE", 3)
    c = TestClient(api.app)
    codes = [c.get("/health", headers=dict(VERCEL, **{"x-real-ip": f"185.220.101.{i}"})).status_code for i in range(5)]
    assert codes[:3] == [200] * 3 and 429 in codes


def test_daily_cap_and_blocklist(built, monkeypatch, tmp_path):
    _, api = built
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api, "TRUST_VERCEL", True)
    monkeypatch.setattr(api, "DIRECT_DAY", 3)
    c = TestClient(api.app)
    codes = [c.get("/health").status_code for _ in range(5)]
    assert codes == [200, 200, 200, 429, 429]
    assert "מכסה" in c.get("/health").json()["error"]
    assert c.get("/health", headers=VERCEL).status_code == 200  # דרך האתר — מכסה אחרת
    (tmp_path / "blocked.json").write_text('{"ips": ["185.220.101.0/24", "bad"]}')
    api.blocklist.checked = float("-inf")  # time.monotonic() במכונה שזה עתה עלתה יכול להיות קטן מ-30
    assert c.get("/health", headers=VERCEL).status_code == 403
    assert c.get("/health", headers=dict(VERCEL, **{"x-real-ip": "45.83.64.5"})).status_code == 200


def test_watch_finds_scrapers(built, monkeypatch, tmp_path):
    _, api = built
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api, "TRUST_VERCEL", True)
    monkeypatch.setattr(api, "DIRECT_RATE", 10000)
    c = TestClient(api.app)
    bot = {"User-Agent": "python-requests/2.32"}
    for i in range(25):  # סקריפט שעובר על כל הסניפים
        c.get("/prices", params={"store": f"7290027600007:{i}", "items": "חלב|במבה*3"}, headers=bot)
    for _ in range(3):  # משתמש רגיל באתר
        c.get("/compare", params={"items": "חלב", "city": "בני ברק"},
              headers=dict(VERCEL, **{"User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130"}))
    api.watcher.flush()
    rows, totals = watch.report(api.watcher.path)
    by = {r["ip"]: r for r in rows}
    s = by["testclient"]
    assert s["n"] == 25 and s["site"] == 0 and s["stores"] == 25 and s["queries"] == 2 and s["eps"] == {"prices": 25}
    assert {"bot", "stores"} <= set(s["reasons"]) and s["score"] >= 3
    u = by["185.220.101.7"]
    assert u["site"] == 3 and u["peer"] == "testclient" and u["reasons"] == [] and u["cities"] == 1
    assert totals[0]["n"] == 28 and totals[0]["site"] == 3 and totals[0]["ips"] == 2
    # שמירה שנייה מצטרפת לראשונה (כמה workers, כמה שמירות ביום)
    c.get("/prices", params={"store": "7290027600007:99", "items": "ביצים"}, headers=bot)
    api.watcher.flush()
    s = {r["ip"]: r for r in watch.report(api.watcher.path)[0]}["testclient"]
    assert s["n"] == 26 and s["stores"] == 26 and s["queries"] == 3


def test_watch_sync_uploads_and_downloads_blocklist(tmp_path, monkeypatch):
    from yam import run
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.delenv("DB_PATH", raising=False)
    w = watch.Watch(str(tmp_path / "watch.db"))
    for _ in range(40):
        w.note("45.83.64.9", "45.83.64.9", False, "curl/8.0", "/compare", 200, items=["חלב"])
    w.flush()

    class FakeSupa:
        def __init__(self):
            self.rows, self.deleted = [], []

        def select(self, table, query):
            if table != "site_config":
                return []
            return [{"value": {"blocked": [{"ip": "45.83.64.9", "note": "סקריפט"}, "10.0.0.0/8", "לא כתובת"]}}]

        def insert(self, table, rows, on_conflict=None, ignore=False):
            assert table == "scrape_watch" and on_conflict == "day,ip"
            assert len({tuple(sorted(r)) for r in rows}) == 1  # לכל השורות אותם שדות (PostgREST)
            self.rows += rows

        def delete(self, table, query):
            self.deleted.append(query)

    from yam import geoip
    monkeypatch.setattr(geoip, "ensure", lambda folder, session=None: None)
    monkeypatch.setattr(run, "own_ips", lambda: {"84.13.86.86"})
    r = run.Runner.__new__(run.Runner)
    r.data, r.mode, r.supa = str(tmp_path), "hourly", FakeSupa()
    r.watch_sync()
    import json as _json
    assert _json.loads((tmp_path / "blocked.json").read_text())["ips"] == ["45.83.64.9"]  # כתובת פנימית לא נחסמת
    sus = next(x for x in r.supa.rows if x["ip"] == "45.83.64.9")
    assert sus["score"] >= 3 and "bot" in sus["reasons"] and "direct" in sus["reasons"]
    assert any(x["ip"] == "*" and x["n"] == 40 for x in r.supa.rows) and r.supa.deleted[0].startswith("day=lt.")


# ---------- הגדרות ושבת ----------

def test_default_chains():
    known = ["SHUFERSAL", "TIV_TAAM", "WOLT", "YAYNO_BITAN_AND_CARREFOUR", "MESHMAT_YOSEF_1", "MESHMAT_YOSEF_2"]
    on = chains.enabled_chains({}, known)
    assert "TIV_TAAM" not in on and "WOLT" not in on
    assert {"SHUFERSAL", "YAYNO_BITAN_AND_CARREFOUR", "MESHMAT_YOSEF_1", "MESHMAT_YOSEF_2"} <= set(on)
    assert "SHUFERSAL" not in chains.enabled_chains({"chains": {"SHUFERSAL": False}}, known)
    assert "TIV_TAAM" in chains.enabled_chains({"chains": {"TIV_TAAM": True}}, known)


def J(*a):
    return dt.datetime(*a, tzinfo=ZoneInfo("Asia/Jerusalem"))


def test_shabbat_pause():
    m = {"shabbat": "margin", "margin_min": 60}
    assert not shabbat.paused(m, J(2026, 10, 23, 12, 0))[0]      # שישי בצהריים
    assert shabbat.paused(m, J(2026, 10, 23, 16, 30))[0]         # שעה לפני הדלקת נרות
    assert not shabbat.paused({"shabbat": "exact"}, J(2026, 10, 23, 16, 30))[0]
    assert shabbat.paused(m, J(2026, 10, 24, 12, 0))[0]          # שבת
    assert shabbat.paused(m, J(2026, 10, 24, 19, 15))[0]         # פחות משעה אחרי הצאת
    assert not shabbat.paused(m, J(2026, 10, 24, 20, 0))[0]      # מוצאי שבת
    assert shabbat.paused(m, J(2026, 9, 21, 12, 0))[0]           # יום כיפור
    assert not shabbat.paused({"shabbat": "off"}, J(2026, 10, 24, 12, 0))[0]


# ---------- ריצה מלאה (בלי אינטרנט): הורדה מדומה + Supabase מדומה ----------

class FakeSupa:
    def __init__(self):
        self.calls, self.rows = [], {}

    def config(self, default):
        return default

    def select(self, table, query):
        return []

    def insert(self, table, rows, on_conflict=None, ignore=False):
        self.calls.append(("insert", table, len(rows)))
        self.rows.setdefault(table, []).extend(rows)

    def update(self, table, query, values):
        self.calls.append(("update", table, query))

    def delete(self, table, query):
        self.calls.append(("delete", table, query))

    def status(self, row):
        self.rows.setdefault("collector_status", []).append(row)

    def error(self, msg, src):
        self.rows.setdefault("client_errors", []).append(msg)


def test_runner_one_chain_fails_others_continue(tmp_path, monkeypatch):
    from yam import run, scrape
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    files = {
        ("SHUFERSAL", "stores"): [("Stores7290027600007-000-202610200300.gz", gz(STORES_UPPER))],
        ("SHUFERSAL", "pricefull"): [("PriceFull7290027600007-001-202-202610200300.gz", gz(PRICE_ITEMS))],
        ("SHUFERSAL", "promofull"): [("PromoFull7290027600007-001-202-202610200300.gz", gz(PROMOS))],
    }

    def fake_download(chain, kind, dump_dir, status_dir, on_file, **kw):
        if chain == "RAMI_LEVY":
            raise TimeoutError("האתר של הרשת לא ענה")
        n = 0
        for name, raw in files.get((chain, kind), []) if kw.get("day") == dt.date.today() else []:
            p = tmp_path / name
            p.write_bytes(raw)
            on_file(kind, name, str(p))
            n += 1
        return n, []

    monkeypatch.setattr(scrape, "download", fake_download)
    monkeypatch.setattr(scrape, "cleanup", lambda *a: None)
    monkeypatch.setattr(run.geo, "geocode_cities", lambda *a, **k: 0)
    monkeypatch.setattr(run.logos, "refresh", lambda *a, **k: 0)
    monkeypatch.setattr(run.C, "TEST_CHAINS", ["RAMI_LEVY", "SHUFERSAL"])
    r = run.Runner("test")
    fake = r.supa = FakeSupa()
    r.cfg["public"] = True
    r.run()
    st = {s["chain"]: s for s in fake.rows["collector_status"]}
    assert "TimeoutError" in st["RAMI_LEVY"]["error"] and not st["SHUFERSAL"]["error"]
    assert st["SHUFERSAL"]["stores"] == 2 and st["SHUFERSAL"]["items"] == 3
    assert any("רמי לוי" in m for m in fake.rows["client_errors"])
    prices = {p["barcode"]: p for p in fake.rows["prices"]}
    assert prices["7290000066318"]["chain"] == "שופרסל" and prices["7290000066318"]["is_deal"]
    assert prices["7290000066318"]["deal_text"].startswith("3 ב-12")
    assert prices["7290000066318"]["origin"] == "collector:SHUFERSAL"
    assert {b["ext_id"] for b in fake.rows["branches"]} == {"7290027600007:1", "7290027600007:202"}
    # ריצה שנייה בלי שינויים — לא מעלים שוב את המחירים
    before = len(fake.rows["prices"])
    r2 = run.Runner("test")
    r2.supa = fake
    r2.cfg["public"] = True
    r2.run()
    assert len(fake.rows["prices"]) == before
    # המנהל הסתיר את שופרסל בבק אופיס — המחירים שלה יורדים מהאתר, ולא עולים שוב
    r3 = run.Runner("test")
    r3.supa = fake
    r3.cfg.update(public=True, hidden=["SHUFERSAL"])
    fake.calls.clear()
    r3.run()
    assert ("delete", "prices", "origin=eq.collector%3ASHUFERSAL") in fake.calls
    assert len(fake.rows["prices"]) == before and not any(c[0] == "insert" and c[1] == "branches" for c in fake.calls)
    # המתג הראשי כבוי (ברירת המחדל) — לא מעלים כלום לאתר, רק סטטוס
    r4 = run.Runner("test")
    r4.supa = fake
    fake.calls.clear()
    r4.run()
    assert not [c for c in fake.calls if c[0] == "insert"]


def test_visible_needs_public_switch():
    from yam import chains as C
    assert not C.visible({}, "SHUFERSAL")
    assert not C.visible(C.default_config(["SHUFERSAL"]), "SHUFERSAL")
    assert C.visible({"public": True}, "SHUFERSAL")
    assert not C.visible({"public": True, "hidden": ["SHUFERSAL"]}, "SHUFERSAL")


def test_download_limit_skip_and_cleanup(tmp_path, monkeypatch):
    """limit נספר אחרי הסינון לפי תאריך, קובץ שכבר נקלט לא מורד שוב, והקובץ נמחק אחרי הפענוח."""
    from yam import scrape, sources

    names = [f"PriceFull7290027600007-001-00{i}-202610250300.gz" for i in range(3)]
    monkeypatch.setattr(sources, "list_files", lambda http, chain, kind, day=None: [(n, "https://x/" + n) for n in names])

    class Resp:
        content = b"\x1f\x8b data"

    monkeypatch.setattr(sources.Http, "get", lambda self, url, **k: Resp())
    got = []
    n, errors = scrape.download("SHUFERSAL", "pricefull", str(tmp_path), str(tmp_path),
                                lambda k, name, p: got.append((name, os.path.exists(p))),
                                limit=1, day=dt.date(2026, 10, 25), skip=lambda name: name == names[0])
    assert n == 1 and got == [(names[1], True)] and not errors
    assert not os.listdir(tmp_path / "SHUFERSAL")


def test_download_rejects_html_and_reports_listing_errors(tmp_path, monkeypatch):
    from yam import scrape, sources

    monkeypatch.setattr(sources, "list_files", lambda *a, **k: [("Price7290027600007-001-001-202610250300.gz", "https://x")])

    class Html:
        content = b"<!DOCTYPE html><html>login</html>"

    monkeypatch.setattr(sources.Http, "get", lambda self, url, **k: Html())
    n, errors = scrape.download("SHUFERSAL", "price", str(tmp_path), str(tmp_path), lambda *a: None)
    assert n == 0 and "דף אינטרנט" in errors[0]

    def boom(*a, **k):
        raise RuntimeError("down")
    monkeypatch.setattr(sources, "list_files", boom)
    n, errors = scrape.download("SHUFERSAL", "price", str(tmp_path), str(tmp_path), lambda *a: None)
    assert n == 0 and "down" in errors[0]


def test_sources_file_names_and_day_filter(monkeypatch):
    from yam import sources
    assert sources.kind_of("PriceFull7290027600007-001-202-20261025-030000.gz") == "pricefull"
    assert sources.kind_of("Price7290027600007-001-202-202610250300.gz") == "price"
    assert sources.kind_of("StoresFull7290058140886-000-202610250500.xml") == "stores"
    assert sources.kind_of("PromoFull7290058140886-001-202610250500.gz") == "promofull"
    assert sources.file_date("PriceFull7290027600007-001-202-20261025-030000.gz") == dt.date(2026, 10, 25)
    assert sources.file_date("Price7290058140886-001-202610240500.gz") == dt.date(2026, 10, 24)
    assert sources.chain_id_of("Price7290058140886-001-202610240500.gz") == "7290058140886"

    files = [("Price7290058140886-001-202610250500.gz", "u1"), ("Price7290058140886-001-202610240500.gz", "u2"),
             ("PriceFull7290058140886-001-202610250500.gz", "u3"), ("NULLPrice.gz", "u4")]
    monkeypatch.setitem(sources.LISTERS, "cerberus", lambda http, spec, kind, day: files)
    got = sources.list_files(None, "RAMI_LEVY", "price", dt.date(2026, 10, 25))
    assert got == [("Price7290058140886-001-202610250500.gz", "u1")]
    with pytest.raises(RuntimeError):
        sources.list_files(None, "NO_SUCH_CHAIN", "price")


def test_every_known_chain_has_a_source_or_is_marked_missing():
    from yam import chains as C, sources
    for chain in C.HEBREW:
        assert chain in sources.SOURCES or chain in sources.MISSING, chain
    for spec in sources.SOURCES.values():
        assert spec["engine"] in sources.LISTERS
    assert set(C.all_chains()) == set(sources.SOURCES)


def test_cerberus_login_and_listing(monkeypatch):
    from yam import sources

    class R:
        def __init__(self, text="", url="https://url.publishedprices.co.il/file", data=None):
            self.text, self.url, self._data = text, url, data

        def json(self):
            return self._data

    calls = []

    class FakeHttp:
        def get(self, url, **k):
            calls.append(("GET", url))
            return R('<meta name="csrftoken" content="T1">', url)

        def post(self, url, data=None, **k):
            calls.append(("POST", url, dict(data)))
            if url.endswith("/login/user"):
                return R('<meta name="csrftoken" content="T2">')
            return R(data={"aaData": [
                {"fname": "Price7290058140886-001-202610250500.gz", "type": "file"},
                {"fname": "Price7290058140886-001-202610250600.gz", "type": "file"},
                {"fname": "NULLPrice7290058140886-001.gz", "type": "file"},
                {"fname": "Price7290000000000-001-202610250500.gz", "type": "file"},
                {"fname": "sub", "type": "folder"}]})

    got = sources.list_cerberus(FakeHttp(), sources.SOURCES["SUPER_YUDA"] | {"chain_id": "7290058140886", "folder": "/Yuda"},
                                "price", dt.date(2026, 10, 25))
    assert [n for n, _ in got] == ["Price7290058140886-001-202610250600.gz", "Price7290058140886-001-202610250500.gz"]
    assert got[0][1] == "https://url.publishedprices.co.il/file/d/Yuda/Price7290058140886-001-202610250600.gz"
    login = calls[1][2]
    assert login["username"] == "yuda_ho" and login["csrftoken"] == "T1"
    assert calls[2][2]["csrftoken"] == "T2" and calls[2][2]["cd"] == "/Yuda" and calls[2][2]["sSearch"] == "Price"
    assert login["password"] == "QBC49ut" and sources.SOURCES["SUPER_YUDA"]["folder"] == "/"
    assert sources.SOURCES["STOP_MARKET"]["password"] == "^KQ7Ir8"
    # סופר קופיקס תחת המשתמש של רמי לוי, רק הקבצים עם מספר הרשת שלה
    assert sources.SOURCES["COFIX"]["user"] == "RamiLevi" and sources.SOURCES["COFIX"]["chain_id"] == "7291056200008"


def test_new_official_sources(monkeypatch):
    """משנת יוסף (המקור השני), סיטי מרקט (חנויות) ונתיב החסד — מהרשימה של משרד הכלכלה."""
    from yam import sources

    class R:
        def __init__(self, text="", data=None):
            self.text, self._data = text, data

        def json(self):
            return self._data

    kt = [{"type": "PriceFull", "name": "PriceFull5144744100002-001-001-20261118-000001.xml.gz",
           "url": "https://kt-prices.s3.eu-central-003.backblazeb2.com/PriceFull5144744100002-001-001-20261118-000001.xml.gz"},
          {"type": "PriceFull", "name": "PriceFull5144744100002-001-001-20261117-000002.xml.gz",
           "url": "https://kt-prices.s3.eu-central-003.backblazeb2.com/PriceFull5144744100002-001-001-20261117-000002.xml.gz"},
          {"type": "Stores", "name": "Stores5144744100002-000-20261118-000000.xml.gz", "url": "https://kt/x"}]
    cm_row = ('<tr><td>18-11-2026 00:59</td><td>סיטי מרקט חנקין</td><td>{n}</td><td>Prices</td><td>מלא</td>'
              '<td>963.4</td><td><a href="/downloadFile/{u}">הורדה</a></td></tr>')
    cm1 = "<table>" + "".join(cm_row.format(n=f"PriceFull7290000000003-{i:03}-202611180059", u=f"id-{i}") for i in range(50)) + "</table>"
    cm2 = "<table>" + cm_row.format(n="Price7290000000003-000-006-20261118-100313.gz", u="id-x") + "</table>"
    netiv = ('<a href="/Prices/Download?fileName=Price7290058160839-006-004-20261118-080856.GZ">הורדה</a>'
             '<a href="/Prices/Download?fileName=PriceFull7290058160839-006-004-20261118-000100.GZ">הורדה</a>')
    seen = []

    class FakeHttp:
        def get(self, url, **k):
            seen.append(url)
            if "workers.dev" in url:
                return R(data=kt)
            if "citymarket" in url:
                return R(cm1 if url.endswith("p=1") else cm2)
            return R(netiv)

    day = dt.date(2026, 11, 18)
    got = sources.list_files(FakeHttp(), "MESHMAT_YOSEF_2", "pricefull", day)
    assert got == [(kt[0]["name"], kt[0]["url"])]
    got = sources.list_files(FakeHttp(), "CITY_MARKET_SHOPS", "pricefull", day)
    assert len(got) == 50 and got[0] == ("PriceFull7290000000003-000-202611180059", "https://www.citymarket-shops.co.il/downloadFile/id-0")
    assert "https://www.citymarket-shops.co.il/?t=1&p=2" in seen
    assert sources.list_files(FakeHttp(), "CITY_MARKET_SHOPS", "price", day) == [
        ("Price7290000000003-000-006-20261118-100313.gz", "https://www.citymarket-shops.co.il/downloadFile/id-x")]
    got = sources.list_files(FakeHttp(), "NETIV_HASED", "price", day)
    assert got == [("Price7290058160839-006-004-20261118-080856.GZ",
                    "https://app.netiv-hesed.com/Prices/Download?fileName=Price7290058160839-006-004-20261118-080856.GZ")]
    assert not sources.MISSING


def test_sub_brands_shown_separately():
    """כל מותג שמשרד הכלכלה מונה בתוך רשת מוצג בשם שלו."""
    from yam import api
    assert api.shown_chain("RAMI_LEVY", "סופר קופיקס", "") == "סופר קופיקס"
    assert api.shown_chain("RAMI_LEVY", "", "Quik רמת גן") == "קוויק"
    assert api.shown_chain("YAYNO_BITAN_AND_CARREFOUR", "קוויק", "") == "קוויק"
    assert api.shown_chain("YAYNO_BITAN_AND_CARREFOUR", "ביתן אונליין", "") == "ביתן אונליין"
    assert api.shown_chain("NETIV_HASED", "שירה מרקט", "") == "שירה מרקט"
    # כל סופר בשם שלו, גם כשהוא יושב בקבצים של רשת אחרת
    assert api.shown_chain("SHUFERSAL", "יש Good", "גוד מרקט בני ברק") == "גוד מרקט"
    assert api.shown_chain("SHUFERSAL", "שערי רווחה", "שערי רווחה ירושלים") == "שערי רווחה"
    assert api.shown_chain("SHUFERSAL", "ישבשכונה", "") == "יש בשכונה"
    assert api.shown_chain("COFIX", "", "ר.ל.בשכונה עפולה") == "רמי לוי בשכונה"
    assert api.shown_chain("FRESH_MARKET_AND_SUPER_DOSH", "", "יודה - אבן יהודה") == "סופר יודה"
    assert api.shown_chain("YAYNO_BITAN_AND_CARREFOUR", "", "קרפור סיטי  בר אילן (3174)") == "קרפור סיטי"
    assert "זכ" not in api.shown_chain("SUPER_SAPIR", "זכין קנין סופר ספיר", "")
    assert api.shown_chain("BAREKET", "עוף והודו ברקת רשת ברקת", "יהוד") == "סופר ברקת"
    assert api.shown_chain("NETIV_HASED", "", "ברכל אלעד") == "ברכל טוב"
    assert api.shown_chain("RAMI_LEVY", "", "רמי לוי תלפיות") == "רמי לוי"
    # בלי מילים פנימיות של הרשת ובלי מילה כפולה: הלקוח לא צריך לדעת שהסניף של זכיין
    assert api.shown_chain("SUPER_SAPIR", "זכיין סופר ספיר", "") == "סופר ספיר"
    assert api.shown_chain("SUPER_SAPIR", "סופר ספיר זכיין", "") == "סופר ספיר"
    assert api.shown_chain("SUPER_SAPIR", "ספיר בשכונה", "") == "סופר ספיר בשכונה"
    assert api.shown_chain("SUPER_SAPIR", "ד.מ.", "") == "סופר ספיר"
    assert api.shown_chain("SUPER_SAPIR", "וולט", "") == "סופר ספיר"
    assert api.shown_chain("NETIV_HASED", "נתיב", "") == "נתיב החסד"
    assert api.shown_chain("SHUFERSAL", "דיל", "") == "שופרסל דיל" and api.shown_chain("SHUFERSAL", "BE", "") == "BE"


def test_every_chain_has_its_own_name():
    """השם בעברית הוא המפתח של הרשת ב-Supabase — שתי רשתות עם אותו שם היו מתערבבות."""
    from yam import chains as C
    names = [C.hebrew(c) for c in C.all_chains()]
    assert len(names) == len(set(names)), [n for n in names if names.count(n) > 1]


def test_paged_listing_stops_at_older_pages(monkeypatch):
    from yam import sources
    pages = {
        1: '<a href="https://blob/PriceFull7290027600007-001-001-20261025-030000.gz?sig=1&amp;x=2">',
        2: '<a href="https://blob/PriceFull7290027600007-001-002-20261024-030000.gz?sig=1">',
        3: '<a href="https://blob/PriceFull7290027600007-001-003-20261023-030000.gz?sig=1">',
    }
    seen = []

    class FakeHttp:
        def get(self, url, **k):
            p = int(url.rsplit("page=", 1)[1])
            seen.append(p)
            return type("R", (), {"text": pages.get(p, "")})()

    got = sources.list_files(FakeHttp(), "SHUFERSAL", "pricefull", dt.date(2026, 10, 25))
    assert got == [("PriceFull7290027600007-001-001-20261025-030000.gz",
                    "https://blob/PriceFull7290027600007-001-001-20261025-030000.gz?sig=1&x=2")]
    assert seen == [1, 2]


def test_api_city_spellings_and_local_products(built):
    """אותה עיר בכתיב אחר, סניף בלי מחירים לא תופס מקום, ומוצרים שנמכרים רק בעיר אחרת לא "מסתירים" את המקומיים."""
    con, api = built
    con.execute("insert into stores(key, chain, store_id, name, city) values ('9:1','YOCHANANOF','1','בני ברק','בני-ברק')")
    con.execute("insert into stores(key, chain, store_id, name, city) values ('9:2','SUPER_PHARM','2','בית מרקחת','בני ברק')")
    con.execute("insert into stores(key, chain, store_id, name, city) values ('9:3','YOCHANANOF','3','ירושלים','ירושלים')")
    bb, jm = (con.execute("select id from stores where key=?", (k,)).fetchone()[0] for k in ("9:1", "9:3"))
    yc = db.ItemCache(con, "YOCHANANOF")
    db.save_prices(con, yc, bb, [{"code": "111", "name": "חלב בקרטון יוחננוף 1 ליטר", "price": 5.5}], full=True)
    db.save_prices(con, yc, jm, [{"code": str(900 + n), "name": "חלב טרי %d%% ירושלים" % n, "price": 6} for n in range(12)], full=True)
    con.commit()
    db.rebuild_popularity(con)
    api._local.con = None
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    body = c.get("/compare", params={"items": "חלב", "city": 'ב"ב'}).json()
    keys = {s["store"] for s in body["stores"]}
    assert "9:1" in keys and "9:2" not in keys, keys
    yoch = next(s for s in body["stores"] if s["store"] == "9:1")
    assert yoch["found"] == 1 and yoch["lines"][0]["code"] == "111"
    assert c.get("/cities", params={"q": "בני"}).json()[0]["stores"] == 4


def test_full_run_one_daily_summary_and_streak_alert(tmp_path, monkeypatch):
    """רשת שלא פרסמה קובץ היום לא מקפיצה התראה משלה — רק סיכום יומי אחד; התראה נפרדת רק אחרי 3 ימים ברצף."""
    from yam import run, scrape
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(scrape, "download", lambda *a, **k: (0, []))
    monkeypatch.setattr(scrape, "cleanup", lambda *a: None)
    monkeypatch.setattr(run.geo, "geocode_cities", lambda *a, **k: 0)
    monkeypatch.setattr(run.logos, "refresh", lambda *a, **k: 0)
    monkeypatch.setattr(run.C, "enabled_chains", lambda cfg, known=None: ["NETIV_HASED", "SUPER_PHARM"])
    fake = FakeSupa()
    for day in range(1, 4):
        r = run.Runner("full")
        r.supa = fake
        r.con.execute("delete from sent_errors")  # כל ריצה מלאה ביום אחר
        r.run()
        msgs = fake.rows.get("client_errors", [])
        if day < 3:
            assert len(msgs) == day and all("סיכום יומי" in m and "2 מתוך 2" in m for m in msgs), msgs
    assert sum("סיכום יומי" in m for m in msgs) == 3
    streak = [m for m in msgs if "ימים ברצף —" in m]
    assert len(streak) == 2 and any("נתיב החסד" in m for m in streak) and all("3 ימים" in m for m in streak), msgs


def test_api_brand_and_test_only(built, monkeypatch):
    """יש חסד מוצגת כרשת נפרדת משופרסל, ואפשר לחפש סניף לפיה; ריצת בדיקה של רשתות מסוימות."""
    con, api = built
    con.execute("insert into stores(key, chain, store_id, sub_chain, name, city) values ('7:5','SHUFERSAL','5','יש חסד','רבי עקיבא','בני ברק')")
    con.execute("insert into stores(key, chain, store_id, sub_chain, name, city) values ('7:6','SHUFERSAL','6','שופרסל','דיל','בני ברק')")
    con.commit()
    api._local.con = None
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    rows = {r["store"]: r for r in c.get("/stores", params={"q": "יש חסד"}).json()}
    assert rows["7:5"]["chain_name"] == "יש חסד" and "7:6" not in rows
    assert c.get("/stores", params={"q": "דיל"}).json()[0]["chain_name"] == "שופרסל"
    from yam import run
    monkeypatch.setenv("DATA_DIR", str(con.execute("pragma database_list").fetchone()[2]).rsplit("/", 1)[0])
    assert run.Runner("test", only=["osher_ad", " "]).only == ["OSHER_AD"]


def test_split_chains(built):
    """כל תת-רשת מוצגת כרשת נפרדת: יש חסד, יש בשכונה, שופרסל דיל (שופרסל), ברכל טוב (נתיב החסד)."""
    con, api = built
    for row in [("7:21", "SHUFERSAL", "21", "יש בשכונה", "רמות"), ("7:22", "SHUFERSAL", "22", "", "יש חסד השומר"),
                ("7:23", "SHUFERSAL", "23", "BE", "BE דיזנגוף"), ("9:1", "NETIV_HASED", "1", "ברכל", "אלעד"),
                ("9:2", "NETIV_HASED", "2", "נתיב החסד", "בית שמש"), ("7:24", "SHUFERSAL", "24", "שופרסל דיל", "השלום"),
                ("7:25", "SHUFERSAL", "25", "אקספרס", "הרצל"), ("7:26", "SHUFERSAL", "26", "001", "גאולה")]:
        con.execute("insert into stores(key, chain, store_id, sub_chain, name, city) values (?,?,?,?,?,'עיר בדיקה')", row)
    con.commit()
    api._local.con = None
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    rows = {r["store"]: r for r in c.get("/stores", params={"city": "עיר בדיקה"}).json()}
    assert rows["7:21"]["chain_name"] == "יש בשכונה" and rows["7:22"]["chain_name"] == "יש חסד"
    assert rows["7:23"]["chain_name"] == "BE" and rows["7:24"]["chain_name"] == "שופרסל דיל"
    assert rows["7:25"]["chain_name"] == "שופרסל אקספרס" and rows["7:26"]["chain_name"] == "שופרסל"
    assert rows["9:1"]["chain_name"] == "ברכל טוב" and rows["9:2"]["chain_name"] == "נתיב החסד"
    assert not any("brand" in r for r in rows.values())
    assert all(rows[k]["chain"] == "SHUFERSAL" for k in ("7:21", "7:22"))  # הקוד נשאר — ההסתרה בבק אופיס לפיו
    assert {r["store"] for r in c.get("/stores", params={"q": "ברכל טוב"}).json()} == {"9:1"}


def test_api_store_search_many_words(built):
    """חיפוש סניף כמו שאנשים כותבים: שם רשת + עיר ("שופרסל בני ברק", "שופרסל בב")."""
    con, api = built
    con.execute("insert into stores(key, chain, store_id, sub_chain, name, city) values ('7:8','SHUFERSAL','8','','רבי עקיבא','בני ברק')")
    con.execute("insert into stores(key, chain, store_id, sub_chain, name, city) values ('7:9','SHUFERSAL','9','','דיזנגוף','תל אביב')")
    con.commit()
    api._local.con = None
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    keys = lambda q: {r["store"] for r in c.get("/stores", params={"q": q}).json()}
    assert "7:8" in keys("שופרסל בני ברק") and "7:9" not in keys("שופרסל בני ברק")
    assert "7:8" in keys("שופרסל בב")
    assert keys("רבי עקיבא") >= {"7:8"}


def test_city_codes_become_names(built, monkeypatch):
    """רוב הרשתות כותבות "6100" במקום "בני ברק" — שומרים את השם, ומתקנים סניפים ישנים."""
    con, api = built
    db.upsert_stores(con, "OSHER_AD", [{"chain_id": "729", "store_id": "1", "name": "אושר עד", "city": "6100"},
                                       {"chain_id": "729", "store_id": "2", "name": "יוחננוף", "city": "0"}])
    con.execute("insert into stores(key, chain, store_id, name, city) values ('729:3','OSHER_AD','3','ישן','6100')")
    con.execute("insert into city_codes(code, name) values ('3797', 'מודיעין עילית')")
    con.execute("insert into stores(key, chain, store_id, name, city) values ('729:4','OSHER_AD','4','ישן2','3797')")
    con.commit()
    city = lambda k: con.execute("select city from stores where key=?", (k,)).fetchone()[0]
    assert city("729:1") == "בני ברק" and city("729:2") == ""
    assert db.fix_cities(con) == 2 and city("729:3") == "בני ברק" and city("729:4") == "מודיעין עילית"
    api._local.con = None
    from fastapi.testclient import TestClient
    keys = {r["store"] for r in TestClient(api.app).get("/stores", params={"city": "בב"}).json()}
    assert {"729:1", "729:3"} <= keys


def test_city_from_address_or_name(built):
    """רשת שלא ממלאת עיר בקובץ ("אושר עד אשדוד") — העיר נלקחת מהכתובת או משם הסניף, כדי שכל מחיר יראה מאיזו עיר הוא."""
    con, _ = built
    db.upsert_stores(con, "OSHER_AD", [{"chain_id": "729", "store_id": "11", "name": "אשדוד", "city": ""},
                                       {"chain_id": "729", "store_id": "12", "name": "סניף 12", "address": "רח' רבי עקיבא 5, בני-ברק"},
                                       {"chain_id": "729", "store_id": "13", "name": "מרכז", "address": "הרצל 1"}])
    con.execute("insert into stores(key, chain, store_id, name, address, city) values ('729:14','OSHER_AD','14','ביתר עילית','','')")
    con.commit()
    city = lambda k: con.execute("select city from stores where key=?", (k,)).fetchone()[0]
    assert city("729:11") == "אשדוד" and city("729:12") == "בני ברק" and city("729:13") == ""
    assert db.fix_cities(con) == 1 and city("729:14") == "ביתר עילית"


def test_wrong_city_in_file_fixed_by_branch_name(built):
    """רשת שכתבה בקובץ עיר לא נכונה ("סופר יודה רמת השרון" בחולון) — העיר משם הסניף. רחוב בשם של עיר לא מזיז."""
    con, _ = built
    for i, c in enumerate(["רמת השרון", "רמת השרון", "רמת השרון", "ראשון לציון", "ראשון לציון", "ראשון לציון", "ירושלים", "ירושלים", "ירושלים", "כרמל"]):
        con.execute("insert into stores(key, chain, store_id, name, city) values (?, 'OSHER_AD', ?, 'x', ?)", (f"9:{i}", str(i), c))
    con.execute("insert into stores(key, chain, store_id, name, address, city) values ('9:50','OSHER_AD','50','ישן רמת השרון','אוסישקין 43','חולון')")
    con.commit()
    db.upsert_stores(con, "OSHER_AD", [
        {"chain_id": "9", "store_id": "20", "name": "סופר יודה רמת השרון", "address": "אוסישקין 43", "city": "חולון"},
        {"chain_id": "9", "store_id": "21", "name": "נרקיסים ירושלים", "address": "ירושלים 120", "city": "ראשון לציון"},
        {"chain_id": "9", "store_id": "22", "name": "קרפור ירושלים ראשון לציון", "address": "הרצל 1", "city": "ראשון לציון"},
        {"chain_id": "9", "store_id": "23", "name": "סופר כרמל", "address": "הנביאים 3", "city": "ירושלים"}])
    con.commit()
    city = lambda k: con.execute("select city from stores where key=?", (k,)).fetchone()[0]
    assert city("9:20") == "רמת השרון" and city("9:21") == "ראשון לציון" and city("9:22") == "ראשון לציון" and city("9:23") == "ירושלים"
    assert db.fix_cities(con) == 1 and city("9:50") == "רמת השרון"


def test_load_city_codes_parses_data_gov(tmp_path, monkeypatch):
    import importlib
    from yam import geo
    geo = importlib.reload(geo)  # בלי ההחלפה של no_network_city_codes

    class R:
        ok = True
        def raise_for_status(self): pass
        def json(self):
            return {"result": {"records": [{"_id": 1, "סמל_ישוב": "6100 ", "שם_ישוב": "בני ברק ", "שם_ישוב_לועזי": "BNE BERAQ"},
                                           {"_id": 2, "סמל_ישוב": "0070", "שם_ישוב": "אשדוד"}]}}
    monkeypatch.setattr(geo.requests, "get", lambda *a, **k: R())
    con = db.connect(str(tmp_path / "p.db"))
    assert geo.load_city_codes(con) == 2
    assert dict(con.execute("select code, name from city_codes").fetchall()) == {"6100": "בני ברק", "70": "אשדוד"}


def test_free_text_synonyms_stems_and_online_store(built):
    """"סיגריות" מוצא מרלבורו, "מסכת פנים" מוצא "מסכות פנים", ואתר ההזמנות של הרשת נכנס להשוואה בכל עיר."""
    con, api = built
    shu = con.execute("select id from stores where key='7290027600007:202'").fetchone()[0]
    db.save_prices(con, db.ItemCache(con, "SHUFERSAL"), shu, [
        {"code": "7290004131074", "name": "חלב טרי 3% בקרטון תנובה 1 ליטר", "price": 7.1},
        {"code": "501", "name": "מרלבורו גולד 20 יח", "price": 40},
        {"code": "502", "name": "מסכות פנים חד פעמיות 50 יח", "price": 12.9}], full=True)
    db.upsert_stores(con, "SHUFERSAL", [{"chain_id": "7290027600007", "store_id": "413", "name": "שופרסל ONLINE", "city": "ראשון לציון"},
                                        {"chain_id": "7290027600007", "store_id": "414", "name": "סניף רגיל", "city": "חיפה", "store_type": "1"}])
    assert con.execute("select online from stores where key='7290027600007:413'").fetchone()[0] == 1
    assert con.execute("select online from stores where key='7290027600007:414'").fetchone()[0] == 0
    web = con.execute("select id from stores where key='7290027600007:413'").fetchone()[0]
    db.save_prices(con, db.ItemCache(con, "SHUFERSAL"), web, [{"code": "7290004131074", "name": "חלב טרי 3% בקרטון תנובה 1 ליטר", "price": 6.9}], full=True)
    con.commit()
    db.rebuild_popularity(con)
    api._local.con = None
    c = api.con()
    assert api.candidates(c, "סיגריות")[0] == "501"
    assert api.candidates(c, "מסכת פנים")[0] == "502"
    assert api.candidates(c, "מסיכה")[0] == "502"
    from fastapi.testclient import TestClient
    tc = TestClient(api.app)
    body = tc.get("/compare", params={"items": "חלב", "city": "בני ברק"}).json()
    online = [s for s in body["stores"] if s.get("online")]
    assert [s["store"] for s in online] == ["7290027600007:413"] and online[0]["found"] == 1
    off = tc.get("/compare", params={"items": "חלב", "city": "בני ברק", "online": 0}).json()
    assert not any(s.get("online") for s in off["stores"])


def test_stale_store_prices_are_dropped(built):
    """סניף שלא שלח קובץ מחירים שבוע — המחירים והמבצעים שלו נמחקים; סניף שעודכן נשאר."""
    con, _ = built
    stores = [r[0] for r in con.execute("select distinct store from prices")]
    assert len(stores) >= 2
    old, fresh = stores[0], stores[1]
    assert db.drop_stale(con, 7) == 0  # הריצה הראשונה רק מתחילה לספור
    con.execute("update store_fresh set at = ? where store = ?", (db.now() - 8 * 86400, old))
    con.commit()
    assert db.drop_stale(con, 7) == 1
    assert not con.execute("select 1 from prices where store=?", (old,)).fetchone()
    assert not con.execute("select 1 from promos where store=?", (old,)).fetchone()
    assert con.execute("select 1 from prices where store=?", (fresh,)).fetchone()
    # קובץ מחירים חדש מהסניף מחזיר אותו לספירה
    db.save_prices(con, db.ItemCache(con, "SHUFERSAL"), old, [{"code": "7290004131074", "name": "חלב", "price": 7.0}], full=True)
    assert con.execute("select at from store_fresh where store=?", (old,)).fetchone()[0] >= db.now() - 5


def test_full_run_chain_updated_earlier_today_is_not_failed(tmp_path, monkeypatch):
    """בריצה המלאה אין קובץ חדש (הקבצים של היום כבר הורדו בריצה שעתית, או שעוד לא פורסמו) — אבל הגיע קובץ מחירים
    ב-26 השעות האחרונות: הרשת לא נכנסת לסיכום של "לא עודכנו". רשת בלי קובץ טרי — כן."""
    from yam import run, scrape
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(scrape, "download", lambda *a, **k: (0, []))
    monkeypatch.setattr(scrape, "cleanup", lambda *a: None)
    monkeypatch.setattr(run.geo, "geocode_cities", lambda *a, **k: 0)
    monkeypatch.setattr(run.logos, "refresh", lambda *a, **k: 0)
    monkeypatch.setattr(run.C, "enabled_chains", lambda cfg, known=None: ["OSHER_AD", "NETIV_HASED"])
    r = run.Runner("full")
    r.supa = FakeSupa()
    sid = r.con.execute("insert into stores(key, chain, store_id, name) values ('1:1','OSHER_AD','1','x')").lastrowid
    old = r.con.execute("insert into stores(key, chain, store_id, name) values ('2:1','NETIV_HASED','1','y')").lastrowid
    r.con.execute("insert into store_fresh(store, at) values (?, ?)", (sid, db.now() - 3600))
    r.con.execute("insert into store_fresh(store, at) values (?, ?)", (old, db.now() - 3 * 86400))
    r.con.commit()
    r.run()
    msgs = r.supa.rows.get("client_errors", [])
    assert len(msgs) == 1 and "1 מתוך 2" in msgs[0] and "נתיב החסד" in msgs[0] and "אושר עד" not in msgs[0], msgs


def test_api_products_and_exact_choice(built):
    """"חלב תנובה" מחזיר כמה מוצרים לבחירה, ומוצר שנבחר (name#barcode) מושווה רק לפי הברקוד, עם השם שהמשתמש כתב."""
    con, api = built
    shu = con.execute("select id from stores where key='7290027600007:202'").fetchone()[0]
    db.save_prices(con, db.ItemCache(con, "SHUFERSAL"), shu, [{"code": "7290004127701", "name": "חלב תנובה 3% בשקית 1 ליטר", "price": 5.9}], full=False)
    con.commit()
    db.rebuild_popularity(con)
    api._local.con = None
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    ps = c.get("/products", params={"q": "חלב תנובה"}).json()
    codes = [p["code"] for p in ps]
    assert "7290004131074" in codes and "7290004127701" in codes, ps
    carton = next(p for p in ps if p["code"] == "7290004131074")
    assert carton["stores"] == 2 and carton["chains"] == 2 and carton["min"] == 6.5 and carton["max"] == 7.1
    assert c.get("/products", params={"q": "חלב תנובה", "exclude": "RAMI_LEVY"}).json()[0]["chains"] == 1
    assert c.get("/products", params={"q": "ח"}).status_code == 422
    body = c.get("/compare", params={"items": "חלב תנובה#7290004127701*2", "city": "בני ברק"}).json()
    assert body["items"][0] == {"q": "חלב תנובה", "qty": 2, "code": "7290004127701"}
    by = {s["chain"]: s for s in body["stores"]}
    assert by["SHUFERSAL"]["lines"][0]["code"] == "7290004127701" and by["SHUFERSAL"]["lines"][0]["q"] == "חלב תנובה"
    assert by["SHUFERSAL"]["total"] == 11.8
    # ברמי לוי אין את השקית — לא מחליפים במוצר אחר
    assert "RAMI_LEVY" not in by or not by["RAMI_LEVY"]["lines"][0]["found"]
    p = c.get("/prices", params={"store": "7290027600007:202", "items": "חלב#7290004127701"}).json()
    assert [m["code"] for m in p["items"][0]["matches"]] == ["7290004127701"]
def test_own_server_and_internal_never_flagged_or_blocked(built, tmp_path):
    """השרת שלנו (127.0.0.1, רשת פנימית, הכתובת שלנו ב-DNS) לא נחשב חשוד ואי אפשר לחסום אותו, גם אם הוסיפו לרשימה."""
    _, api = built
    (tmp_path / "blocked.json").write_text('{"ips": ["127.0.0.1", "10.0.0.0/8", "84.13.86.86", "84.13.0.0/16", "1.0.0.0/4", "45.83.64.9"], "self": ["84.13.86.86"]}')
    b = watch.Blocklist(str(tmp_path / "blocked.json"))
    assert not b.blocked("127.0.0.1") and not b.blocked("10.1.2.3") and not b.blocked("84.13.86.86")
    assert not b.blocked("84.13.5.5")  # הטווח כולל את השרת שלנו — לא נחסם בכלל
    assert not b.blocked("2.3.4.5")    # טווח ענק לא נחסם
    assert b.blocked("45.83.64.9")
    w = watch.Watch(str(tmp_path / "w.db"))
    for ip in ("127.0.0.1", "84.13.86.86", "45.83.64.9"):
        for _ in range(60):
            w.note(ip, ip, False, "curl/8", "/prices", 200, store="s")
    w.flush()
    by = {r["ip"]: r for r in watch.report(w.path, own={"84.13.86.86"})[0]}
    assert by["127.0.0.1"]["own"] and by["127.0.0.1"]["score"] == 0
    assert by["84.13.86.86"]["own"] and by["84.13.86.86"]["reasons"] == []
    assert not by["45.83.64.9"]["own"] and by["45.83.64.9"]["score"] >= 3


def test_known_labels():
    from yam import run
    assert run.known_label("160.79.106.131", "curl/8", "") == "claude"
    assert run.known_label("66.249.66.1", "Mozilla/5.0 (compatible; Googlebot/2.1)", "GOOGLE") == "searchbot"
    assert run.known_label("45.83.64.9", "Googlebot/2.1", "M247 Europe") == ""  # מתחזה לגוגל
    assert run.known_label("45.83.64.9", "python-requests", "M247 Europe") == ""


def _mmdb(path, records, dbtype):
    from mmdb_writer import MMDBWriter
    from netaddr import IPSet
    w = MMDBWriter(ip_version=6, ipv4_compatible=True, database_type=dbtype)
    for net, rec in records:
        w.insert_network(IPSet([net]), rec)
    w.to_db_file(str(path))


def test_geoip_lookup(tmp_path):
    pytest.importorskip("mmdb_writer")
    from yam import geoip
    _mmdb(tmp_path / "city.mmdb", [("45.83.64.0/24", {"country": {"iso_code": "NL", "names": {"en": "Netherlands"}},
                                                       "subdivisions": [{"names": {"en": "North Holland"}}],
                                                       "city": {"names": {"en": "Amsterdam"}},
                                                       "location": {"latitude": 52.3740, "longitude": 4.8897}})], "DBIP-City-Lite")
    _mmdb(tmp_path / "asn.mmdb", [("45.83.64.0/24", {"autonomous_system_number": 9009, "autonomous_system_organization": "M247 Europe SRL"})], "DBIP-ASN-Lite")
    g = geoip.Geo(str(tmp_path))
    d = g.lookup("45.83.64.9")
    assert d["country"] == "הולנד" and d["city"] == "Amsterdam" and d["region"] == "North Holland"
    assert d["lat"] == 52.374 and d["org"] == "M247 Europe SRL" and d["asn"] == 9009 and d["hosting"] is True
    assert g.lookup("127.0.0.1") == {} and g.lookup("nonsense") == {}
    assert geoip.ip_key("2a02:6680:1100:9f6d:1234::1") == "2a02:6680:1100:9f6d::/64" and geoip.ip_key("1.2.3.4") == "1.2.3.4"


def test_enrich_accounts_and_geo(tmp_path, monkeypatch):
    """לכל כתובת: מיקום, ומי החשבון — לפי כניסות מאותה כתובת (אמין), לפי מה שהאתר שלח, ואורח שנרשם אחר כך."""
    from yam import geoip, run
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(geoip, "ensure", lambda folder, session=None: None)

    class G:
        def __init__(self, folder):
            pass

        def lookup(self, ip):
            return {"country": "הולנד", "city": "Amsterdam", "org": "M247 Europe SRL", "hosting": True, "lat": 52.37, "lng": 4.89}
    monkeypatch.setattr(geoip, "Geo", G)
    U1, U2, U3, G1, G2 = ("11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222",
                          "33333333-3333-4333-8333-333333333333", "44444444-4444-4444-8444-444444444444",
                          "55555555-5555-4555-8555-555555555555")

    class FakeSupa:
        def __init__(self):
            self.queries = []

        def select(self, table, query):
            self.queries.append((table, query))
            if table == "auth_events":
                assert "45.83.64.9" in query and "2a02%3A6680%3A1100%3A9f6d%3A%3A%2F64" in query
                return [{"ip": "45.83.64.9", "user_id": U1, "email": "a@x.com", "kind": "login", "created_at": "2026-10-29T08:00:00Z"}]
            if table == "guest_visits":
                return [{"id": G1, "converted_user": U3, "visits": 4, "first_at": "2026-10-01T00:00:00Z"},
                        {"id": G2, "converted_user": None, "visits": 2, "first_at": "2026-10-20T00:00:00Z"}]
            if table == "profiles":
                return [{"id": U1, "name": "משה", "email": "a@x.com"}, {"id": U2, "name": "יעקב", "email": "b@x.com"},
                        {"id": U3, "name": "דוד", "email": "c@x.com"}]
            return []

    r = run.Runner.__new__(run.Runner)
    r.data, r.mode, r.supa = str(tmp_path), "hourly", FakeSupa()
    rows = [{"ip": "45.83.64.9", "ua": "python-requests/2", "n": 500, "own": False, "reasons": ["bot"], "score": 2,
             "who": ["u:" + U2, "g:" + G1, "g:" + G2]},
            {"ip": "2a02:6680:1100:9f6d:1234::1", "ua": "Mozilla/5.0", "n": 3, "own": False, "reasons": [], "score": 0, "who": []},
            {"ip": "84.13.86.86", "ua": "curl", "n": 9, "own": True, "reasons": [], "score": 0, "who": []}]
    r.enrich(rows)
    a = rows[0]
    assert a["geo"]["city"] == "Amsterdam" and "hosting" in a["reasons"] and a["score"] == 3
    how = {(x["how"], x.get("email") or x.get("guest")) for x in a["accounts"]}
    assert how == {("login", "a@x.com"), ("site", "b@x.com"), ("guest_signup", "c@x.com"), ("guest", G2)}
    assert rows[2]["geo"] == {"label": "own"} and rows[2]["accounts"] == []


def test_site_sends_who(built):
    """האתר שולח מי המשתמש (X-Yam-Who) — נשמר כרמז לכל כתובת. ערך לא תקין לא נשמר."""
    _, api = built
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    U = "u:11111111-1111-4111-8111-111111111111"
    c.get("/health", headers={"X-Yam-Who": U, "User-Agent": "Mozilla/5.0 Chrome"})
    c.get("/health", headers={"X-Yam-Who": "u:'; drop table", "User-Agent": "curl/8"})
    api.watcher.flush()
    r = watch.report(api.watcher.path)[0][0]
    assert r["who"] == [U] and sorted(r["uas"]) == ["Mozilla/5.0 Chrome", "curl/8"]


def test_hourly_skips_gentle_chains(tmp_path, monkeypatch):
    """רשתות שהאתר שלהן חוסם עומס (laibcatalog) — רק בריצה המלאה, עם הורדה אחת בכל פעם."""
    from yam import run, scrape
    seen = []
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(scrape, "download", lambda chain, kind, *a, **k: (seen.append((chain, k.get("threads"))), (0, []))[1])
    monkeypatch.setattr(scrape, "cleanup", lambda *a: None)
    monkeypatch.setattr(run.geo, "geocode_cities", lambda *a, **k: 0)
    monkeypatch.setattr(run.logos, "refresh", lambda *a, **k: 0)
    monkeypatch.setattr(run.C, "enabled_chains", lambda cfg, known=None: ["VICTORY_NEW_SOURCE", "RAMI_LEVY"])
    run.Runner("hourly").run()
    assert {c for c, _ in seen} == {"RAMI_LEVY"}
    seen.clear()
    run.Runner("full").run()
    assert {t for c, t in seen if c == "VICTORY_NEW_SOURCE"} == {1}


def test_apk_geo_sync(tmp_path, monkeypatch):
    """להורדות האפליקציה בלי מיקום — מוסיפים עיר ומדינה לפי ה-IP, פעם אחת לכל כתובת; השרת שלנו מסומן own."""
    from yam import geoip, run
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(geoip, "ensure", lambda folder, session=None: None)
    looked = []

    class G:
        def __init__(self, folder):
            pass

        def lookup(self, ip):
            looked.append(ip)
            return {"country": "ישראל", "city": "Bnei Brak", "org": "Partner", "asn": 12400, "hosting": False}
    monkeypatch.setattr(geoip, "Geo", G)
    monkeypatch.setattr(run, "own_ips", lambda: {"84.13.86.86"})

    class FakeSupa:
        def __init__(self):
            self.updates = []

        def select(self, table, query):
            assert table == "apk_downloads" and "geo=is.null" in query
            return [{"id": 1, "ip": "198.51.100.7"}, {"id": 2, "ip": "198.51.100.7"}, {"id": 3, "ip": "84.13.86.86"}]

        def update(self, table, query, values):
            self.updates.append((query, values))

    r = run.Runner.__new__(run.Runner)
    r.data, r.mode, r.supa = str(tmp_path), "hourly", FakeSupa()
    r.apk_geo_sync()
    assert looked == ["198.51.100.7"]
    assert r.supa.updates[0] == ("id=eq.1", {"geo": {"country": "ישראל", "city": "Bnei Brak", "org": "Partner", "hosting": False}})
    assert r.supa.updates[2] == ("id=eq.3", {"geo": {"label": "own"}})


def test_api_deals_per_store(built):
    _, api = built
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    near = c.get("/stores", params={"lat": 32.09, "lng": 34.84}).json()
    keys = ",".join(s["store"] for s in near)
    body = c.get("/deals", params={"stores": keys}).json()
    shu = next(s for s in body["stores"] if s["store"]["store"] == "7290027600007:202")
    assert [d["code"] for d in shu["deals"]] == ["7290000066318"]  # מבצע מועדון לא מופיע
    d = shu["deals"][0]
    assert d["qty"] == 3 and d["deal_price"] == 12 and d["regular"] == 17.7 and d["save"] == 5.7 and d["text"] == "במבה 3 ב-12"
    assert c.get("/deals", params={"stores": keys, "exclude": "SHUFERSAL"}).json()["stores"][0]["store"]["chain"] != "SHUFERSAL"
    assert c.get("/deals", params={"stores": ""}).status_code in (400, 422)


def test_direct_to_server_blocked_site_passes(built, monkeypatch, tmp_path):
    """🛡️ האתר פונה רק דרך www.yamshopping.com/api/prices. מי שפונה ישירות ל-server.yamshopping.com נחסם מיד,
    חוץ מ-/health והשרת שלנו. ניסיון פריצה (/.env וכו') נחסם בכל דרך, ונרשם לשומר בשרת."""
    _, api = built
    from fastapi.testclient import TestClient
    import json
    monkeypatch.setattr(api, "SHIELD_FILE", str(tmp_path / "shield-api.jsonl"))
    api._shield_seen.clear()
    c = TestClient(api.app)
    direct = {"Host": "server.yamshopping.com", "User-Agent": "python-requests/2.32"}
    r = c.get("/compare", params={"items": "חלב", "city": "בני ברק"}, headers=direct)
    assert r.status_code == 403 and "www.yamshopping.com" in r.json()["error"]
    # גם עם Referer מזויף של האתר — עדיין ישירות לשרת
    assert c.get("/chains", headers=dict(direct, Referer="https://www.yamshopping.com/")).status_code == 403
    assert c.get("/health", headers=direct).status_code == 200
    # דרך האתר: Caddy של www מעביר עם X-Forwarded-Host של www (גם אם ה-Host הוא של השרת)
    via_site = {"Host": "127.0.0.1:8088", "X-Forwarded-Host": "www.yamshopping.com"}
    assert c.get("/compare", params={"items": "חלב", "city": "בני ברק"}, headers=via_site).status_code == 200
    assert c.get("/chains", headers={"Host": "server.yamshopping.com", "X-Forwarded-Host": "www.yamshopping.com"}).status_code == 200
    # ניסיון פריצה — גם דרך האתר
    assert c.get("/.env", headers=via_site).status_code == 403
    assert c.get("/wp-login.php", headers=direct).status_code == 403
    lines = [json.loads(x) for x in (tmp_path / "shield-api.jsonl").read_text().splitlines()]
    kinds = {(x["kind"], x["path"].split("?")[0]) for x in lines}
    assert ("direct", "/compare") in kinds and ("probe", "/.env") in kinds
    assert sum(1 for x in lines if x["kind"] == "direct") == 1  # כל כתובת פעם בדקה, לא שורה לכל בקשה
    # השרת שלנו לא נחסם
    (tmp_path / "blocked.json").write_text('{"ips": [], "self": ["testclient"]}')
    monkeypatch.setattr(api, "is_own", lambda ip: True)
    assert c.get("/chains", headers=direct).status_code == 200
    # מצב "הגבלה" (כמו קודם) במקום חסימה
    monkeypatch.setattr(api, "is_own", lambda ip: False)
    monkeypatch.setattr(api, "DIRECT_MODE", "limit")
    assert c.get("/chains", headers=direct).status_code == 200


# ---------- 🛡️ חומת ההגנה בשרת (yam/shield.py) ----------

def test_shield_settings_safe_defaults():
    from yam import shield as S
    c = S.settings({"rate": "abc", "burst": 5, "conns": 10 ** 9, "allow": "x", "blocked": [{"ip": "1.2.3.4"}, "bad"], "on": False})
    assert c["rate"] == 40 and c["burst"] == 20 and c["conns"] == 100000 and c["allow"] == [] and c["blocked"] == ["1.2.3.4"]
    assert c["on"] is False and S.settings(None)["on"] is True


def test_shield_never_blocks_own_internal_huge_or_allowed():
    from yam import shield as S
    allow = [S.net("198.51.100.0/24"), S.net("66.249.64.0/27")]  # למשל Googlebot
    assert S.blockable("10.1.2.3", allow) is None and S.blockable("127.0.0.1", allow) is None
    assert S.blockable("1.0.0.0/8", allow) is None  # טווח ענק
    assert S.blockable("198.51.100.7", allow) is None and S.blockable("66.249.64.5", allow) is None
    assert S.blockable("198.51.0.0/16", allow) is None  # טווח שכולל כתובת מותרת
    assert str(S.blockable("45.83.64.9", allow)) == "45.83.64.9/32"


def test_shield_rules_and_attack_mode():
    from yam import shield as S
    c = S.settings({"rate": 30, "burst": 150, "conns": 300, "shared_mult": 10, "block_min": 10})
    r = S.rules(c)
    assert "limit rate over 30/second burst 150 packets" in r and "limit rate over 300/second burst 1500 packets" in r
    assert "th dport { 80, 443 } jump web" in r and "ct count over 300" in r and "timeout 10m" in r
    assert "tcp dport 22 ip saddr @ssh4" in r  # SSH נחסם רק למי שניחש סיסמאות
    a = S.rules(c, attack=True)
    assert "limit rate over 10/second burst 50 packets" in a and "@mx4" in a and "ct count over 100" in a
    hist = [100, 120, 90, 110, 105, 95]
    assert S.is_attack(hist, 5000, c) == (True, 102)
    assert S.is_attack(hist, 600, c)[0] is False  # עלייה רגילה (למשל ערב שבת) — לא התקפה
    assert S.is_attack([], 50000, c)[0] is True and S.is_attack(hist, 2000, c)[0] is False


def test_shield_ssh_parse():
    from yam import shield as S
    log = ("Failed password for root from 45.83.64.5 port 22 ssh2\nInvalid user admin from 45.83.64.5 port 4022\n"
           "Connection closed by authenticating user ubuntu 2001:db8::7 port 5 [preauth]\nAccepted publickey for ubuntu from 1.1.1.1 port 2")
    found = [m.group(1) for m in S.SSH_RE.finditer(log)]
    assert found == ["45.83.64.5", "45.83.64.5", "2001:db8::7"]


def test_shield_reads_api_events_and_blocks(tmp_path, monkeypatch):
    """ניסיון פריצה → חסימה ל-24 שעות; פנייה ישירה → שעה; כתובת משותפת (נטפרי) ומותרת — לא נחסמות בחומת האש."""
    from yam import shield as S
    import json
    added = []
    monkeypatch.setattr(S, "add_timed", lambda name, ip, mins: added.append((name, ip, mins)) or True)
    sh = S.Shield.__new__(S.Shield)
    sh.api_file = str(tmp_path / "shield-api.jsonl")
    sh.cfg = S.settings({})
    sh.own, sh.bots, sh.ip_allow, sh.known = {"84.13.86.86"}, ["66.249.64.0/27"], ["9.9.9.0/24"], ([], ["2.2.2.2"])
    sh.events, sh.api_counts, sh.geo, sh.supa = [], __import__("collections").Counter(), None, None
    lines = [{"kind": "probe", "ip": "45.83.64.5", "path": "/.env"}, {"kind": "direct", "ip": "45.83.64.6", "path": "/compare"},
             {"kind": "direct", "ip": "2.2.2.2", "path": "/chains"}, {"kind": "probe", "ip": "84.13.86.86", "path": "/.git"},
             {"kind": "probe", "ip": "9.9.9.9", "path": "/.env"}, {"kind": "probe", "ip": "66.249.64.3", "path": "/x.php"}, "not json"]
    (tmp_path / "shield-api.jsonl").write_text("\n".join(json.dumps(x) for x in lines))
    sh.read_api()
    assert added == [("auto", "45.83.64.5", 24 * 60), ("auto", "45.83.64.6", 60)]
    ev = {(e["kind"], e["ip"]): e for e in sh.events}
    assert set(ev) == {("probe", "45.83.64.5"), ("direct", "45.83.64.6"), ("direct", "2.2.2.2")}
    assert ev[("direct", "2.2.2.2")]["detail"]["shared"] is True and ev[("direct", "2.2.2.2")]["detail"]["min"] == 0
    assert not (tmp_path / "shield-api.jsonl").exists()  # נקרא פעם אחת ונמחק


def test_shield_undo_release_reblocks_in_order(monkeypatch):
    """שחרור בטעות ואז "חסום שוב": הכתובת נחסמת שוב לאתר ול-SSH; כתובת מותרת לא נחסמת; כל פעולה רק פעם אחת."""
    from yam import shield as S
    ops = []
    monkeypatch.setattr(S, "remove", lambda ip: ops.append(("remove", ip)))
    monkeypatch.setattr(S, "add_timed", lambda name, ip, mins: ops.append((name, ip, mins)) or True)
    import time
    iso = lambda ago: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - ago))
    sh = S.Shield.__new__(S.Shield)
    sh.cfg = S.settings({"unblock": [{"ip": "193.47.62.149", "at": iso(120)}, {"ip": "5.5.5.5", "at": iso(3600)}],
                         "reblock": [{"ip": "193.47.62.149", "at": iso(60), "min": 60},
                                     {"ip": "9.9.9.9", "at": iso(50)}, {"ip": "45.83.64.9", "at": iso(40)},
                                     {"ip": "6.6.6.6", "at": iso(7200)}],
                         "blocked": [{"ip": "45.83.64.0/24"}]})
    sh.own, sh.bots, sh.ip_allow, sh.known = set(), [], ["9.9.9.0/24"], ([], [])
    sh.events, sh.flood_seen, sh.done_unblock, sh.geo = [], {}, set(), None
    sh.do_unblocks()
    assert ops == [("remove", "193.47.62.149"), ("flood", "193.47.62.149", 60), ("ssh", "193.47.62.149", 60)]
    assert [(e["kind"], e["ip"]) for e in sh.events] == [("unblock", "193.47.62.149"), ("reblock", "193.47.62.149")]
    sh.do_unblocks()
    assert len(ops) == 3  # ישנים (מעל רבע שעה) לא מבוצעים שוב, וכתובת שחסומה לתמיד לא נחסמת "זמנית"


def test_shield_permanent_block_covers_ssh_and_escalates(monkeypatch):
    """חסום לתמיד = כל הפורטים (גם SSH). מי שנחסם 3 פעמים בשבוע על SSH עובר לבד לחסומים לתמיד."""
    from yam import shield as S
    r = S.rules(S.settings({}))
    assert "input ip saddr @manual4 counter name dropped drop" in r and "web ip saddr @manual4" not in r
    calls = []

    class FakeSupa:
        def req(self, method, path, body=None, prefer=""):
            calls.append((method, path, body))
            return [{"id": 1}, {"id": 2}] if method == "GET" else True
    sh = S.Shield.__new__(S.Shield)
    sh.cfg, sh.supa, sh.events, sh.geo = S.settings({"blocked": [{"ip": "193.47.62.0/24"}]}), FakeSupa(), [], None
    sh.escalate("ssh", "193.47.62.148")  # כבר בתוך טווח חסום — לא פונים בכלל
    assert calls == []
    sh.escalate("ssh", "104.244.79.113", {"org": "FranTech"})
    assert calls[-1][1] == "rpc/shield_autoblock" and calls[-1][2]["p_ip"] == "104.244.79.113" and "3 פעמים" in calls[-1][2]["p_note"]
    assert "104.244.79.113" in sh.cfg["blocked"] and sh.events[-1]["kind"] == "perm"
    sh.cfg["repeat_perm"] = 0
    n = len(calls)
    sh.escalate("ssh", "2.57.122.164")
    assert len(calls) == n  # כבוי


def test_api_history(built, monkeypatch):
    """גרף מחיר: המחיר של כל יום משוחזר מהיסטוריית השינויים (לפני שבוע 7.1, היום 6.5)."""
    con, api = built
    from fastapi.testclient import TestClient
    store = con.execute("select id from stores where key='7290027600007:202'").fetchone()[0]
    week = db.now() - 7 * 86400
    con.execute("update prices set updated_at=? where store=?", (week - 86400, store))
    con.commit()
    monkeypatch.setattr(db, "now", lambda: week + 3 * 86400)
    db.save_prices(con, db.ItemCache(con, "SHUFERSAL"), store, [{"code": "7290004131074", "name": "חלב", "price": 6.5}], full=False)
    con.commit()
    c = TestClient(api.app)
    r = c.get("/history", params={"code": "7290004131074"})
    assert r.status_code == 200, r.text
    days = r.json()["days"]
    assert len(days) == api.HISTORY_SHOW_DAYS == 60
    assert days[-8]["min"] == 7.1 and days[-1]["min"] == 6.5  # לפני שבוע היה יקר יותר
    assert c.get("/history", params={"code": "7290004131074", "exclude": "SHUFERSAL,RAMI_LEVY"}).status_code == 404
    assert c.get("/history", params={"code": "abc"}).status_code == 422


# ---------- קבלה מקישור (מזהים מומצאים בלבד — קישורי קבלה אמיתיים הם פרטיים) ----------
FAKE_PZ = "https://shop.pairzon.com/r.html?id=00000000-0000-4000-8000-000000000001&p=1"
FAKE_WZ = "https://receipts.weezmo.com/?q=00000000-0000-4000-8000-000000000002"


def test_receipt_known_sites():
    from yam import receipts as R
    assert R.api_for(FAKE_PZ) == ("pairzon", "https://shop.pairzon.com/v1.0/documents/00000000-0000-4000-8000-000000000001?p=1")
    assert R.api_for(FAKE_WZ)[0] == "weezmo"
    for bad in ("http://shop.pairzon.com/r.html?id=00000000-0000-4000-8000-000000000001&p=1",
                "https://shop.pairzon.com.evil.com/r.html?id=00000000-0000-4000-8000-000000000001&p=1",
                "https://shop.pairzon.com/r.html?id=../../x&p=1", "https://receipts.weezmo.com/?q=abc"):
        assert R.api_for(bad) is None
    pz = {"items": [{"name": "חלב", "code": "7290004131074", "price": 6.5, "quantity": 2, "total": 13},
                    {"name": "עגבניות", "price": 10, "weight": 1500, "total": 15},
                    {"name": "במבה", "price": 5, "quantity": 6, "total": 20, "additionalInfo": [{"key": "6 ב 20"}]}],
          "store": {"name": "סניף לדוגמה", "business": {"name": "רשת לדוגמה"}}, "createdDate": "2026-11-18T10:00:00", "total": 48}
    rc = R.to_receipt("pairzon", pz)
    assert rc["store"] == "רשת לדוגמה" and rc["branch"] == "סניף לדוגמה" and rc["date"] == "2026-11-18"
    assert rc["items"][1]["qty"] == 1.5 and rc["items"][1]["unit"] == "ק״ג"
    assert rc["items"][2]["deal"] == "6 ב 20" and rc["items"][2]["discount"] == 10
    assert rc["check"]["ok"] is True
    wz = [{"items": [{"name": "לחם", "price": 8, "quantity": 1, "total": 8, "itemCode": "123456"}],
           "tBusiness": {"businessName": "רשת"}, "tBranch": {"branchName": "סניף"}, "total": 8}]
    assert R.to_receipt("weezmo", wz)["items"][0]["barcode"] == "123456"


FAKE_RL = "https://digi.rami-levy.co.il/AbCdEf0123456789"


def test_receipt_rami_levy():
    """רמי לוי (DIGI): הדף נבנה רק בדפדפן — קוראים את ה-API. weight בגרמים, ההנחה ב-additional_info"""
    from yam import receipts as R
    assert R.api_for(FAKE_RL) == ("ramilevy", "https://digi-api.rami-levy.co.il/api/client/documents/AbCdEf0123456789")
    for bad in ("http://digi.rami-levy.co.il/AbCdEf0123456789", "https://digi.rami-levy.co.il.evil.com/AbCdEf0123456789",
                "https://digi.rami-levy.co.il/invoices/AbCdEf0123456789/print", "https://digi.rami-levy.co.il/../x",
                "https://digi.rami-levy.co.il/"):
        assert R.api_for(bad) is None, bad
    rl = {"data": {"items": [{"name": "חלב 3%", "code": "7290004131074", "price": "6.50", "quantity": "2", "total": "13.00"},
                             {"name": "עגבניות", "code": "1", "price": "10.00", "quantity": "0", "weight": "1500", "total": "15.00"},
                             {"name": "במבה", "code": "7290000066318", "price": "5.00", "quantity": "6", "total": "30.00",
                              "additional_info": [{"key": "6 ב 20", "value": "-10.00"}]}],
                   "company": {"name": "רמי לוי שיווק השקמה"}, "branch": {"name": "סניף לדוגמה"},
                   "created_at": "2026-12-09T22:30:00Z", "payments": {"total": "48.00"}}}
    rc = R.to_receipt("ramilevy", rl)
    assert rc["store"] == "רמי לוי" and rc["branch"] == "סניף לדוגמה" and rc["date"] == "2026-12-10"  # 00:30 בישראל
    assert rc["items"][1]["qty"] == 1.5 and rc["items"][1]["unit"] == "ק״ג" and rc["items"][1]["total"] == 15
    assert rc["items"][2]["total"] == 20 and rc["items"][2]["deal"] == "6 ב 20" and rc["items"][2]["discount"] == 10
    assert rc["check"]["ok"] is True


def test_receipt_any_link_guards(monkeypatch):
    """לא מעבר לרשת פנימית, לשרת הזה או לכתובת המטא-דאטה של הענן"""
    from urllib.parse import urlsplit
    from yam import receipts as R
    for u in ("https://www.yamshopping.com/x", "https://localhost/x", "https://user:pw@shop.example.com/", "ftp://shop.example.com/",
              "https://shop.example.com:8080/"):
        assert not R.public_host(urlsplit(u))
    monkeypatch.setattr(R.socket, "getaddrinfo", lambda h, p, **k: [(0, 0, 0, "", ("169.254.169.254", 443))])
    assert not R.public_host(urlsplit("https://shop.example.com/r"))
    monkeypatch.setattr(R.socket, "getaddrinfo", lambda h, p, **k: [(0, 0, 0, "", ("93.184.216.34", 443))])
    assert R.public_host(urlsplit("https://shop.example.com/r"))
    page = "<html><body><table><tr><td>חלב</td><td>6.50</td></tr></table></body></html>"
    assert "חלב | 6.50" in R.html_to_text(page)


def test_receipt_dns_rebinding_blocked():
    """גם אם ה-DNS ענה כתובת ציבורית בבדיקה, חיבור שנפתח בפועל לכתובת פנימית נחסם"""
    import socket as S
    from yam import receipts as R
    srv = S.socket(); srv.bind(("127.0.0.1", 0)); srv.listen(1)
    try:
        with R.public_only():
            try:
                R._uconn.create_connection(srv.getsockname(), timeout=2)
                assert False, "connected to 127.0.0.1"
            except OSError as e:
                assert "not a public" in str(e)
        R._uconn.create_connection(srv.getsockname(), timeout=2).close()  # מחוץ להבאת קבלה — רגיל
    finally:
        srv.close()


def test_receipt_endpoint(built, monkeypatch):
    _, api = built
    from fastapi.testclient import TestClient
    from yam import receipts as R
    monkeypatch.setattr(R, "fetch", lambda u, timeout=12: ({"kind": "text", "text": "x", "host": "shop.example.com"}, None))
    c = TestClient(api.app)
    site = {"Referer": "https://www.yamshopping.com/"}
    assert c.get("/receipt", params={"u": "https://shop.example.com/r.aspx?id=1"}).status_code == 403  # רק דרך האתר
    r = c.get("/receipt", params={"u": "https://shop.example.com/r.aspx?id=1"}, headers=site)
    assert r.status_code == 200 and r.json()["kind"] == "text"
    assert "no-store" in r.headers["cache-control"]
    assert "default-src 'none'" in r.headers["content-security-policy"] and r.headers["x-frame-options"] == "DENY"
    monkeypatch.setattr(R, "fetch", lambda u, timeout=12: (None, (404, "לא נמצאה")))
    r = c.get("/receipt", params={"u": "https://shop.example.com/r2"}, headers=site)
    assert r.status_code == 404 and r.json()["error"] == "לא נמצאה"
    monkeypatch.setattr(api, "RECEIPT_RATE", 1)
    api._rc_daily.clear()
    codes = [c.get("/receipt", params={"u": "https://shop.example.com/r3"}, headers=dict(site, **{"x-real-ip": "1.1.1.1"})).status_code for _ in range(3)]
    assert 429 in codes


def test_receipt_blocked_and_parse(built, monkeypatch):
    """אושר עד לא עונה לשרת ← הודעה ברורה + כתובת הנתונים לאפליקציה; receipt/parse מסדר נתונים שהטלפון הביא"""
    _, api = built
    from fastapi.testclient import TestClient
    from yam import receipts as R

    def boom(*a, **k):
        raise R.requests.ConnectTimeout("x")
    monkeypatch.setattr(R.requests, "get", boom)
    c = TestClient(api.app)
    site = {"Referer": "https://www.yamshopping.com/"}
    r = c.get("/receipt", params={"u": FAKE_PZ}, headers=site)
    assert r.status_code == 502 and "PDF" in r.json()["error"] and r.json()["api"].startswith("https://shop.pairzon.com/v1.0/documents/")
    pz = {"items": [{"name": "חלב", "price": 6.5, "quantity": 2, "total": 13}], "store": {"business": {"name": "רשת"}}, "total": 13}
    r = c.post("/receipt/parse", json={"kind": "pairzon", "data": pz}, headers=site)
    assert r.status_code == 200 and r.json()["receipt"]["items"][0]["qty"] == 2 and "no-store" in r.headers["cache-control"]
    assert c.post("/receipt/parse", json={"kind": "other", "data": pz}, headers=site).status_code == 400
    assert c.post("/receipt/parse", json={"kind": "pairzon", "data": {"items": []}}, headers=site).status_code == 422
    assert c.post("/receipt/parse", json={"kind": "pairzon", "data": pz}).status_code == 403


def test_receipt_pairzon_short_link(built, monkeypatch):
    """הקישור המקוצר מה-SMS (אושר עד / אייס): השרת עוקב אחרי הפניה אחת לאותו אתר; חסום ← הקישור המקוצר לאפליקציה"""
    _, api = built
    from fastapi.testclient import TestClient
    from yam import receipts as R
    short = "https://public.pairzon.com/1152/AbCdEf123456"
    assert R.short_for(short + "/") == short and R.short_for("https://public.pairzon.com.evil.com/1/AbCdEf123456") is None
    assert R.short_for("http://public.pairzon.com/1/AbCdEf123456") is None and R.short_for("https://public.pairzon.com/x/AbCdEf") is None

    class Resp:
        def __init__(self, loc):
            self.is_redirect, self.headers = True, {"location": loc}

        def close(self):
            pass
    full = "/00000000-0000-4000-8000-000000000009.html?id=00000000-0000-4000-8000-000000000001&p=1152"
    monkeypatch.setattr(R.requests, "get", lambda *a, **k: Resp(full))
    assert R.resolve_short(short) == "https://public.pairzon.com" + full
    monkeypatch.setattr(R.requests, "get", lambda *a, **k: Resp("https://evil.example.com" + full))
    assert R.resolve_short(short) == ""

    def boom(*a, **k):
        raise R.requests.ConnectTimeout("x")
    monkeypatch.setattr(R.requests, "get", boom)
    c = TestClient(api.app)
    r = c.get("/receipt", params={"u": short}, headers={"Referer": "https://www.yamshopping.com/"})
    assert r.status_code == 502 and r.json()["short"] == short and r.json()["kind"] == "pairzon" and "api" not in r.json()


def test_seo_pages(built, monkeypatch):
    """דפי המחיר לגוגל: HTML עם המחיר הזול ביותר, רק לרשתות שפתוחות למשתמשים, ומפת אתר."""
    con, api = built
    from fastapi.testclient import TestClient
    from yam import seo
    seo.clear_cache()
    monkeypatch.setattr(seo, "MIN_CITY_STORES", 1)
    monkeypatch.setitem(seo.BY_SLUG, "chalav", ("chalav", "חלב 3%", "חלב"))
    c = TestClient(api.app)
    # עוד לא נשמרה הגדרה מהבק אופיס — אין רשתות גלויות, אין דפים
    assert c.get("/mechir/chalav/בני-ברק").status_code == 404
    con.execute("insert or replace into meta(k, v) values ('visible', ?)", ('{"public": true, "hidden": []}',))
    con.commit()
    seo.clear_cache()
    r = c.get("/mechir/chalav/בני-ברק")
    assert r.status_code == 200, r.text
    assert "text/html" in r.headers["content-type"] and "style-src 'unsafe-inline'" in r.headers["content-security-policy"]
    t = r.text
    assert "<h1>מחיר חלב 3% בבני ברק" in t and "הכי זול כרגע" in t and "AggregateOffer" in t
    assert t.count("<tr>") >= 3 and "<script>" not in t
    assert 'rel="canonical" href="https://www.yamshopping.com/api/prices/mechir/chalav/%D7%91' in t
    assert c.get("/mechir/chalav").status_code == 200
    assert c.get("/mechir/ir/בני-ברק").status_code == 200
    assert c.get("/mechir/").status_code == 200
    assert c.get("/mechir/no-such-thing").status_code == 404
    sm = c.get("/mechir/sitemap.xml")
    assert sm.status_code == 200 and "/mechir/chalav/%D7%91%D7%A0%D7%99-%D7%91%D7%A8%D7%A7</loc>" in sm.text
    # דפי רשת: רשת, רשת בעיר, הבהרה שהאתר לא קשור לרשת, ומופיעים במפת האתר
    rl = seo.chain_slug("רמי לוי")
    r = c.get(f"/mechir/reshet/{rl}")
    assert r.status_code == 200, r.text
    assert "<h1>רמי לוי — סניפים ומחירים" in r.text and "אינו קשור לרשת רמי לוי" in r.text
    r = c.get(f"/mechir/reshet/{rl}/בני-ברק")
    assert r.status_code == 200, r.text
    assert "<h1>רמי לוי בבני ברק" in r.text and "<th>כתובת</th>" in r.text
    assert c.get(f"/mechir/reshet/{rl}/עיר-שאין").status_code == 404
    assert c.get("/mechir/reshet/אין-כזאת").status_code == 404
    assert "/mechir/reshet/%D7%A8%D7%9E%D7%99-%D7%9C%D7%95%D7%99</loc>" in sm.text
    assert "לפי רשת" in c.get("/mechir/").text
    # מוצרים נוספים: דף משלהם ובמפת האתר, אבל לא בטבלת הסל של העיר
    assert "/mechir/kuskus</loc>" in sm.text and len(seo.BY_SLUG) == len(seo.PRODUCTS) > len(seo.BASKET)
    assert "עוד מחירים ב" in c.get("/mechir/ir/בני-ברק").text
    # רשת שהמנהל הסתיר לא מופיעה בדף
    con.execute("insert or replace into meta(k, v) values ('visible', ?)", ('{"public": true, "hidden": ["RAMI_LEVY"]}',))
    con.commit()
    seo.clear_cache()
    assert "רמי לוי" not in c.get("/mechir/chalav/בני-ברק").text
    assert c.get(f"/mechir/reshet/{rl}").status_code == 404
    # דף לגוגל לא נספר במכסה של ה-API
    assert not api._daily or all(not v for v in api._daily.values())


def test_seo_always_cities(built, monkeypatch):
    """עיר מהרשימה הקבועה מקבלת דף גם כשיש בה פחות סניפים מהסף."""
    con, api = built
    from yam import seo
    seo.clear_cache()
    con.execute("insert or replace into meta(k, v) values ('visible', ?)", ('{"public": true, "hidden": []}',))
    con.commit()
    monkeypatch.setattr(seo, "MIN_CITY_STORES", 999)
    monkeypatch.setattr(seo, "ALWAYS_CITIES", ["בני ברק"])
    names = [api.norm_city(cn) for cn, _ in seo.top_cities(api.con())]
    assert names == ["בני ברק"]
    seo.clear_cache()


def test_seo_family_and_chain_pairs(built, monkeypatch):
    """סל חודשי למשפחה בעיר, והשוואה בין שתי רשתות (אותו ברקוד, מחיר רגיל), עם הבהרה שהאתר לא קשור לרשתות."""
    con, api = built
    from fastapi.testclient import TestClient
    from yam import seo
    seo.clear_cache()
    con.execute("insert or replace into meta(k, v) values ('visible', ?)", ('{"public": true, "hidden": []}',))
    con.commit()
    monkeypatch.setattr(seo, "MIN_CITY_STORES", 1)
    monkeypatch.setattr(seo, "MIN_FAMILY_ITEMS", 1)
    monkeypatch.setattr(seo, "MIN_PAIR_ITEMS", 1)
    monkeypatch.setitem(seo.BY_SLUG, "chalav", ("chalav", "חלב 3%", "חלב"))
    monkeypatch.setattr(seo, "BASKET", [("chalav", "חלב 3%", "חלב")])
    c = TestClient(api.app)
    r = c.get("/mechir/sal-mishpacha/בני-ברק")
    assert r.status_code == 200, r.text
    assert "<h1>כמה עולה סל קניות חודשי למשפחה בבני ברק" in r.text and "8 נפשות" in r.text and "לא כולל פירות" in r.text
    assert "<script>" not in r.text
    assert c.get("/mechir/sal-mishpacha/").status_code == 200
    assert c.get("/mechir/sal-mishpacha/עיר-שאין").status_code == 404
    ps = seo.pairs(api.con())
    assert ps, "אין זוג רשתות להשוואה"
    names = list(ps[0])
    assert seo.chain_kind("סופר-פארם") == "רשת פארם" and seo.chain_kind("יילו") == "רשת חנויות נוחות" and not seo.chain_kind("רמי לוי")
    a, b = seo.pair_key(names[0], names[1])
    sa, sb = seo.chain_slug(a), seo.chain_slug(b)
    r = c.get(f"/mechir/hashvaa/{sa}/{sb}")
    assert r.status_code == 200, r.text
    assert f"<h1>השוואת מחירים: {a} מול {b}" in r.text and "ואינו קשור לרשתות" in r.text and "ברקוד" in r.text
    assert "הכי זול" not in r.text.split("<main>")[1].split('class="muted"')[0]
    # הסדר ההפוך מפנה לאותה כתובת קנונית
    assert f'rel="canonical" href="{seo.url("hashvaa", sa, sb)}"' in c.get(f"/mechir/hashvaa/{sb}/{sa}").text
    assert c.get(f"/mechir/hashvaa/{sa}/{sa}").status_code == 404
    assert c.get("/mechir/hashvaa/").status_code == 200
    sm = c.get("/mechir/sitemap.xml").text
    assert "/mechir/sal-mishpacha/%D7%91%D7%A0%D7%99-%D7%91%D7%A8%D7%A7</loc>" in sm and "/mechir/hashvaa/" in sm
    seo.clear_cache()


def test_bad_file_does_not_stop_chain(tmp_path, monkeypatch):
    """קובץ קטוע / XML שבור (דור אלון, חצי חינם 11/2026) נרשם כשגיאה, ושאר הקבצים של הרשת ממשיכים."""
    from yam import scrape, sources
    monkeypatch.setattr(sources, "list_files", lambda http, chain, kind, day: [("PriceFull1-bad.xml", "u1"), ("PriceFull1-ok.xml", "u2")])
    monkeypatch.setattr(sources.Http, "get", lambda self, url, **kw: type("R", (), {"content": b"<x/>"})())
    seen = []

    def on_file(kind, name, path):
        if "bad" in name:
            raise EOFError("Compressed file ended before the end-of-stream marker was reached")
        seen.append(name)

    n, errors = scrape.download("DOR_ALON", "pricefull", str(tmp_path), str(tmp_path), on_file, threads=1)
    assert n == 1 and seen == ["PriceFull1-ok.xml"]
    assert len(errors) == 1 and "EOFError" in errors[0]


def test_gentle_http_pauses_between_requests(monkeypatch):
    from yam import sources
    waits = []
    monkeypatch.setattr(sources.time, "sleep", waits.append)
    h = sources.Http(pause=1.5)
    h._wait()
    h._wait()
    assert waits and waits[-1] > 1.0
    assert "SUPER_PHARM" in __import__("yam.chains", fromlist=["GENTLE"]).GENTLE


def test_api_updates_latest_changes(built, monkeypatch):
    """🕘 עדכוני מחירים: השינוי האחרון בכל סניף, לפני ← אחרי, החדשים קודם; סינון לפי סניף/רשת/מוצר, הוזלות בלבד, ו-since למעקב."""
    con, api = built
    from fastapi.testclient import TestClient
    store = con.execute("select id from stores where key='7290027600007:202'").fetchone()[0]
    cache = db.ItemCache(con, "SHUFERSAL")
    t = db.now()
    monkeypatch.setattr(db, "now", lambda: t - 7200)
    db.save_prices(con, cache, store, [{"code": "7290004131074", "name": "חלב", "price": 6.5}], full=False)  # 7.1 ← 6.5
    monkeypatch.setattr(db, "now", lambda: t - 3600)
    db.save_prices(con, cache, store, [{"code": "7290004131074", "name": "חלב", "price": 6.9}], full=False)  # 6.5 ← 6.9
    db.save_prices(con, cache, store, [{"code": "7290000066318", "name": "במבה", "price": 4.9}], full=False)
    con.commit()
    monkeypatch.setattr(db, "now", lambda: t)
    api._upd_cache.clear()
    c = TestClient(api.app)
    r = c.get("/updates", params={"chain": "SHUFERSAL"})
    assert r.status_code == 200, r.text
    body = r.json()
    milk = [g for g in body["items"] if g["code"] == "7290004131074"]
    assert [(g["old"], g["new"]) for g in milk] == [(6.5, 6.9), (7.1, 6.5)]  # החדש קודם, והמחיר "אחרי" נכון בכל שלב
    assert milk[0]["store"]["store"] == "7290027600007:202" and milk[0]["stores"] == 1
    assert body["chains"][0]["chain"] == "SHUFERSAL" and body["chains"][0]["changes"] == 3
    down = c.get("/updates", params={"store": "7290027600007:202", "dir": "down", "sort": "down"}).json()["items"]
    assert down and all(g["new"] < g["old"] for g in down) and down[0]["pct"] <= down[-1]["pct"]
    assert [g["new"] for g in c.get("/updates", params={"chain": "SHUFERSAL", "code": "7290004131074", "since": t - 5000}).json()["items"]] == [6.9]
    assert c.get("/updates", params={"chain": "SHUFERSAL", "exclude": "SHUFERSAL"}).json()["items"] == []
    assert c.get("/updates", params={"city": "עיר שלא קיימת"}).json()["total"] == 0
    assert c.get("/updates", params={"dir": "sideways"}).status_code == 422
    # רק השם שמוצג (cname), וקפיצה של פי 3 ויותר (טעות בקובץ) לא מוצגת
    assert c.get("/updates", params={"chain": "SHUFERSAL", "cname": "שם שלא קיים"}).json()["items"] == []
    monkeypatch.setattr(db, "now", lambda: t - 1800)
    db.save_prices(con, cache, store, [{"code": "7290000066318", "name": "במבה", "price": 34.9}], full=False)  # 4.9 ← 34.90
    con.commit()
    monkeypatch.setattr(db, "now", lambda: t)
    api._upd_cache.clear()
    assert not [g for g in c.get("/updates", params={"chain": "SHUFERSAL"}).json()["items"] if g["new"] == 34.9]



def test_api_updates_flipflop_and_variants(built, monkeypatch):
    """שינוי שחזר תוך כמה שעות (16.90 ← 14.30 ← 16.90) לא מוצג; כמה ברקודים עם אותו שם ואותו שינוי = שורה אחת עם מספר הסוגים."""
    con, api = built
    from fastapi.testclient import TestClient
    store = con.execute("select id from stores where key='7290027600007:202'").fetchone()[0]
    cache = db.ItemCache(con, "SHUFERSAL")
    t = db.now()
    deo = [{"code": c, "name": "דאודורנט בדיקה", "price": 13.7} for c in ("8006540544105", "8006540544068", "8006540544020")]
    monkeypatch.setattr(db, "now", lambda: t - 9000)
    db.save_prices(con, cache, store, deo + [{"code": "7290000000017", "name": "גבינה בדיקה", "price": 16.9}], full=False)
    monkeypatch.setattr(db, "now", lambda: t - 7200)
    db.save_prices(con, cache, store, [dict(d, price=14.8) for d in deo] + [{"code": "7290000000017", "name": "גבינה בדיקה", "price": 14.3}], full=False)
    monkeypatch.setattr(db, "now", lambda: t - 7150)
    db.save_prices(con, cache, store, [{"code": "7290000000017", "name": "גבינה בדיקה", "price": 16.9}], full=False)
    con.commit()
    monkeypatch.setattr(db, "now", lambda: t)
    api._upd_cache.clear()
    items = TestClient(api.app).get("/updates", params={"chain": "SHUFERSAL", "q": "בדיקה"}).json()["items"]
    assert not [g for g in items if g["name"] == "גבינה בדיקה"]
    rows = [g for g in items if g["name"] == "דאודורנט בדיקה"]
    assert [(g["old"], g["new"], g["kinds"], g["stores"]) for g in rows] == [(13.7, 14.8, 3, 1)]


def test_download_oldest_file_first(tmp_path, monkeypatch):
    """הרשתות מציגות את החדשים קודם — אבל קובץ שינויים ישן שנקלט אחרי החדש דורס אותו. קולטים מהישן לחדש."""
    from yam import scrape, sources
    names = ["Price7290000000003-000-006-20261118-110313.gz", "Price7290000000003-000-006-20261118-100313.gz",
             "Price7290027600007-001-202611180900.gz"]
    assert sources.file_stamp(names[0]) == "20261118110313" and sources.file_stamp(names[2]) == "20261118090000"
    monkeypatch.setattr(sources, "list_files", lambda http, chain, kind, day=None: [(n, "https://x/" + n) for n in names])

    class Resp:
        content = b"\x1f\x8b data"

    monkeypatch.setattr(sources.Http, "get", lambda self, url, **k: Resp())
    got = []
    scrape.download("CITY_MARKET_SHOPS", "price", str(tmp_path), str(tmp_path), lambda k, name, p: got.append(name), threads=3)
    assert got == [names[2], names[1], names[0]]

def test_no_price_deal_gifts_and_coupons():
    from yam import xmlparse
    no = xmlparse.no_price_deal
    assert no("קנה ב-59.90 ש ח שסטוביץ - קבל דלי מגבוני", 5990)  # סכום קנייה באגורות ב-MinQty
    assert no("קנה 8 מארזי ארומה - קבל כוסות מתנה", 8)
    assert no("קופון קולה/זירו 1.5ל 2יח ב1שח-הטבת ביטוח", 2)
    assert no("הגדלת סל- אוראו ב5.9", 3)
    assert no("במבה 2 ב-10 בכרטיס אשראי", 2)
    assert not no("במבה 3 ב-12", 3) and not no("קנה 2 קבל 1 חינם", 3) and not no("סופגניה++ 30ב59.9", 30)


def test_kt_paged_list_format():
    """משנת יוסף (קיי.טי) עברה (12.2026) מרשימה במערך ל-{"data": [...], "page", "last_page"} — זה הפיל את האיסוף
    ב-"'str' object has no attribute 'get'". שני הפורמטים צריכים לעבוד, ועמוד ישן מהיום עוצר את הדפדוף."""
    from yam import sources

    class R:
        def __init__(self, data):
            self._data = data

        def json(self):
            return self._data

    def row(n):
        return {"type": "PriceFull", "name": n, "url": "https://kt-prices.s3.eu-central-003.backblazeb2.com/" + n}

    today = "PriceFull5144744100002-001-001-20261208-000001.xml.gz"
    older = "PriceFull5144744100002-001-001-20261129-000002.xml.gz"
    pages = {1: {"data": [row(today), {"type": "Stores", "name": "Stores5144744100002-000-20261208-000000.xml.gz",
                                       "url": "https://kt/x"}, "junk"], "page": 1, "last_page": 3, "size": 30},
             2: {"data": [row(older)], "page": 2, "last_page": 3, "size": 30},
             3: {"data": [row("PriceFull5144744100002-001-001-20261120-000001.xml.gz")], "page": 3, "last_page": 3}}
    seen = []

    class FakeHttp:
        def get(self, url, **k):
            seen.append(url)
            return R(pages[int(url.split("page=")[1]) if "page=" in url else 1])

    day = dt.date(2026, 12, 8)
    assert sources.list_files(FakeHttp(), "MESHMAT_YOSEF_2", "pricefull", day) == [(today, row(today)["url"])]
    assert len(seen) == 2  # עמוד 2 כולו ישן — לא ממשיכים לעמוד 3

    class Old(FakeHttp):
        def get(self, url, **k):
            return R([row(today)])
    assert sources.list_files(Old(), "MESHMAT_YOSEF_2", "pricefull", day) == [(today, row(today)["url"])]

    class Weird(FakeHttp):
        def get(self, url, **k):
            return R("not a list")
    try:
        sources.list_files(Weird(), "MESHMAT_YOSEF_2", "pricefull", day)
        raise AssertionError("צריך לזרוק")
    except RuntimeError as e:
        assert "פורמט לא מוכר" in str(e)


def test_geocode_cities_settlement_only_and_fixes_old_wrong_coords(tmp_path, monkeypatch):
    """"אריאל" כטקסט חופשי החזיר רחוב בירושלים — עכשיו רק יישוב נחשב, ומיקום ישן שגוי מתוקן."""
    import importlib
    from yam import geo
    geo = importlib.reload(geo)
    monkeypatch.setattr(geo.time, "sleep", lambda s: None)
    street_in_jlm = {"lat": "31.7901", "lon": "35.2032", "class": "highway", "type": "residential", "addresstype": "road"}
    ariel_quarter = {"lat": "32.0632", "lon": "34.8420", "class": "place", "type": "quarter", "addresstype": "quarter"}
    ariel_town = {"lat": "32.1046", "lon": "35.1745", "class": "boundary", "type": "administrative", "addresstype": "town"}
    calls = []

    class R:
        ok = True
        def __init__(self, j): self.j = j
        def json(self): return self.j

    def get(url, params=None, timeout=None):
        calls.append(params)
        if params.get("city") == "אריאל" or params.get("q") == "אריאל":
            return R([street_in_jlm, ariel_quarter, ariel_town])
        return R([street_in_jlm])  # "כפר דמיוני": רק רחוב → אין מיקום
    monkeypatch.setattr(geo.requests.Session, "get", lambda self, url, **k: get(url, **k))
    con = db.connect(str(tmp_path / "p.db"))
    # מסד ישן: המיקום השגוי כבר נשמר (בלי עמודת v) והסניף קיבל אותו
    con.execute("insert into geo_cache(city, lat, lng, at) values ('אריאל', 31.7901, 35.2032, 1)")
    con.execute("insert into stores(key, chain, store_id, name, address, city, lat, lng) values ('1:1','RAMI','1','אריאל','הבנאי 6','אריאל',31.7901,35.2032)")
    con.execute("insert into stores(key, chain, store_id, name, address, city, lat, lng) values ('1:2','RAMI','2','x','','כפר דמיוני',31.7901,35.2032)")
    con.commit()
    assert geo.geocode_cities(con) == 1
    pos = lambda k: tuple(con.execute("select lat, lng from stores where key=?", (k,)).fetchone())
    assert pos("1:1") == (32.1046, 35.1745)
    assert pos("1:2") == (None, None)
    assert calls[0]["city"] == "אריאל" and calls[0]["countrycodes"] == "il,ps"
    n = len(calls)
    assert geo.geocode_cities(con) == 0 and len(calls) == n  # כבר בגרסה החדשה — לא נבדק שוב


def test_plain_eggs_mean_tray_of_30(built):
    """"ביצים" בלי מספר = תבנית 30 (לא 18 M רק כי הכי נפוצה), עם מידה ומחיר לביצה; "12 ביצים" / "ביצים M" — מה שכתבו.
    סניף בלי תבנית 30 — רק הצעה (similar), לא נכנס לסכום. "סלט ביצים" / "אטריות ביצים" אף פעם לא."""
    con, api = built
    from fastapi.testclient import TestClient

    def add(chain, xml):
        cid, sid, items = xmlparse.parse_prices(xml.encode())
        db.save_prices(con, db.ItemCache(con, chain), db.store_id_for(con, chain, cid, sid), items, full=False)
    add("SHUFERSAL", """<?xml version="1.0" encoding="utf-8"?><root><ChainId>7290027600007</ChainId><StoreId>202</StoreId><Items>
<Item><ItemCode>7290001201589</ItemCode><ItemName>12 ביצי משק טריות L לסר</ItemName><ItemPrice>14.54</ItemPrice></Item>
<Item><ItemCode>7290001201619</ItemCode><ItemName>ביצים ארוזות 18יח M</ItemName><ItemPrice>20.10</ItemPrice></Item>
<Item><ItemCode>7290006666628</ItemCode><ItemName>סלט ביצים 300 גרם</ItemName><ItemPrice>9.90</ItemPrice></Item>
<Item><ItemCode>7290000000111</ItemCode><ItemName>איטריות ביצים מזרח ומערב</ItemName><ItemPrice>5.90</ItemPrice></Item>
<Item><ItemCode>7290005271632</ItemCode><ItemName>ביצים 30 יח L אומגה 3</ItemName><ItemPrice>46.90</ItemPrice></Item>
<Item><ItemCode>742259241949</ItemCode><ItemName>ביצים 30יח בינוני M</ItemName><ItemPrice>33.49</ItemPrice></Item>
<Item><ItemCode>742259241956</ItemCode><ItemName>ביצים 30יח גדול L</ItemName><ItemPrice>36.34</ItemPrice></Item>
</Items></root>""")
    add("RAMI_LEVY", """<?xml version="1.0" encoding="utf-8"?><prices><chainid>7290058140886</chainid><storeid>039</storeid><products>
<product><itemcode>7290001201589</itemcode><itemname>ביצים 12 יח גדול L</itemname><itemprice>14.20</itemprice></product>
<product><itemcode>7290001201602</itemcode><itemname>ביצים 18יח גדול L</itemname><itemprice>21.70</itemprice></product>
</products></prices>""")
    con.commit()
    db.rebuild_popularity(con)
    c = TestClient(api.app)
    m = c.get("/prices", params={"store": "7290027600007:202", "items": "ביצים"}).json()["items"][0]["matches"]
    assert m[0]["code"] == "742259241956" and not m[0].get("similar")
    assert m[0]["pack"] == {"eggs": 30, "size": "L", "per_egg": 1.21}
    assert {x["code"] for x in m} <= {"742259241956", "742259241949", "7290005271632"}  # רק תבניות 30, בלי סלט/אטריות
    assert m[-1]["code"] == "7290005271632"  # אומגה אחרונה
    m = c.get("/prices", params={"store": "7290027600007:202", "items": "ביצים M"}).json()["items"][0]["matches"]
    assert m[0]["code"] == "742259241949"
    m = c.get("/prices", params={"store": "7290027600007:202", "items": "12 ביצים"}).json()["items"][0]["matches"]
    assert [x["code"] for x in m] == ["7290001201589"]
    # רמי לוי בלי תבנית 30: מציעים, לא סופרים
    m = c.get("/prices", params={"store": "7290058140886:39", "items": "ביצים"}).json()["items"][0]["matches"]
    assert m and all(x.get("similar") for x in m)
    body = c.get("/compare", params={"items": "ביצים", "city": "בני ברק", "online": 0}).json()
    by = {s["chain"]: s["lines"][0] for s in body["stores"]}
    assert by["SHUFERSAL"]["code"] == "742259241956" and by["SHUFERSAL"]["pack"]["eggs"] == 30
    assert by["RAMI_LEVY"]["found"] is False  # לא משווים 18 ביצים מול 30
    assert api.egg_want("סלט ביצים") is None and api.egg_want("ביצים 18 גדולות") == (18, "l")


def test_logos_safe_parsing():
    """🏷️ סמלי רשתות: רק תמונה אמיתית (לא SVG/HTML), רק מאותו אתר, ורק כשבכותרת יש את שם הרשת"""
    from yam import logos
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 100
    assert logos.kind_of(png) == "png" and logos.kind_of(b"\x00\x00\x01\x00rest") == "ico"
    assert logos.kind_of(b"<svg onload=alert(1)>") == "" and logos.kind_of(b"<html>") == ""
    page = '<title>שופרסל אונליין</title><link rel="icon" href="/f.png" sizes="32x32"><link rel="apple-touch-icon" href="https://cdn.shufersal.co.il/a.png" sizes="180x180"><link rel="icon" href="/x.svg">'
    assert logos.title_ok(page, ["שופרסל"]) and not logos.title_ok(page, ["רמי לוי"])
    links = logos.icon_links(page, "https://www.shufersal.co.il/")
    assert links[0] == "https://cdn.shufersal.co.il/a.png" and not any(u.endswith(".svg") for u in links) and links[-1].endswith("/favicon.ico")
    assert logos.same_site("https://cdn.shufersal.co.il/a.png", "www.shufersal.co.il")
    assert not logos.same_site("https://evil.com/a.png", "www.shufersal.co.il") and not logos.same_site("http://www.shufersal.co.il/a.png", "www.shufersal.co.il")


def test_api_logo_served(built, tmp_path, monkeypatch):
    _, api = built
    import json, os
    from fastapi.testclient import TestClient
    monkeypatch.setattr(api, "DATA_DIR", str(tmp_path))
    os.makedirs(tmp_path / "logos")
    (tmp_path / "logos" / "SHUFERSAL").write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 100)
    (tmp_path / "logos" / "RAMI_LEVY").write_bytes(b"<svg/>")  # קובץ שהוחלף — לא מוגש
    (tmp_path / "logos" / "index.json").write_text(json.dumps({"SHUFERSAL": {"type": "png", "name": "שופרסל"}, "RAMI_LEVY": {"type": "png", "name": "רמי לוי"}}), encoding="utf-8")
    c = TestClient(api.app)
    h = {"Origin": "https://www.yamshopping.com"}
    assert c.get("/logos", headers=h).json() == {"שופרסל": "SHUFERSAL", "רמי לוי": "RAMI_LEVY"}
    r = c.get("/logo/SHUFERSAL", headers=h)
    assert r.status_code == 200 and r.headers["content-type"] == "image/png" and "86400" in r.headers["cache-control"]
    assert c.get("/logo/RAMI_LEVY", headers=h).status_code == 404
    assert c.get("/logo/..%2Fprices.db", headers=h).status_code in (403, 404)


def test_blocked_chain_leaves_daily_summary(tmp_path, monkeypatch):
    """רשת שהאתר שלה חוסם את השרת (סופר פארם, 492) — אחרי 3 ימים יוצאת מהסיכום היומי, וההתראה הנפרדת אומרת שזו חסימה."""
    from yam import run, scrape
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    err = "רשימת הקבצים: GET https://prices.super-pharm.co.il/?Category-equals=Stores&page=1: 492 Client Error: for url: x"
    assert run.blocked_error(err) and not run.blocked_error("אין קבצים להיום")
    monkeypatch.setattr(scrape, "download", lambda *a, **k: (_ for _ in ()).throw(RuntimeError(err)))
    monkeypatch.setattr(scrape, "cleanup", lambda *a: None)
    monkeypatch.setattr(run.geo, "geocode_cities", lambda *a, **k: 0)
    monkeypatch.setattr(run.logos, "refresh", lambda *a, **k: 0)
    monkeypatch.setattr(run.C, "enabled_chains", lambda cfg, known=None: ["SUPER_PHARM"])
    fake = FakeSupa()
    for day in range(1, 5):
        r = run.Runner("full")
        r.supa = fake
        r.con.execute("delete from sent_errors")
        r.run()
    msgs = fake.rows.get("client_errors", [])
    assert sum("סיכום יומי" in m for m in msgs) == 2, msgs  # ימים 1-2 בלבד
    streak = [m for m in msgs if "לא מתעדכנת כבר" in m]
    assert len(streak) == 1 and "חוסם את השרת" in streak[0], msgs


def test_split_chain_pickable(built):
    """יש חסד מופיעה ברשימת הרשתות בשם שלה, ואפשר להשוות ולחפש רק בסניפים שלה (chain=SHUFERSAL|יש חסד)."""
    con, api = built
    for row in [("7:31", "SHUFERSAL", "31", "יש חסד", "השומר"), ("7:32", "SHUFERSAL", "32", "שופרסל דיל", "ז'בוטינסקי")]:
        con.execute("insert into stores(key, chain, store_id, sub_chain, name, city) values (?,?,?,?,?,'עיר רשתות')", row)
    con.commit()
    api._local.con = None
    from fastapi.testclient import TestClient
    c = TestClient(api.app)
    cs = {x["chain"]: x for x in c.get("/chains").json()}
    assert cs["SHUFERSAL|יש חסד"]["name"] == "יש חסד" and cs["SHUFERSAL|יש חסד"]["base"] == "SHUFERSAL"
    assert cs["SHUFERSAL|יש חסד"]["stores"] >= 1 and cs["SHUFERSAL"]["name"] == "שופרסל"
    only = [r["store"] for r in c.get("/stores", params={"city": "עיר רשתות", "chain": "SHUFERSAL|יש חסד"}).json()]
    assert only == ["7:31"]
    base = [r["store"] for r in c.get("/stores", params={"city": "עיר רשתות", "chain": "SHUFERSAL"}).json()]
    assert base == ["7:32"]
    from yam.api import pick_stores
    got = pick_stores(api.con(), city="עיר רשתות", chain="SHUFERSAL|יש חסד", online=True)
    assert [r["key"] for r in got] == ["7:31"]


def test_guess_city_skips_street_names():
    """"19 אריאל שרון" הוא רחוב בשדרות, לא העיר אריאל; "דרך חברון" הוא רחוב בירושלים."""
    from yam import db
    cs = ["שדרות", "אריאל", "בני ברק", "חברון", "ירושלים"]
    assert db.guess_city(None, "19 אריאל שרון", "יש חסד שדרות", cities=cs) == "שדרות"
    assert db.guess_city(None, "דרך חברון 10", "ירושלים תלפיות", cities=cs) == "ירושלים"
    assert db.guess_city(None, "רח' הרצל 5 בני-ברק", "", cities=cs) == "בני ברק"


def test_big_city_compare_takes_every_chain(built):
    """עיר עם יותר סניפים מהמגבלה: כל רשת נכנסת להשוואה, לא רק הסניפים הראשונים במאגר."""
    con, api = built
    rows = [(f"5:{n}", "RAMI_LEVY", str(n), "", f"סניף {n}") for n in range(8)] + [("7:91", "SHUFERSAL", "91", "יש חסד", "השומר")]
    for row in rows:
        con.execute("insert into stores(key, chain, store_id, sub_chain, name, city) values (?,?,?,?,?,'עיר גדולה')", row)
    con.commit()
    api._local.con = None
    from yam.api import pick_stores
    got = [r["key"] for r in pick_stores(api.con(), city="עיר גדולה", limit=3, online=False)]
    assert len(got) == 3 and "7:91" in got


def test_plain_milk_before_variants(built):
    """"חלב" = חלב רגיל (שקית/קרטון) קודם, לא חלב מועשר בחלבון או חלב עיזים; כשמבקשים "חלב עיזים" — הוא קודם."""
    con, api = built
    store = con.execute("select id from stores where chain = 'SHUFERSAL' limit 1").fetchone()[0]
    db.save_prices(con, db.ItemCache(con, "SHUFERSAL"), store, [
        {"code": "7290000000101", "name": "חלב מועשר בחלבון 1 ליטר", "price": 13.3},
        {"code": "7290000000102", "name": "חלב עיזים 4% 1 ליטר", "price": 16.2},
        {"code": "7290000000103", "name": "חלב 3% מהדרין שקית 1 ל", "price": 6.41},
        {"code": "7290000000104", "name": "חלבה מיקס פינוקיות 20*10ג", "price": 11.9},
        {"code": "7290000000105", "name": "חלב עזים קרטון 1ל", "price": 18.2},
        {"code": "7290000000106", "name": "חלב 3% 2ל", "price": 14.7},
        {"code": "7290000000107", "name": "חלב להקצפה לקפה 2% 800מל", "price": 8.0}], full=False)
    con.commit()
    api._local.con = None
    from yam.api import candidates
    got = candidates(api.con(), "חלב", k=20, stores=[store])
    assert all(got.index("7290000000103") < got.index(x) for x in ("7290000000101", "7290000000102", "7290000000104", "7290000000105", "7290000000106", "7290000000107"))
    assert candidates(api.con(), "חלב עיזים", k=5, stores=[store])[0] == "7290000000102"


def test_full_run_quiet_chain_not_in_summary(tmp_path, monkeypatch):
    """סופר קופיקס בלי קובץ טרי לא נכנסת לסיכום היומי ולא מקבלת התראה נפרדת; רשת אחרת בלי קובץ — כן."""
    from yam import run, scrape
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setattr(scrape, "download", lambda *a, **k: (0, []))
    monkeypatch.setattr(scrape, "cleanup", lambda *a: None)
    monkeypatch.setattr(run.geo, "geocode_cities", lambda *a, **k: 0)
    monkeypatch.setattr(run.logos, "refresh", lambda *a, **k: 0)
    monkeypatch.setattr(run.C, "enabled_chains", lambda cfg, known=None: ["COFIX", "NETIV_HASED"])
    msgs = []
    for _ in range(run.FAIL_DAYS):  # גם ביום ה-FAIL_DAYS, שבו נשלחת ההתראה הנפרדת
        r = run.Runner("full")
        r.supa = FakeSupa()
        r.run()
        msgs += [str(m) for m in r.supa.rows.get("client_errors", [])]
    assert any("1 מתוך 2" in m and "נתיב החסד" in m for m in msgs), msgs
    assert any("ימים ברצף" in m for m in msgs), msgs
    assert all("סופר קופיקס" not in m and "COFIX" not in m for m in msgs), msgs
