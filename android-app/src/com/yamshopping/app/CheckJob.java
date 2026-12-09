package com.yamshopping.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * בדיקה ברקע, כל רבע שעה (גם כשהאפליקציה סגורה), ומה שחדש מגיע כהתראה בטלפון:
 * 0. תשובות מצוות האתר בצ'אט (Inbox) — כהתראת שיחה, עם "השב" ו"סימון כנקרא". מגיע גם כש"התראות ברקע" כבויות.
 *    הודעות שנשלחות מהבק אופיס ← 📲 התראה לטלפון (Notices) — מ-2.3 רק כש"התראות ברקע" פועלות.
 * 1. גרסה חדשה לאפליקציה — לחיצה פותחת את העדכון בתוך האפליקציה. מגיע תמיד, גם כש"התראות ברקע" כבויות,
 *    ורק גרסה ששוחררה לחשבון הזה (בבק אופיס ← 🚀 שחרור גרסה).
 * 2. "מה חדש באתר" — מה שמפרסמים בבק אופיס ← 📢 פרסום עדכון. מגיע לכל מי שהתקין, גם בלי חשבון.
 * 3. ערב שבת — ביום שישי בבוקר, תזכורת לבדוק את הרשימה.
 * לא שולחים התראות בשבת (שעון ישראל). מ-2.2 — גם בלילה כן.
 */
public class CheckJob extends JobService {
    static final int JOB_ID = 67, OLD_JOB_ID = 66;
    static final String PREFS = "yam_bg";
    static final String SITE = "https://www.yamshopping.com";
    static final String SB_URL = "https://ygyfodxfbebnkwdcbjrp.supabase.co";
    // מפתח ציבורי (publishable) — אותו מפתח שנמצא באתר עצמו
    static final String SB_KEY = "sb_publishable_ePRvA2OrDbBN3tbjbD3p-w_8maEwTCK";

    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        // 1.3–1.7: בדיקה כל 3 שעות. מ-1.8 כל רבע שעה (הכי מהר שאנדרואיד מאפשר), בשביל הודעות מהצוות
        if (js.getPendingJob(OLD_JOB_ID) != null) js.cancel(OLD_JOB_ID);
        if (js.getPendingJob(JOB_ID) != null) return;
        JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(c, CheckJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L, 5 * 60 * 1000L)
                .setPersisted(true)
                .build();
        try {
            js.schedule(job);
        } catch (Exception ignored) {
        }
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    static boolean enabled(Context c) {
        return prefs(c).getBoolean("on", true);
    }

    /**
     * 🔋 2.2: הבדיקה מתעוררת משני מקומות (JobScheduler ו-Wake) — רק אחד מהם בודק בכל פעם.
     * true — לא בדקו ב-12 הדקות האחרונות, ועכשיו זה סומן כבדיקה הנוכחית
     */
    static synchronized boolean claim(Context c) {
        SharedPreferences p = prefs(c);
        long t = System.currentTimeMillis(), last = p.getLong("run_at", 0);
        if (t - last < 12 * 60 * 1000L && t >= last) return false;
        p.edit().putLong("run_at", t).commit();
        return true;
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        Wake.arm(getApplicationContext()); // 🔋 2.2: שהגיבוי יישאר דרוך
        if (!claim(getApplicationContext())) return false;
        new Thread(() -> {
            try {
                run(getApplicationContext());
            } catch (Exception ignored) {
            }
            jobFinished(params, false);
        }, "yam-check").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    static Calendar il() {
        return Calendar.getInstance(TimeZone.getTimeZone("Asia/Jerusalem"));
    }

    /** שבת (מיום שישי 15:00 עד מוצאי שבת) — לא מתריעים. מ-2.2 בכל שאר שעות היממה, גם בלילה (בקשת הבעלים) */
    static boolean quiet(Calendar now) {
        int d = now.get(Calendar.DAY_OF_WEEK), h = now.get(Calendar.HOUR_OF_DAY);
        if (d == Calendar.SATURDAY && h < 21) return true;
        return d == Calendar.FRIDAY && h >= 15;
    }

    static void run(Context c) throws Exception {
        Calendar now = il();
        if (quiet(now)) return;
        // 🐞 2.3: תקלה שהאתר לא לקח תוך 10 דקות (למשל האפליקציה קורסת כבר בפתיחה) — נשלחת מכאן. גם בלי הרשאת התראות
        sendCrashes(c);
        if (!Notifier.allowed(c)) return;
        SharedPreferences p = prefs(c);
        // תשובות מהצוות בצ'אט — בכל בדיקה (כל רבע שעה). רק בטלפון שמחובר לחשבון (האתר הצמיד אותו). זו תשובה לפנייה של המשתמש
        if (p.getBoolean("inbox", false)) Inbox.check(c);
        // 🔴 המספר על אייקון האפליקציה
        Badge.refresh(c);
        long t = System.currentTimeMillis();
        // גרסה חדשה לאפליקציה — תמיד, גם למי שכיבה "התראות ברקע" (מ-1.9). פעם בשלוש שעות בערך, והתראה אחת לכל גרסה
        long lastVer = p.getLong("ver_at", 0);
        if (t - lastVer > 170 * 60 * 1000L || t < lastVer) {
            p.edit().putLong("ver_at", t).apply();
            checkVersion(c, p);
        }
        // 📲 הודעות שצוות האתר שולח מהבק אופיס (לכל מי שהתקין, גם בלי חשבון). 2.3: מי שכיבה "התראות ברקע"
        // מקבל ברקע רק הודעות שסומנו "⚠️ חשובה" (הודעות שירות). כל השאר — רק כשההתראות ברקע פועלות
        if (!enabled(c)) { Notices.check(c, true); return; }
        Notices.check(c, false);
        // "מה חדש באתר" — פעם בשלוש שעות בערך
        long last = p.getLong("slow_at", 0);
        if (t - last > 170 * 60 * 1000L || t < last) {
            p.edit().putLong("slow_at", t).apply();
            checkNews(c, p);
        }
        shabbat(c, p, now);
        // 🔔 2.2: מעקב מבצעים (אם הוגדר באתר) — פעם בשעה
        Deals.check(c);
    }

    static void checkVersion(Context c, SharedPreferences p) {
        try {
            // מה מגיע לטלפון הזה — הגרסה הכללית, או מה ששוחרר בבק אופיס לחשבון שלו (Release)
            Release.Info r = Release.best(c);
            if (r == null || r.version.equals(p.getString("ver_told", ""))) return;
            Notifier.showUrl(c, Notifier.CH_UPDATES, 6601, "🔄 גרסה חדשה לאפליקציה (" + r.version + ")",
                    (r.notes.isEmpty() ? "" : r.notes + "\n") + "לוחצים כאן לעדכון בתוך האפליקציה", SITE + "/?appupdate=1&nid=" + Uri.encode("apk-" + r.version));
            p.edit().putString("ver_told", r.version).apply();
        } catch (Exception ignored) {
        }
    }

    /** 🐞 2.3: שולח ליומן התקלות (log_client_error) עד 3 תקלות שממתינות בטלפון יותר מ-10 דקות. בלי חשבון, בלי תוכן של המשתמש */
    static void sendCrashes(Context c) {
        try {
            for (int i = 0; i < 3; i++) {
                JSONObject o = Crash.peek(c);
                if (o == null || System.currentTimeMillis() - o.optLong("at", 0) < 10 * 60 * 1000L) return;
                String ver = "";
                try { ver = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName; } catch (Exception ignored) { }
                String when = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT).format(new Date(o.optLong("at", 0)));
                JSONObject body = new JSONObject()
                        .put("p_msg", o.optString("msg", "💥 האפליקציה נסגרה בגלל תקלה"))
                        .put("p_src", "native · " + o.optString("where", "") + " · " + when + " · נשלח ברקע")
                        .put("p_ua", "YamShoppingApp/" + ver + " (Android " + android.os.Build.VERSION.RELEASE + ")")
                        .put("p_ver", "")
                        .put("p_app", ver == null ? "" : ver)
                        .put("p_device", o.optString("device", ""))
                        .put("p_dev", Crash.dev(c));
                post(SB_URL + "/rest/v1/rpc/log_client_error", body.toString());
                Crash.take(c); // נמחק מהטלפון רק אחרי שהשרת קיבל
            }
        } catch (Exception ignored) {
        }
    }

    static void checkNews(Context c, SharedPreferences p) {
        try {
            String seen = p.getString("news_seen", "");
            String nowIso = iso(new Date());
            // בפעם הראשונה לא שולחים את כל מה שפורסם בעבר — רק מה שיתפרסם מעכשיו
            if (seen.isEmpty()) { p.edit().putString("news_seen", nowIso).apply(); return; }
            JSONArray a = new JSONArray(post(SB_URL + "/rest/v1/rpc/updates_public", "{}"));
            String newest = seen;
            int shown = 0;
            for (int i = 0; i < a.length(); i++) {
                JSONObject u = a.getJSONObject(i);
                String at = u.optString("created_at", "");
                if (at.compareTo(seen) <= 0) continue;
                if (at.compareTo(newest) > 0) newest = at;
                if (shown++ >= 2) continue;
                Notifier.showUrl(c, Notifier.CH_UPDATES, 6610 + i, "🆕 " + u.optString("title", "מה חדש"), u.optString("body", ""), SITE + "/?whatsnew=1");
            }
            if (!newest.equals(seen)) p.edit().putString("news_seen", newest).apply();
        } catch (Exception ignored) {
        }
    }

    static void shabbat(Context c, SharedPreferences p, Calendar now) {
        if (!p.getBoolean("shabbat", true)) return;
        if (now.get(Calendar.DAY_OF_WEEK) != Calendar.FRIDAY) return;
        int h = now.get(Calendar.HOUR_OF_DAY);
        if (h < 8 || h >= 14) return;
        String day = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(now.getTime());
        if (day.equals(p.getString("shb_told", ""))) return;
        Notifier.showUrl(c, Notifier.CH_GENERAL, 6620, "🕯️ ערב שבת קודש", "כדאי לבדוק את רשימת הקניות לשבת — מה עוד חסר?", SITE + "/?tab=list", "shb45:" + day);
        p.edit().putString("shb_told", day).apply();
    }

    static String iso(Date d) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(d);
    }

    static boolean newer(String a, String b) {
        String[] x = a.split("\\."), y = (b == null ? "0" : b).split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? num(x[i]) : 0, q = i < y.length ? num(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }

    static int num(String s) {
        try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; }
    }

    static String get(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(20000);
        con.setRequestProperty("Cache-Control", "no-cache");
        return read(con);
    }

    static String post(String url, String body) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(20000);
        con.setRequestMethod("POST");
        con.setDoOutput(true);
        con.setRequestProperty("apikey", SB_KEY);
        con.setRequestProperty("Content-Type", "application/json");
        try (OutputStream o = con.getOutputStream()) {
            o.write(body.getBytes(StandardCharsets.UTF_8));
        }
        return read(con);
    }

    static String read(HttpURLConnection con) throws Exception {
        try {
            int code = con.getResponseCode();
            if (code == 204) return ""; // פעולה בלי תשובה (למשל log_client_error)
            if (code != 200) throw new Exception("http_" + code);
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0 && b.size() < 512 * 1024) b.write(buf, 0, n);
                return b.toString("UTF-8");
            }
        } finally {
            con.disconnect();
        }
    }
}
