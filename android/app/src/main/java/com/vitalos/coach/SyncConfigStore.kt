package com.vitalos.coach

import android.content.Context
import android.content.SharedPreferences

data class SyncConfig(
    val cloudEdgeBase: String,
    val webPortalUrl: String,
    val ingestApiKey: String,
    val daysBack: Int,
    val autoSyncEnabled: Boolean,
    val intervalMinutes: Long,
    val lastSyncTime: String?,
    val lastSyncStatus: String?
)

class SyncConfigStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("vitalos_sync_prefs", Context.MODE_PRIVATE)

    fun load(): SyncConfig {
        return SyncConfig(
            cloudEdgeBase = EndpointRouter.normalizeBaseUrl(prefs.getString(KEY_SERVER_URL, null)),
            webPortalUrl = prefs.getString(KEY_WEB_PORTAL_URL, "")?.trim().orEmpty(),
            ingestApiKey = prefs.getString(KEY_INGEST_KEY, "") ?: "",
            daysBack = prefs.getInt(KEY_DAYS_BACK, 7),
            autoSyncEnabled = prefs.getBoolean(KEY_AUTO_SYNC, true),
            intervalMinutes = prefs.getLong(KEY_INTERVAL_MINS, 30L),
            lastSyncTime = prefs.getString(KEY_LAST_TIME, null),
            lastSyncStatus = prefs.getString(KEY_LAST_STATUS, null)
        )
    }

    fun saveSettings(
        cloudEdgeBase: String? = null,
        webPortalUrl: String? = null,
        ingestApiKey: String? = null,
        daysBack: Int? = null,
        autoSyncEnabled: Boolean? = null,
        intervalMinutes: Long? = null
    ) {
        val current = load()
        val nextCloud = cloudEdgeBase?.trim()?.trimEnd('/')
            ?.ifBlank { EndpointRouter.DEFAULT_CLOUD_FUNCTIONS_BASE }
            ?: current.cloudEdgeBase
        val nextPortal = webPortalUrl?.trim()?.trimEnd('/') ?: current.webPortalUrl
        val nextKey = if (ingestApiKey != null && ingestApiKey.isNotBlank()) {
            ingestApiKey.trim()
        } else {
            current.ingestApiKey
        }
        val nextDays = (daysBack ?: current.daysBack).coerceIn(1, 30)
        val nextAuto = autoSyncEnabled ?: current.autoSyncEnabled
        val nextInterval = (intervalMinutes ?: current.intervalMinutes).coerceAtLeast(15L)

        prefs.edit()
            .putString(KEY_SERVER_URL, nextCloud)
            .putString(KEY_WEB_PORTAL_URL, nextPortal)
            .putString(KEY_INGEST_KEY, nextKey)
            .putInt(KEY_DAYS_BACK, nextDays)
            .putBoolean(KEY_AUTO_SYNC, nextAuto)
            .putLong(KEY_INTERVAL_MINS, nextInterval)
            .apply()
    }

    fun recordSyncOutcome(timestampLabel: String, statusMessage: String) {
        prefs.edit()
            .putString(KEY_LAST_TIME, timestampLabel)
            .putString(KEY_LAST_STATUS, statusMessage)
            .apply()
    }

    companion object {
        private const val KEY_SERVER_URL = "cloud_edge_base"
        private const val KEY_WEB_PORTAL_URL = "web_portal_url"
        private const val KEY_INGEST_KEY = "ingest_api_key"
        private const val KEY_DAYS_BACK = "days_back"
        private const val KEY_AUTO_SYNC = "auto_sync_enabled"
        private const val KEY_INTERVAL_MINS = "interval_minutes"
        private const val KEY_LAST_TIME = "last_sync_time"
        private const val KEY_LAST_STATUS = "last_sync_status"
    }
}
