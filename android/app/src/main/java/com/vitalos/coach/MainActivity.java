package com.vitalos.coach;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VitalSyncPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        SyncConfig cfg = new SyncConfigStore(this).load();
        if (cfg.getAutoSyncEnabled() && !cfg.getIngestApiKey().isEmpty()) {
            VitalSyncWorker.Companion.schedule(this, true, cfg.getIntervalMinutes());
        }
    }
}
