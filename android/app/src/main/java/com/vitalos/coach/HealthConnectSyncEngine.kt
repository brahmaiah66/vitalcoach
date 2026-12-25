package com.vitalos.coach

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit
import kotlin.reflect.KClass

data class SyncOutcome(
    val ok: Boolean,
    val message: String,
    val daysUpserted: Int = 0,
    val workoutsInserted: Int = 0,
    val sleepCount: Int = 0,
    val rhrCount: Int = 0,
    val hrvCount: Int = 0,
    val lastSyncTime: String = ""
)

object HealthConnectSyncEngine {

    val REQUIRED_PERMISSIONS: Set<String> = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
        HealthPermission.getReadPermission(WeightRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class)
    )

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    fun getAvailabilityStatus(context: Context): Int {
        return try {
            HealthConnectClient.getSdkStatus(context)
        } catch (_: Throwable) {
            HealthConnectClient.SDK_UNAVAILABLE
        }
    }

    suspend fun getGrantedPermissions(context: Context): Set<String> {
        return try {
            val status = getAvailabilityStatus(context)
            if (status != HealthConnectClient.SDK_AVAILABLE) return emptySet()
            val client = HealthConnectClient.getOrCreate(context)
            client.permissionController.getGrantedPermissions()
        } catch (_: Throwable) {
            emptySet()
        }
    }

    suspend fun syncNow(context: Context): SyncOutcome {
        val store = SyncConfigStore(context)
        val config = store.load()
        val nowLabel = ZonedDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"))

        if (config.cloudEdgeBase.isBlank()) {
            val msg = "Enter your VitalOS Cloud Edge Base URL first."
            store.recordSyncOutcome(nowLabel, msg)
            return SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
        }
        if (config.ingestApiKey.isBlank()) {
            val msg = "Enter your INGEST_API_KEY in Watch Sync settings first."
            store.recordSyncOutcome(nowLabel, msg)
            return SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
        }
        if (getAvailabilityStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            val msg = "Health Connect is not available on this device."
            store.recordSyncOutcome(nowLabel, msg)
            return SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
        }

        val client = try {
            HealthConnectClient.getOrCreate(context)
        } catch (t: Throwable) {
            val msg = "Health Connect error: ${t.message ?: "unavailable"}"
            store.recordSyncOutcome(nowLabel, msg)
            return SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
        }
        val granted = try {
            client.permissionController.getGrantedPermissions()
        } catch (t: Throwable) {
            val msg = "Could not check Health Connect permissions: ${t.message ?: "error"}"
            store.recordSyncOutcome(nowLabel, msg)
            return SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
        }
        if (granted.intersect(REQUIRED_PERMISSIONS).isEmpty()) {
            val msg = "No Health Connect permissions granted yet. Tap Grant Access first."
            store.recordSyncOutcome(nowLabel, msg)
            return SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
        }

        val zone = ZoneId.systemDefault()
        val startDate = LocalDate.now(zone)
            .minusDays((config.daysBack - 1).coerceAtLeast(0).toLong())
        val endInstant = Instant.now()
        val startInstant = startDate.atStartOfDay(zone).toInstant()

        val timeRange = TimeRangeFilter.between(startInstant, endInstant)
        val localEndDayExclusive = LocalDate.now(zone).plusDays(1).atStartOfDay()
        val localTimeRange = TimeRangeFilter.between(startDate.atStartOfDay(), localEndDayExclusive)
        val recordsJson = JSONArray()

        val canReadSteps = granted.contains(HealthPermission.getReadPermission(StepsRecord::class))
        val canReadCalories = granted.contains(HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class))

        val aggregateMetrics = mutableSetOf<AggregateMetric<*>>()
        if (canReadSteps) aggregateMetrics.add(StepsRecord.COUNT_TOTAL)
        if (canReadCalories) aggregateMetrics.add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)

        var gotAggregatedSteps = false
        var gotAggregatedCal = false

        if (aggregateMetrics.isNotEmpty()) {
            val buckets = client.aggregateGroupByPeriod(
                AggregateGroupByPeriodRequest(
                    metrics = aggregateMetrics,
                    timeRangeFilter = localTimeRange,
                    timeRangeSlicer = Period.ofDays(1)
                )
            )
            for (bucket in buckets) {
                val bucketDate = bucket.startTime.toLocalDate().toString()
                val stepsCount = bucket.result[StepsRecord.COUNT_TOTAL]
                if (stepsCount != null && stepsCount >= 0L) {
                    gotAggregatedSteps = true
                    recordsJson.put(JSONObject().apply {
                        put("recordType", "StepsRecord")
                        put("date", bucketDate)
                        put("aggregated", true)
                        put("count", stepsCount)
                    })
                }
                val activeEnergy = bucket.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]
                if (activeEnergy != null && activeEnergy.inKilocalories >= 0.0) {
                    gotAggregatedCal = true
                    recordsJson.put(JSONObject().apply {
                        put("recordType", "ActiveCaloriesBurnedRecord")
                        put("date", bucketDate)
                        put("aggregated", true)
                        put("energy", JSONObject().put("inKilocalories", activeEnergy.inKilocalories))
                    })
                }
            }
        }

        if (canReadSteps && !gotAggregatedSteps) {
            readAllRecords(client, StepsRecord::class, timeRange).forEach { r ->
                recordsJson.put(JSONObject().apply {
                    put("recordType", "StepsRecord")
                    put("date", localDateFor(r.startTime, r.startZoneOffset, zone))
                    put("startTime", r.startTime.toString())
                    put("endTime", r.endTime.toString())
                    put("count", r.count)
                })
            }
        }

        if (canReadCalories && !gotAggregatedCal) {
            readAllRecords(client, ActiveCaloriesBurnedRecord::class, timeRange).forEach { r ->
                recordsJson.put(JSONObject().apply {
                    put("recordType", "ActiveCaloriesBurnedRecord")
                    put("date", localDateFor(r.startTime, r.startZoneOffset, zone))
                    put("startTime", r.startTime.toString())
                    put("endTime", r.endTime.toString())
                    put("energy", JSONObject().put("inKilocalories", r.energy.inKilocalories))
                })
            }
        }

        var sleepSyncedCount = 0
        var rhrSyncedCount = 0
        var hrvSyncedCount = 0
        var exerciseSyncedCount = 0

        if (granted.contains(HealthPermission.getReadPermission(SleepSessionRecord::class))) {
            // Look back 18h before startInstant so overnight sleep starting the evening prior is always caught even when daysBack=1
            val sleepRange = TimeRangeFilter.between(startInstant.minus(Duration.ofHours(18)), endInstant)
            val minTargetDate = startDate.toString()
            readAllRecords(client, SleepSessionRecord::class, sleepRange).forEach { r ->
                val sleep = computeSleepBreakdown(r)
                val wakeDate = localDateFor(r.endTime, r.endZoneOffset, zone)
                if (sleep.totalMinutes > 0 && wakeDate >= minTargetDate) {
                    sleepSyncedCount++
                    recordsJson.put(JSONObject().apply {
                        put("recordType", "SleepSessionRecord")
                        put("date", wakeDate)
                        put("startTime", r.startTime.toString())
                        put("endTime", r.endTime.toString())
                        put("sleep_minutes", sleep.totalMinutes)
                        if (sleep.hasStages) {
                            put("deep_minutes", sleep.deepMinutes)
                            put("rem_minutes", sleep.remMinutes)
                            put("light_minutes", sleep.lightMinutes)
                            put("awake_minutes", sleep.awakeMinutes)
                        }
                    })
                }
            }
        }

        if (granted.contains(HealthPermission.getReadPermission(RestingHeartRateRecord::class))) {
            readAllRecords(client, RestingHeartRateRecord::class, timeRange).forEach { r ->
                rhrSyncedCount++
                recordsJson.put(JSONObject().apply {
                    put("recordType", "RestingHeartRateRecord")
                    put("date", localDateFor(r.time, r.zoneOffset, zone))
                    put("time", r.time.toString())
                    put("beatsPerMinute", r.beatsPerMinute)
                })
            }
        }

        if (granted.contains(HealthPermission.getReadPermission(HeartRateRecord::class))) {
            readAllRecords(client, HeartRateRecord::class, timeRange).forEach { r ->
                val samplesArr = JSONArray()
                r.samples.forEach { sample ->
                    samplesArr.put(JSONObject().put("beatsPerMinute", sample.beatsPerMinute))
                }
                if (samplesArr.length() > 0) {
                    recordsJson.put(JSONObject().apply {
                        put("recordType", "HeartRateRecord")
                        put("date", localDateFor(r.startTime, r.startZoneOffset, zone))
                        put("startTime", r.startTime.toString())
                        put("samples", samplesArr)
                    })
                }
            }
        }

        if (granted.contains(HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class))) {
            readAllRecords(client, HeartRateVariabilityRmssdRecord::class, timeRange).forEach { r ->
                hrvSyncedCount++
                recordsJson.put(JSONObject().apply {
                    put("recordType", "HeartRateVariabilityRmssdRecord")
                    put("date", localDateFor(r.time, r.zoneOffset, zone))
                    put("time", r.time.toString())
                    put("heartRateVariabilityMillis", r.heartRateVariabilityMillis)
                })
            }
        }

        if (granted.contains(HealthPermission.getReadPermission(WeightRecord::class))) {
            readAllRecords(client, WeightRecord::class, timeRange).forEach { r ->
                recordsJson.put(JSONObject().apply {
                    put("recordType", "WeightRecord")
                    put("date", localDateFor(r.time, r.zoneOffset, zone))
                    put("time", r.time.toString())
                    put("weight", JSONObject().put("inKilograms", r.weight.inKilograms))
                })
            }
        }

        if (granted.contains(HealthPermission.getReadPermission(ExerciseSessionRecord::class))) {
            val sessionAggMetrics = mutableSetOf<AggregateMetric<*>>()
            if (canReadCalories) sessionAggMetrics.add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
            if (granted.contains(HealthPermission.getReadPermission(HeartRateRecord::class))) {
                sessionAggMetrics.add(HeartRateRecord.BPM_AVG)
            }

            readAllRecords(client, ExerciseSessionRecord::class, timeRange).forEach { r ->
                val mins = Duration.between(r.startTime, r.endTime).toMinutes().toInt()
                if (mins > 0) {
                    exerciseSyncedCount++
                    var sessionKcal: Double? = null
                    var sessionAvgHr: Long? = null
                    if (sessionAggMetrics.isNotEmpty()) {
                        runCatching {
                            val agg = client.aggregate(
                                AggregateRequest(
                                    metrics = sessionAggMetrics,
                                    timeRangeFilter = TimeRangeFilter.between(r.startTime, r.endTime)
                                )
                            )
                            val kcal = agg[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories
                            if (kcal != null && kcal > 0.0) sessionKcal = kcal
                            val bpm = agg[HeartRateRecord.BPM_AVG]
                            if (bpm != null && bpm > 0L) sessionAvgHr = bpm
                        }
                    }

                    recordsJson.put(JSONObject().apply {
                        put("recordType", "ExerciseSessionRecord")
                        put("date", localDateFor(r.startTime, r.startZoneOffset, zone))
                        put("startTime", r.startTime.toString())
                        put("endTime", r.endTime.toString())
                        put("title", r.title ?: mapExerciseType(r.exerciseType))
                        put("durationMinutes", mins)
                        sessionKcal?.let { put("energy", JSONObject().put("inKilocalories", it)) }
                        sessionAvgHr?.let { put("avgHeartRate", it) }
                    })
                }
            }
        }

        if (recordsJson.length() == 0) {
            val msg = "No watch records found in Health Connect for the last ${config.daysBack} day(s)."
            store.recordSyncOutcome(nowLabel, msg)
            return SyncOutcome(ok = true, message = msg, lastSyncTime = nowLabel)
        }

        val endpoint = EndpointRouter.healthIngestUrl(config.cloudEdgeBase)
        val payload = JSONObject().put("records", recordsJson).toString()

        return try {
            val req = Request.Builder()
                .url(endpoint)
                .addHeader("Authorization", "Bearer ${config.ingestApiKey}")
                .addHeader("Content-Type", "application/json")
                .post(payload.toRequestBody("application/json; charset=utf-8".toMediaType()))
                .build()

            httpClient.newCall(req).execute().use { resp ->
                val bodyText = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val errDetail = runCatching {
                        JSONObject(bodyText).optString("error", bodyText)
                    }.getOrDefault(bodyText)
                    val msg = "HTTP ${resp.code}: $errDetail"
                    store.recordSyncOutcome(nowLabel, msg)
                    SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
                } else {
                    val json = JSONObject(bodyText)
                    val days = json.optInt("daysUpserted", 0)
                    val workouts = json.optInt("workoutsInserted", 0)
                    val msg = "Synced $days day(s) & $workouts workout(s) (sleep=$sleepSyncedCount, rhr=$rhrSyncedCount, hrv=$hrvSyncedCount, workouts=$exerciseSyncedCount)."
                    store.recordSyncOutcome(nowLabel, msg)
                    SyncOutcome(
                        ok = true,
                        message = msg,
                        daysUpserted = days,
                        workoutsInserted = workouts,
                        sleepCount = sleepSyncedCount,
                        rhrCount = rhrSyncedCount,
                        hrvCount = hrvSyncedCount,
                        lastSyncTime = nowLabel
                    )
                }
            }
        } catch (e: Exception) {
            val msg = "Network error: ${e.message ?: "Unable to reach $endpoint"}"
            store.recordSyncOutcome(nowLabel, msg)
            SyncOutcome(ok = false, message = msg, lastSyncTime = nowLabel)
        }
    }

    private suspend fun <T : Record> readAllRecords(
        client: HealthConnectClient,
        recordType: KClass<T>,
        timeRange: TimeRangeFilter
    ): List<T> {
        val all = mutableListOf<T>()
        var pageToken: String? = null
        do {
            val response = client.readRecords(
                ReadRecordsRequest(
                    recordType = recordType,
                    timeRangeFilter = timeRange,
                    pageSize = 500,
                    pageToken = pageToken
                )
            )
            all.addAll(response.records)
            pageToken = response.pageToken
        } while (pageToken != null)
        return all
    }

    private fun localDateFor(
        instant: Instant,
        offset: ZoneOffset?,
        fallbackZone: ZoneId
    ): String {
        val zoneOrOffset = offset ?: fallbackZone
        return ZonedDateTime.ofInstant(instant, zoneOrOffset).toLocalDate().toString()
    }

    private data class SleepBreakdown(
        val totalMinutes: Int,
        val deepMinutes: Int,
        val remMinutes: Int,
        val lightMinutes: Int,
        val awakeMinutes: Int,
        val hasStages: Boolean
    )

    private fun computeSleepBreakdown(record: SleepSessionRecord): SleepBreakdown {
        if (record.stages.isNotEmpty()) {
            var deepMs = 0L
            var remMs = 0L
            var lightMs = 0L
            var awakeMs = 0L
            var otherAsleepMs = 0L

            for (s in record.stages) {
                val ms = Duration.between(s.startTime, s.endTime).toMillis().coerceAtLeast(0L)
                when (s.stage) {
                    SleepSessionRecord.STAGE_TYPE_DEEP -> deepMs += ms
                    SleepSessionRecord.STAGE_TYPE_REM -> remMs += ms
                    SleepSessionRecord.STAGE_TYPE_LIGHT -> lightMs += ms
                    SleepSessionRecord.STAGE_TYPE_AWAKE,
                    SleepSessionRecord.STAGE_TYPE_OUT_OF_BED -> awakeMs += ms
                    else -> otherAsleepMs += ms
                }
            }

            // Sum milliseconds before converting to minutes so 30s Samsung transitions never truncate away ~15-20m
            val asleepMs = deepMs + remMs + lightMs + otherAsleepMs
            if (asleepMs > 0L) {
                val deepMin = kotlin.math.round(deepMs / 60_000.0).toInt()
                val remMin = kotlin.math.round(remMs / 60_000.0).toInt()
                val lightMin = kotlin.math.round((lightMs + otherAsleepMs) / 60_000.0).toInt()
                val awakeMin = kotlin.math.round(awakeMs / 60_000.0).toInt()
                val totalMin = kotlin.math.round(asleepMs / 60_000.0).toInt()
                return SleepBreakdown(
                    totalMinutes = totalMin,
                    deepMinutes = deepMin,
                    remMinutes = remMin,
                    lightMinutes = lightMin,
                    awakeMinutes = awakeMin,
                    hasStages = (deepMin + remMin + lightMin) > 0
                )
            }
        }
        val fallbackTotal = kotlin.math.round(
            Duration.between(record.startTime, record.endTime).toMillis().coerceAtLeast(0L) / 60_000.0
        ).toInt()
        return SleepBreakdown(fallbackTotal, 0, 0, 0, 0, false)
    }

    private fun mapExerciseType(type: Int): String {
        return when (type) {
            ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "Walking"
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "Running"
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING,
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "Cycling"
            ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
            ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "Weight Training"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER,
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL -> "Swimming"
            ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "Yoga"
            ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "HIIT"
            ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "Rowing"
            ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "Elliptical"
            ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "Hiking"
            else -> "Workout"
        }
    }
}
