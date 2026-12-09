package com.yamshopping.app;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

/**
 * 🐞 כשהאפליקציה עצמה נסגרת בגלל תקלה, נתקעת, או כשחלון האתר קורס — נשמר בטלפון תיאור קצר:
 * סוג התקלה, איפה בקוד שלנו, דגם הטלפון וגרסת אנדרואיד. בלי שום תוכן של המשתמש (לא רשימות, לא שם, לא מה שהוקלד).
 * 2.2: האתר שואל YamApp.lastCrash() בפתיחה הבאה ושולח ליומן התקלות בבק אופיס (js/026.js), ואז זה נמחק מהטלפון.
 * 2.3: (א) נרשם גם כשהאפליקציה רצה רק ברקע (App.java). (ב) גם "האפליקציה נתקעה" (ANR) וקריסה בקוד המערכת (native),
 *      מאנדרואיד 11 ומעלה, מתוך הרשימה שהמערכת עצמה שומרת. (ג) אם האפליקציה קורסת כבר בפתיחה והאתר לא מספיק לשלוח —
 *      הבדיקה ברקע (CheckJob) שולחת אחרי 10 דקות (flush). (ד) עד 5 תקלות ממתינות, ולא רק האחרונה.
 */
final class Crash {
    private static final String PREFS = "crash", KEY = "list", OLD_KEY = "last", EXIT_AT = "exit_at", DEV = "dev";
    private static final int MAX = 5;

    private Crash() { }

    /** פעם אחת כשהאפליקציה מתחילה לרוץ: עוטף את הטיפול הרגיל של אנדרואיד בקריסות (שממשיך לעבוד כרגיל אחרי השמירה) */
    static void install(Context c) {
        final Context app = c.getApplicationContext();
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        if (prev instanceof Handler) return;
        Thread.setDefaultUncaughtExceptionHandler(new Handler(app, prev));
        new Thread(() -> exits(app), "yam-exits").start();
    }

    private static final class Handler implements Thread.UncaughtExceptionHandler {
        final Context app;
        final Thread.UncaughtExceptionHandler prev;
        Handler(Context app, Thread.UncaughtExceptionHandler prev) { this.app = app; this.prev = prev; }

        @Override
        public void uncaughtException(Thread t, Throwable e) {
            try {
                Throwable root = e;
                while (root.getCause() != null && root.getCause() != root) root = root.getCause();
                StringBuilder where = new StringBuilder();
                for (StackTraceElement f : root.getStackTrace()) {
                    if (!f.getClassName().startsWith("com.yamshopping")) continue;
                    if (where.length() > 0) where.append(" < ");
                    where.append(f.getClassName().replace("com.yamshopping.app.", "")).append('.').append(f.getMethodName()).append(':').append(f.getLineNumber());
                    if (where.length() > 200) break;
                }
                if (where.length() == 0 && root.getStackTrace().length > 0) where.append(root.getStackTrace()[0].toString());
                save(app, "💥 האפליקציה נסגרה בגלל תקלה: " + root.getClass().getSimpleName() + safeMsg(root.getMessage()), where.toString() + " · thread " + t.getName(), System.currentTimeMillis());
            } catch (Throwable ignored) {
            }
            if (prev != null) prev.uncaughtException(t, e);
        }
    }

    /** 2.3: ההודעה של התקלה בלי מה שעלול להיות מידע של המשתמש — טקסט במירכאות, מספרים ארוכים, כתובות — ועד 120 תווים */
    static String safeMsg(String m) {
        if (m == null || m.trim().isEmpty()) return "";
        m = m.replaceAll("\"[^\"]*\"|'[^']*'", "\"…\"").replaceAll("https?://\\S+", "<url>").replaceAll("\\d{5,}", "<n>").replaceAll("[\\r\\n]+", " ").trim();
        return ": " + (m.length() > 120 ? m.substring(0, 120) + "…" : m);
    }

    /** חלון האתר קרס (בדרך כלל נגמר הזיכרון) — האפליקציה כבר טוענת אותו מחדש, רק רושמים */
    static void rendererGone(Context c, boolean crashed) {
        save(c.getApplicationContext(), crashed ? "💥 חלון האתר קרס ונטען מחדש" : "💥 אנדרואיד סגר את חלון האתר (חסר זיכרון) ונטען מחדש", "onRenderProcessGone", System.currentTimeMillis());
    }

    /**
     * 🧊 2.3: מאנדרואיד 11 המערכת זוכרת למה האפליקציה נסגרה בפעמים הקודמות. לוקחים רק שני סוגים שה-Handler למעלה לא רואה:
     * "האפליקציה לא מגיבה" (ANR) וקריסה בקוד המערכת (native). בפעם הראשונה רק מסמנים מאיפה להתחיל — לא שולחים היסטוריה ישנה.
     */
    static void exits(Context app) {
        if (Build.VERSION.SDK_INT < 30) return;
        try {
            SharedPreferences p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            long seen = p.getLong(EXIT_AT, 0), newest = seen;
            ActivityManager am = (ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) return;
            List<ApplicationExitInfo> list = am.getHistoricalProcessExitReasons(null, 0, 10);
            if (seen == 0) {
                p.edit().putLong(EXIT_AT, System.currentTimeMillis()).apply();
                return;
            }
            for (ApplicationExitInfo x : list) {
                long at = x.getTimestamp();
                if (at <= seen) continue;
                if (at > newest) newest = at;
                int r = x.getReason();
                if (r == ApplicationExitInfo.REASON_ANR) {
                    save(app, "🧊 האפליקציה נתקעה ולא הגיבה (ANR)" + (x.getImportance() <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND ? " — כשהיא הייתה פתוחה" : " — ברקע"),
                            "anr · " + ourFrames(x), at);
                } else if (r == ApplicationExitInfo.REASON_CRASH_NATIVE) {
                    save(app, "💥 האפליקציה נסגרה בגלל תקלה בקוד המערכת (native)", "native-crash · " + clean(x.getDescription()) + " · " + clean(x.getProcessName()), at);
                }
            }
            if (newest > seen) p.edit().putLong(EXIT_AT, newest).apply();
        } catch (Throwable ignored) {
        }
    }

    /** בדוח של ANR — רק שורות מהקוד שלנו בחוט הראשי (main), עד 3. בלי זה — "לא בקוד שלנו" */
    private static String ourFrames(ApplicationExitInfo x) {
        StringBuilder out = new StringBuilder();
        try (InputStream in = x.getTraceInputStream()) {
            if (in == null) return "בלי דוח";
            BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String line;
            boolean main = false;
            int n = 0, read = 0;
            while ((line = br.readLine()) != null && read++ < 4000) {
                if (line.startsWith("\"main\"")) { main = true; continue; }
                if (main && line.trim().isEmpty()) break;
                if (main && line.contains("com.yamshopping.")) {
                    String f = line.trim().replaceFirst("^at ", "").replace("com.yamshopping.app.", "");
                    int paren = f.indexOf('(');
                    int colon = f.lastIndexOf(':');
                    String head = paren > 0 ? f.substring(0, paren) : f;
                    String num = colon > paren && paren > 0 ? f.substring(colon + 1).replace(")", "") : "";
                    if (out.length() > 0) out.append(" < ");
                    out.append(head).append(num.isEmpty() ? "" : ":" + num);
                    if (++n >= 3) break;
                }
            }
        } catch (Throwable ignored) {
        }
        return out.length() == 0 ? "לא בקוד שלנו" : out.toString();
    }

    private static String clean(String s) {
        if (s == null) return "";
        s = s.replaceAll("[\\r\\n]+", " ").trim();
        return s.length() > 120 ? s.substring(0, 120) : s;
    }

    private static synchronized void save(Context app, String msg, String where, long at) {
        try {
            SharedPreferences p = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray a = list(p);
            JSONObject o = new JSONObject();
            o.put("msg", msg.length() > 300 ? msg.substring(0, 300) : msg);
            o.put("where", where.length() > 260 ? where.substring(0, 260) : where);
            o.put("device", (Build.MODEL == null ? "" : Build.MODEL) + " · Android " + Build.VERSION.RELEASE);
            o.put("at", at);
            a.put(o);
            JSONArray keep = new JSONArray();
            for (int i = Math.max(0, a.length() - MAX); i < a.length(); i++) keep.put(a.get(i));
            // commit ולא apply: האפליקציה עומדת להיסגר
            p.edit().putString(KEY, keep.toString()).remove(OLD_KEY).commit();
        } catch (Throwable ignored) {
        }
    }

    private static JSONArray list(SharedPreferences p) {
        JSONArray a;
        try { a = new JSONArray(p.getString(KEY, "[]")); } catch (Exception e) { a = new JSONArray(); }
        // תקלה שנשמרה ב-2.2 ועוד לא נשלחה
        String old = p.getString(OLD_KEY, "");
        if (!old.isEmpty()) {
            try { JSONArray b = new JSONArray(); b.put(new JSONObject(old)); for (int i = 0; i < a.length(); i++) b.put(a.get(i)); a = b; } catch (Exception ignored) { }
        }
        return a;
    }

    /** לאתר: התקלה הממתינה הכי ישנה (JSON) או "" — ומוחק אותה, כדי שתישלח פעם אחת בלבד. האתר שואל שוב עד שמקבל "" */
    static synchronized String take(Context c) {
        try {
            SharedPreferences p = c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray a = list(p);
            if (a.length() == 0) return "";
            String s = a.getJSONObject(0).toString();
            JSONArray rest = new JSONArray();
            for (int i = 1; i < a.length(); i++) rest.put(a.get(i));
            p.edit().putString(KEY, rest.toString()).remove(OLD_KEY).apply();
            return s;
        } catch (Throwable e) {
            return "";
        }
    }

    /** התקלה הממתינה הכי ישנה, בלי למחוק — הבדיקה ברקע שולחת בעצמה רק מה שהאתר לא לקח תוך 10 דקות */
    static synchronized JSONObject peek(Context c) {
        try {
            JSONArray a = list(c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE));
            return a.length() == 0 ? null : a.getJSONObject(0);
        } catch (Throwable e) {
            return null;
        }
    }

    /** מזהה אקראי לדיווחי התקלות בלבד (לא קשור לחשבון ולא לחומרה), כדי לספור "באותה תקלה — כמה מכשירים" */
    static synchronized String dev(Context c) {
        SharedPreferences p = c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String d = p.getString(DEV, "");
        if (d.isEmpty()) { d = UUID.randomUUID().toString(); p.edit().putString(DEV, d).apply(); }
        return d;
    }
}
