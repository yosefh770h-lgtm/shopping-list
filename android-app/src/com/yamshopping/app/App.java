package com.yamshopping.app;

import android.app.Application;

/**
 * 🐞 2.3: נפתח ראשון בכל פעם שהאפליקציה מתחילה לרוץ — גם כשרק הבדיקה ברקע (CheckJob / Wake) או כפתור בהתראה מעירים אותה,
 * בלי שהמסך נפתח. כך גם קריסה ברקע נרשמת (קודם רק קריסה כשהמסך פתוח), ותקיעות/קריסות של המערכת נאספות פעם אחת בפתיחה.
 */
public class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        Crash.install(this);
    }
}
