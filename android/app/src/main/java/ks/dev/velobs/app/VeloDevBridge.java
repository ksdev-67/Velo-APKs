package ks.dev.velobs.app;

import android.app.Activity;
import android.os.Build;
import android.webkit.JavascriptInterface;
import org.json.JSONObject;

/** what the infinity panel (assets/velo-dev/velo-dev.js) can ask the app to do. The page sees this object as "VeloDev". */
public class VeloDevBridge {
    private final Activity act;
    public VeloDevBridge(Activity a) { act = a; }

    @JavascriptInterface
    public String info() {
        try {
            JSONObject o = new JSONObject();
            String key = VeloDev.active(act);
            o.put("active", key);
            o.put("label", VeloDev.label(key));
            o.put("pkg", act.getPackageName());
            o.put("shown", VeloDev.SHOWN_VERSION);
            o.put("base", VeloDev.BASE_VERSION);
            o.put("web", VeloUpdater.webVersion(act));
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("device", Build.MANUFACTURER + " " + Build.MODEL);
            return o.toString();
        } catch (Throwable t) { return "{}"; }
    }

    /** "velomsg" or "velobs": remember it and start the app again with the other one */
    @JavascriptInterface
    public void switchTo(final String key) {
        act.runOnUiThread(new Runnable() { public void run() { VeloDev.setActive(act, key); VeloDev.rebirth(act); } });
    }

    /** start the same app again (after the page cleared its own saved data) */
    @JavascriptInterface
    public void restart() {
        act.runOnUiThread(new Runnable() { public void run() { VeloDev.rebirth(act); } });
    }

    /** drop every update that was saved for this app: it runs the files inside the APK again, then restarts */
    @JavascriptInterface
    public void backToApkFiles() {
        new Thread(new Runnable() {
            public void run() {
                try { VeloUpdater.resetToApk(act); } catch (Throwable ignored) { /* restart anyway */ }
                act.runOnUiThread(new Runnable() { public void run() { VeloDev.rebirth(act); } });
            }
        }).start();
    }
}
