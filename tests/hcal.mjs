// 📅 בודק את הלוח העברי של האתר והאפליקציות (js/089-hcal.js) מול hebcal — לוח מוכר ובדוק:
//   תאריך עברי לכל יום 1900–2300, הדף היומי 2020–2060, פרשת השבוע לכל שבת (ארץ ישראל וחו"ל) 1900–2300, חגים עיקריים, וזמני היום (עד דקה).
//   node hcal.mjs
//   hebcal (רישיון GPL) משמש רק כאן בבדיקות — הוא לא נכלל באתר ולא באפליקציה (היה עד נובמבר 2026, והוחלף בקוד שלנו).
import fs from 'node:fs';
import vm from 'node:vm';
import { HDate, Sedra, Location, Zmanim, HebrewCalendar } from '@hebcal/core';
import { DafYomi } from '@hebcal/learning';

const ctx = { window: {}, Math, Date, JSON, console };
vm.runInNewContext(fs.readFileSync(new URL('../shopping-list-site/js/089-hcal.js', import.meta.url), 'utf8'), ctx);
const H = ctx.window.Hcal;
let bad = 0;
const fail = (m) => { if (bad++ < 25) console.error('❌ ' + m); };

// 1) תאריך: כל יום
const start = H.rdOf(new Date(1900, 0, 1)), end = H.rdOf(new Date(2300, 0, 1));
for (let rd = start; rd < end; rd++) {
  const h = H.fromRd(rd), e = new HDate(rd);
  if (h.y !== e.getFullYear() || h.m !== e.getMonth() || h.d !== e.getDate()) fail(`תאריך ${rd}: ${h.d}/${h.m}/${h.y} במקום ${e.getDate()}/${e.getMonth()}/${e.getFullYear()}`);
  else if (H.toRd(h.y, h.m, h.d) !== rd) fail(`toRd ${rd}`);
}
console.log('📆 תאריכים נבדקו');

// 2) פרשה: כל שבת
const PAIRS = [[22, 23], [27, 28], [29, 30], [32, 33], [39, 40], [42, 43], [51, 52]];
for (const il of [true, false]) {
  const cache = {};
  for (let rd = start + ((6 - H.dow(start)) + 7) % 7; rd < end; rd += 7) {
    const hy = H.fromRd(rd).y, s = cache[hy] || (cache[hy] = new Sedra(hy, il)), r = s.lookup(new HDate(rd));
    const want = r.chag ? [] : (Array.isArray(r.num) ? r.num : [r.num]).map((n) => n - 1);
    const got = H.parshaNums(rd, il);
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`פרשה ${il ? 'א"י' : 'חו"ל'} ${new HDate(rd).toString()}: ${got} במקום ${want}`);
  }
}
console.log('📖 פרשות נבדקו');

// 3) חגים וצומות עיקריים (ימים שבהם hebcal מציין חג/צום) — 2000–2100
const map = [[/^Rosh Hashana( \d+| II)?$/, 'ראש השנה'], [/^Tzom Gedaliah/, 'צום גדליה'], [/^Yom Kippur$/, 'יום כיפור'], [/^Sukkot I$/, 'סוכות'], [/^Shmini Atzeret/, 'שמיני עצרת'],
  [/^Chanukah: 1 Candle$/, 'ערב חנוכה'], [/^Chanukah: 3 Candles/, 'חנוכה — יום ב'], [/^Chanukah: 8th Day/, 'זאת חנוכה'], [/^Asara B'Tevet/, 'עשרה בטבת'], [/^Ta'anit Esther/, 'תענית אסתר'], [/^Purim$/, 'פורים'], [/^Pesach I$/, 'פסח'],
  [/^Pesach VII$/, 'שביעי של פסח'], [/^Lag BaOmer/, 'ל"ג בעומר'], [/^Shavuot( I)?$/, 'שבועות'], [/^Tzom Tammuz/, 'צום י"ז בתמוז'], [/^Tish'a B'Av/, 'תשעה באב'],
  [/^Rosh Chodesh/, 'ראש חודש']];
for (const il of [true, false]) {
  for (let y = 5760; y < 5860; y++) {
    for (const ev of HebrewCalendar.calendar({ year: y, isHebrewYear: true, il, noModern: true, noSpecialShabbat: true, noMinorFast: false })) {
      const d = ev.getDesc(), m = map.find(([re]) => re.test(d)); if (!m) continue;
      const rd = ev.getDate().abs(), mine = H.events(rd, il).map((e) => e.he).join(' | ');
      if (!mine.includes(m[1])) fail(`חג ${d} ${ev.getDate().toString()} (${il ? 'א"י' : 'חו"ל'}): אצלנו "${mine}"`);
    }
  }
}
console.log('🕎 חגים נבדקו');

// 3ב) נרות חנוכה: נר N נדלק בערב שבסוף היום הלועזי שבו hebcal כותב "Chanukah: N Candles" — אצלנו זה יום N של חנוכה (שמתחיל באותו ערב).
//     נר א' רק מאור לכ"ה בכסלו (לא בליל כ"ד), ושמונה נרות בדיוק.
for (let y = 5760; y < 5860; y++) {
  let cnt = 0;
  for (const ev of HebrewCalendar.calendar({ year: y, isHebrewYear: true, il: true, noModern: true })) {
    const m = ev.getDesc().match(/^Chanukah: (\d) Candles?$/); if (!m) continue;
    const rd = ev.getDate().abs(), n = +m[1]; cnt++;
    if (H.chanukahDay(rd + 1) !== n) fail(`נר חנוכה ${n} ${ev.getDate().toString()}: אצלנו יום ${H.chanukahDay(rd + 1)} בערב`);
    if (n === 1 && H.chanukahDay(rd) !== 0) fail(`ערב חנוכה ${ev.getDate().toString()} מסומן כבר כיום חנוכה`);
  }
  if (cnt !== 8) fail(`חנוכה ${y}: ${cnt} נרות אצל hebcal`);
}
{ // תשפ"ז: כ"ד כסלו = שישי 4.12.2026 (ערב חנוכה, בערב נר א'), כ"ה = שבת 5.12, זאת חנוכה = שבת 12.12
  const rd = (d) => H.rdOf(new Date(2026, 11, d)), he = (d) => H.events(rd(d), true).map((e) => e.he).join(' | ');
  const exp = { 3: 0, 4: 0, 5: 1, 6: 2, 7: 3, 8: 4, 9: 5, 10: 6, 11: 7, 12: 8, 13: 0 };
  for (const [d, n] of Object.entries(exp)) if (H.chanukahDay(rd(+d)) !== n) fail(`${d}.12.2026: יום חנוכה ${H.chanukahDay(rd(+d))} במקום ${n}`);
  if (/חנוכה/.test(he(3))) fail(`חמישי 3.12.2026 (כ"ג/אור לכ"ד) לא אמור להיות חנוכה: "${he(3)}"`);
  if (!he(4).includes('ערב חנוכה') || /חנוכה — /.test(he(4))) fail(`שישי 4.12.2026 צריך "ערב חנוכה" בלבד: "${he(4)}"`);
  if (!he(5).includes('חנוכה — יום א')) fail(`שבת 5.12.2026 צריך "חנוכה — יום א'": "${he(5)}"`);
  if (!he(12).includes('זאת חנוכה')) fail(`12.12.2026 צריך "זאת חנוכה": "${he(12)}"`);
}
console.log('🕎 נרות חנוכה נבדקו');

// 4) זמנים — עד דקה אחת מ-hebcal (בגובה פני הים)
const pick = ['Jerusalem', 'Tel Aviv', 'Haifa', 'Eilat', 'New York', 'London', 'Los Angeles', 'Paris'];
const keys = { alot: 'alotHaShachar', mish: 'misheyakir', rise: 'sunrise', shma: 'sofZmanShma', tf: 'sofZmanTfilla', shmaMga: 'sofZmanShmaMGA', tfMga: 'sofZmanTfillaMGA',
  chatzot: 'chatzot', mg: 'minchaGedola', mk: 'minchaKetana', plag: 'plagHaMincha', set: 'sunset', tzeit: 'tzeit' };
let worst = 0;
for (const name of pick) {
  const l = Location.lookup(name), c = { lat: l.getLatitude(), lon: l.getLongitude() };
  for (let rd = H.rdOf(new Date(2026, 0, 1)); rd < H.rdOf(new Date(2028, 0, 1)); rd += 3) {
    const d = H.dateOf(rd), z = new Zmanim(new (l.constructor)(c.lat, c.lon, false, l.getTzid()), d, false), mine = H.zmanim(rd, c);
    for (const [k, f] of Object.entries(keys)) {
      const a = mine[k], b = z[f](); if (!a || !b || isNaN(b)) continue;
      const diff = Math.abs(a - b) / 6e4; worst = Math.max(worst, diff);
      if (diff > 1) fail(`זמן ${k} ${name} ${d.toDateString()}: הפרש ${diff.toFixed(2)} דק'`);
    }
  }
}
// 5) הדף היומי — כל יום 2020–2060 (מסכת ודף)
for (let rd = H.rdOf(new Date(2020, 0, 5)); rd < H.rdOf(new Date(2060, 0, 1)); rd++) {
  const d = H.dateOf(rd), mine = H.daf(d), w = new DafYomi(d), m = mine.match(/^(.*) דף (\S+)$/);
  const want = w.render('he-x-NoNikud').replace(/ דף [^ ]+$/, '').replace('מדות', 'מידות');
  if (!m || m[1] !== want || m[2].replace(/[״׳]/g, '') !== H.gem(w.getBlatt()).replace(/[״׳]/g, '')) fail(`דף יומי ${d.toDateString()}: ${mine} במקום ${want} ${w.getBlatt()}`);
}
console.log('📚 הדף היומי נבדק');
console.log(`☀️ זמנים נבדקו (ההפרש הגדול ביותר: ${(worst * 60).toFixed(0)} שניות)`);
if (bad) { console.error(`❌ ${bad} טעויות`); process.exit(1); }
console.log('✅ הלוח העברי תקין');
