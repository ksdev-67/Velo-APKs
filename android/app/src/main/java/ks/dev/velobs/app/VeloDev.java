package ks.dev.velobs.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Process;
import android.webkit.WebView;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Collections;

/**
 * Velo Dev Beta: ONE app that holds both Velo Messenger and Velo Business.
 *  - which one is running is saved in the "velo_dev" preferences (default: Messenger)
 *  - switching saves the choice and restarts the app in a fresh process (clean push setup, clean memory)
 *  - the two apps run from the same web address, so a small script (assets/velo-dev/shim.js) gives each its own
 *    localStorage and IndexedDB; it also draws the round infinity button and its panel (assets/velo-dev/velo-dev.js)
 *  - the update files of each app are kept apart too (see VeloUpdater: folders and preferences carry the app key)
 */
final class VeloDev {
    private VeloDev() { }

    static final String PREFS = "velo_dev";
    /** the version of the web files inside this APK (the real 4.0.0 apps): releases newer than this are updates */
    static final String BASE_VERSION = "4.0.0";
    /** the version the phone shows for this app */
    static final String SHOWN_VERSION = "\u221e";
    static final String MSG = "velomsg";
    static final String BUS = "velobs";

    private static SharedPreferences prefs(Context c) { return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** "velomsg" (Velo Messenger) or "velobs" (Velo Business) */
    static String active(Context c) {
        try { return BUS.equals(prefs(c).getString("active", MSG)) ? BUS : MSG; } catch (Throwable t) { return MSG; }
    }

    static String sub(String key) { return BUS.equals(key) ? "bs" : "msg"; }
    static String label(String key) { return BUS.equals(key) ? "Velo Business" : "Velo Messenger"; }

    static void setActive(Context c, String key) { prefs(c).edit().putString("active", BUS.equals(key) ? BUS : MSG).commit(); }

    // ------------------------------------------------------------------ start the app again in a new process
    static void rebirth(Activity a) {
        try {
            Intent next = a.getPackageManager().getLaunchIntentForPackage(a.getPackageName());
            if (next == null) { a.recreate(); return; }
            next.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            Intent p = new Intent(a, VeloPhoenixActivity.class);
            p.putExtra("next", next);
            p.putExtra("pid", Process.myPid());
            a.startActivity(p);
            a.finish();
            Runtime.getRuntime().exit(0);
        } catch (Throwable t) {
            try { a.recreate(); } catch (Throwable ignored) { /* the person can open the app again */ }
        }
    }

    // ------------------------------------------------------------------ scripts that run first on every page
    static String readAsset(Context c, String name) {
        try {
            InputStream in = c.getAssets().open(name);
            try {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                return out.toString("UTF-8");
            } finally { in.close(); }
        } catch (Throwable t) { return ""; }
    }

    /** true when the phone's WebView can run a script before the page starts (needed to keep the two apps' data apart) */
    static boolean installScripts(Activity a, WebView web) {
        try {
            if (web == null || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return false;
            String key = active(a);
            String js = readAsset(a, "velo-dev/shim.js").replace("__NS__", sub(key) + ":")
                    + "\n" + readAsset(a, "velo-dev/velo-dev.js").replace("__KEY__", key).replace("__LABEL__", label(key)).replace("__PKG__", a.getPackageName())
                            .replace("__SHOWN__", SHOWN_VERSION).replace("__BASE__", BASE_VERSION);
            WebViewCompat.addDocumentStartJavaScript(web, js, Collections.singleton("http://localhost"));
            return true;
        } catch (Throwable t) { return false; }
    }
}
