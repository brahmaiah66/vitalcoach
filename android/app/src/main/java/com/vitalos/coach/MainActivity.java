package com.vitalos.coach;

import android.os.Bundle;
import android.util.Log;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VitalSyncPlugin.class);
        super.onCreate(savedInstanceState);
        try {
            EdgeToEdge.enable(this);
        } catch (Throwable t) {
            Log.w("VitalOS", "EdgeToEdge setup skipped", t);
        }

        try {
            SyncConfig cfg = new SyncConfigStore(this).load();
            if (cfg.getAutoSyncEnabled() && !cfg.getIngestApiKey().isEmpty()) {
                VitalSyncWorker.Companion.schedule(this, true, cfg.getIntervalMinutes());
            }
        } catch (Throwable t) {
            Log.w("VitalOS", "Background sync schedule skipped on boot", t);
        }
    }
}
