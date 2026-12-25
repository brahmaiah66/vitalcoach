package com.vitalos.coach

import android.content.Intent
import android.net.Uri
import android.util.Log
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@CapacitorPlugin(name = "VitalSync")
class VitalSyncPlugin : Plugin() {

    private val pluginScope = CoroutineScope(
        SupervisorJob() + Dispatchers.Main.immediate +
            CoroutineExceptionHandler { _, throwable ->
                Log.e(TAG, "VitalSync coroutine failure", throwable)
            }
    )

    private val permissionContract =
        PermissionController.createRequestPermissionResultContract()

    private fun PluginCall.launchSafely(block: suspend PluginCall.() -> Unit) {
        val call = this
        pluginScope.launch {
            try {
                call.block()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                Log.e(TAG, "VitalSync error", e)
                val ex = e as? Exception ?: Exception(e)
                call.reject(e.message ?: "VitalSync operation failed", null, ex)
            }
        }
    }

    override fun handleOnDestroy() {
        super.handleOnDestroy()
        pluginScope.cancel()
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        call.launchSafely {
            val store = SyncConfigStore(context)
            val cfg = store.load()
            val hcStatus = HealthConnectSyncEngine.getAvailabilityStatus(context)
            val hcAvailable = hcStatus == HealthConnectClient.SDK_AVAILABLE
            val granted = if (hcAvailable) {
                withContext(Dispatchers.IO) {
                    HealthConnectSyncEngine.getGrantedPermissions(context)
                }
            } else {
                emptySet()
            }
            val requiredGranted =
                granted.intersect(HealthConnectSyncEngine.REQUIRED_PERMISSIONS).size

            resolve(JSObject().apply {
                put("cloudEdgeBase", cfg.cloudEdgeBase)
                put("webPortalUrl", cfg.webPortalUrl)
                put("daysBack", cfg.daysBack)
                put("autoSyncEnabled", cfg.autoSyncEnabled)
                put("intervalMinutes", cfg.intervalMinutes.toInt())
                put("hasApiKey", cfg.ingestApiKey.isNotBlank())
                put("lastSyncTime", cfg.lastSyncTime ?: "")
                put("lastSyncStatus", cfg.lastSyncStatus ?: "")
                put("grantedCount", requiredGranted)
                put("totalScopes", HealthConnectSyncEngine.REQUIRED_PERMISSIONS.size)
                put("healthConnectAvailable", hcAvailable)
            })
        }
    }

    @PluginMethod
    fun getLocalConfig(call: PluginCall) {
        val currentBridge = bridge
        if (currentBridge == null) {
            call.reject("Capacitor bridge is not ready.")
            return
        }

        currentBridge.executeOnMainThread {
            try {
                val currentUrl = currentBridge.webView?.url.orEmpty()
                if (
                    currentUrl.isNotBlank() &&
                    !currentUrl.startsWith("https://localhost") &&
                    !currentUrl.startsWith("http://localhost")
                ) {
                    call.reject("Restricted to local app origin.")
                    return@executeOnMainThread
                }
                val cfg = SyncConfigStore(context).load()
                call.resolve(JSObject().apply {
                    put("cloudEdgeBase", cfg.cloudEdgeBase)
                    put("webPortalUrl", cfg.webPortalUrl)
                    put("ingestApiKey", cfg.ingestApiKey)
                    put("daysBack", cfg.daysBack)
                    put("autoSyncEnabled", cfg.autoSyncEnabled)
                    put("intervalMinutes", cfg.intervalMinutes.toInt())
                })
            } catch (t: Throwable) {
                Log.e(TAG, "getLocalConfig failed", t)
                call.reject(t.message ?: "Failed to read local config.")
            }
        }
    }

    @PluginMethod
    fun saveConfig(call: PluginCall) {
        try {
            val store = SyncConfigStore(context)
            val data = call.data
            val cloudEdgeBase = if (data.has("cloudEdgeBase")) call.getString("cloudEdgeBase") else null
            val webPortalUrl = if (data.has("webPortalUrl")) call.getString("webPortalUrl") else null
            val ingestApiKey = if (data.has("ingestApiKey")) call.getString("ingestApiKey") else null
            val daysBack = if (data.has("daysBack")) call.getInt("daysBack") else null
            val autoSyncEnabled = if (data.has("autoSyncEnabled")) call.getBoolean("autoSyncEnabled") else null
            val intervalMinutes = if (data.has("intervalMinutes")) call.getInt("intervalMinutes")?.toLong() else null

            store.saveSettings(
                cloudEdgeBase = cloudEdgeBase,
                webPortalUrl = webPortalUrl,
                ingestApiKey = ingestApiKey,
                daysBack = daysBack,
                autoSyncEnabled = autoSyncEnabled,
                intervalMinutes = intervalMinutes
            )

            val updated = store.load()
            VitalSyncWorker.schedule(
                context,
                enabled = updated.autoSyncEnabled && updated.ingestApiKey.isNotBlank(),
                intervalMinutes = updated.intervalMinutes
            )

            call.resolve(JSObject().apply {
                put("ok", true)
                put("cloudEdgeBase", updated.cloudEdgeBase)
                put("webPortalUrl", updated.webPortalUrl)
                put("hasApiKey", updated.ingestApiKey.isNotBlank())
                put("daysBack", updated.daysBack)
                put("autoSyncEnabled", updated.autoSyncEnabled)
                put("intervalMinutes", updated.intervalMinutes.toInt())
            })
        } catch (t: Throwable) {
            Log.e(TAG, "saveConfig failed", t)
            call.reject(t.message ?: "Failed to save sync configuration.")
        }
    }

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        call.launchSafely {
            val status = HealthConnectSyncEngine.getAvailabilityStatus(context)
            if (status != HealthConnectClient.SDK_AVAILABLE) {
                reject("Health Connect is not installed or needs an update.")
                return@launchSafely
            }

            val granted = withContext(Dispatchers.IO) {
                HealthConnectSyncEngine.getGrantedPermissions(context)
            }
            val total = HealthConnectSyncEngine.REQUIRED_PERMISSIONS.size
            if (granted.containsAll(HealthConnectSyncEngine.REQUIRED_PERMISSIONS)) {
                resolve(JSObject().apply {
                    put("grantedCount", total)
                    put("totalScopes", total)
                })
                return@launchSafely
            }

            val intent = permissionContract.createIntent(
                context,
                HealthConnectSyncEngine.REQUIRED_PERMISSIONS
            )
            try {
                startActivityForResult(this, intent, "handlePermissionResult")
            } catch (e: Exception) {
                reject("Failed to open Health Connect permissions screen.", null, e)
            }
        }
    }

    @ActivityCallback
    private fun handlePermissionResult(call: PluginCall?, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        if (call == null) return
        call.launchSafely {
            val granted = withContext(Dispatchers.IO) {
                HealthConnectSyncEngine.getGrantedPermissions(context)
            }
            val requiredGranted =
                granted.intersect(HealthConnectSyncEngine.REQUIRED_PERMISSIONS).size
            resolve(JSObject().apply {
                put("grantedCount", requiredGranted)
                put("totalScopes", HealthConnectSyncEngine.REQUIRED_PERMISSIONS.size)
            })
        }
    }

    @PluginMethod
    fun openHealthConnectSettings(call: PluginCall) {
        try {
            val intent = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("ok", true))
        } catch (_: Exception) {
            try {
                val playIntent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("market://details?id=com.google.android.apps.healthdata")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(playIntent)
                call.resolve(JSObject().put("ok", true))
            } catch (e: Exception) {
                call.reject("Unable to open Health Connect settings.", null, e)
            }
        }
    }

    @PluginMethod
    fun syncNow(call: PluginCall) {
        call.launchSafely {
            val store = SyncConfigStore(context)
            val cfg = store.load()
            VitalSyncWorker.schedule(
                context,
                enabled = cfg.autoSyncEnabled && cfg.ingestApiKey.isNotBlank(),
                intervalMinutes = cfg.intervalMinutes
            )

            val outcome = withContext(Dispatchers.IO) {
                HealthConnectSyncEngine.syncNow(context)
            }

            resolve(JSObject().apply {
                put("ok", outcome.ok)
                put("message", outcome.message)
                put("daysUpserted", outcome.daysUpserted)
                put("workoutsInserted", outcome.workoutsInserted)
                put("sleepCount", outcome.sleepCount)
                put("rhrCount", outcome.rhrCount)
                put("hrvCount", outcome.hrvCount)
                put("lastSyncTime", outcome.lastSyncTime)
            })
        }
    }

    companion object {
        private const val TAG = "VitalSyncPlugin"
    }
}
