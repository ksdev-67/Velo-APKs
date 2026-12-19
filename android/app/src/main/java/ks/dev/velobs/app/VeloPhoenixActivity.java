package ks.dev.velobs.app;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Process;

/**
 * Lives in its own process (":phoenix"). It starts the app's launch screen and then stops the old main process,
 * so the app comes back in a brand-new process (the usual "process phoenix" way to restart an app).
 */
public class VeloPhoenixActivity extends Activity {
    @SuppressWarnings("deprecation")
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        try {
            Intent in = getIntent();
            Intent next = in.getParcelableExtra("next");
            int pid = in.getIntExtra("pid", -1);
            if (next != null) startActivity(next);
            if (pid > 0) Process.killProcess(pid);
        } catch (Throwable ignored) { /* the person can open the app again */ }
        finish();
        Runtime.getRuntime().exit(0);
    }
}
