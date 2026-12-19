"use client";

import { Capacitor } from "@capacitor/core";
import {
  Health,
  type AggregatedSample,
  type HealthDataType,
  type HealthSample,
  type Workout,
} from "@capgo/capacitor-health";

const READ_SCOPES: HealthDataType[] = [
  "steps",
  "calories",
  "sleep",
  "restingHeartRate",
  "heartRate",
  "heartRateVariability",
  "weight",
  "workouts",
];

export const NATIVE_INGEST_TOKEN_KEY = "vitalos_native_ingest_token";

export interface NativeSyncSummary {
  ok: boolean;
  daysSynced: number;
  workoutsSynced: number;
  message: string;
  authorizedScopes: HealthDataType[];
}

export function isNativeAndroidApp(): boolean {
  return (
    typeof window !== "undefined" &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android"
  );
}

export async function getHealthConnectStatus() {
  if (!isNativeAndroidApp()) {
    return {
      isNative: false,
      available: false,
      authorizedScopes: [] as HealthDataType[],
      reason: "Running in web browser",
    };
  }

  try {
    const availability = await Health.isAvailable();
    if (!availability.available) {
      return {
        isNative: true,
        available: false,
        authorizedScopes: [] as HealthDataType[],
        reason: availability.reason ?? "Health Connect is not available",
      };
    }

    const auth = await Health.checkAuthorization({
      read: READ_SCOPES,
      write: [],
    });

    return {
      isNative: true,
      available: true,
      authorizedScopes: auth.readAuthorized,
      reason: undefined,
    };
  } catch (err) {
    return {
      isNative: true,
      available: false,
      authorizedScopes: [] as HealthDataType[],
      reason: err instanceof Error ? err.message : "Health Connect check failed",
    };
  }
}

export async function openNativeHealthConnectSettings(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  await Health.openHealthConnectSettings();
}

function isoDateKey(isoTimestamp: string): string {
  return isoTimestamp.slice(0, 10);
}

function computeSleepMinutes(samples: HealthSample[]): Map<string, number> {
  const byDay = new Map<string, number>();

  for (const sample of samples) {
    if (sample.sleepState === "awake" || sample.sleepState === "inBed") {
      continue;
    }

    let mins = 0;
    if (sample.stages && sample.stages.length > 0) {
      for (const stage of sample.stages) {
        if (stage.stage !== "awake" && stage.stage !== "inBed") {
          mins += stage.durationMinutes;
        }
      }
    } else if (sample.value > 0) {
      mins = sample.value;
    } else {
      const start = Date.parse(sample.startDate);
      const end = Date.parse(sample.endDate);
      if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
        mins = Math.round((end - start) / 60000);
      }
    }

    if (mins > 0) {
      const date = isoDateKey(sample.endDate || sample.startDate);
      byDay.set(date, (byDay.get(date) ?? 0) + Math.round(mins));
    }
  }

  return byDay;
}

function mapAggregatedByDate(samples: AggregatedSample[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const sample of samples) {
    if (Number.isFinite(sample.value) && sample.value > 0) {
      const date = isoDateKey(sample.startDate);
      map.set(date, sample.value);
    }
  }
  return map;
}

export async function syncHealthConnectToBackend(
  ingestToken: string,
  daysBack = 7
): Promise<NativeSyncSummary> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      daysSynced: 0,
      workoutsSynced: 0,
      message: "Direct Health Connect sync is only available inside the VitalOS Android app.",
      authorizedScopes: [],
    };
  }

  const trimmedToken = ingestToken.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      daysSynced: 0,
      workoutsSynced: 0,
      message: "Enter your INGEST_API_KEY once below to authorize syncing to VitalOS.",
      authorizedScopes: [],
    };
  }

  const availability = await Health.isAvailable();
  if (!availability.available) {
    return {
      ok: false,
      daysSynced: 0,
      workoutsSynced: 0,
      message: availability.reason ?? "Health Connect is not installed on this device.",
      authorizedScopes: [],
    };
  }

  const auth = await Health.requestAuthorization({
    read: READ_SCOPES,
    write: [],
    requestHistoryAccess: true,
  });

  if (auth.readAuthorized.length === 0) {
    return {
      ok: false,
      daysSynced: 0,
      workoutsSynced: 0,
      message: "No Health Connect permissions were granted.",
      authorizedScopes: [],
    };
  }

  const endDate = new Date();
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - Math.max(1, daysBack - 1));
  startDate.setHours(0, 0, 0, 0);

  const startIso = startDate.toISOString();
  const endIso = endDate.toISOString();
  const allowed = new Set(auth.readAuthorized);

  const safeAggregate = async (
    dataType: HealthDataType,
    aggregation: "sum" | "average"
  ): Promise<Map<string, number>> => {
    if (!allowed.has(dataType)) return new Map();
    try {
      const res = await Health.queryAggregated({
        dataType,
        startDate: startIso,
        endDate: endIso,
        bucket: "day",
        aggregation,
      });
      return mapAggregatedByDate(res.samples);
    } catch {
      return new Map();
    }
  };

  const [stepsMap, caloriesMap, rhrMap, hrMap, hrvMap, weightMap, sleepRes, workoutsRes] =
    await Promise.all([
      safeAggregate("steps", "sum"),
      safeAggregate("calories", "sum"),
      safeAggregate("restingHeartRate", "average"),
      safeAggregate("heartRate", "average"),
      safeAggregate("heartRateVariability", "average"),
      safeAggregate("weight", "average"),
      allowed.has("sleep")
        ? Health.readSamples({
            dataType: "sleep",
            startDate: startIso,
            endDate: endIso,
            limit: 500,
          }).catch(() => ({ samples: [] as HealthSample[] }))
        : Promise.resolve({ samples: [] as HealthSample[] }),
      allowed.has("workouts")
        ? Health.queryWorkouts({
            startDate: startIso,
            endDate: endIso,
            limit: 50,
          }).catch(() => ({ workouts: [] as Workout[] }))
        : Promise.resolve({ workouts: [] as Workout[] }),
    ]);

  const sleepMap = computeSleepMinutes(sleepRes.samples);

  const allDates = new Set<string>([
    ...stepsMap.keys(),
    ...caloriesMap.keys(),
    ...rhrMap.keys(),
    ...hrMap.keys(),
    ...hrvMap.keys(),
    ...weightMap.keys(),
    ...sleepMap.keys(),
  ]);

  const records: Array<Record<string, unknown>> = [];

  for (const date of Array.from(allDates).sort()) {
    const steps = stepsMap.get(date);
    const calories = caloriesMap.get(date);
    const sleepMins = sleepMap.get(date);
    const rhr = rhrMap.get(date);
    const hr = hrMap.get(date);
    const hrv = hrvMap.get(date);
    const weight = weightMap.get(date);

    if (steps !== undefined) {
      records.push({
        recordType: "StepsRecord",
        startTime: `${date}T00:00:00Z`,
        endTime: `${date}T23:59:00Z`,
        count: Math.round(steps),
      });
    }
    if (calories !== undefined) {
      records.push({
        recordType: "ActiveCaloriesBurnedRecord",
        startTime: `${date}T00:00:00Z`,
        endTime: `${date}T23:59:00Z`,
        energy: { inKilocalories: Math.round(calories) },
      });
    }
    if (sleepMins !== undefined) {
      records.push({
        recordType: "SleepSessionRecord",
        date,
        sleep_minutes: Math.round(sleepMins),
      });
    }
    if (rhr !== undefined) {
      records.push({
        recordType: "RestingHeartRateRecord",
        time: `${date}T06:00:00Z`,
        beatsPerMinute: Math.round(rhr),
      });
    }
    if (hr !== undefined) {
      records.push({
        recordType: "HeartRateRecord",
        time: `${date}T12:00:00Z`,
        beatsPerMinute: Math.round(hr),
      });
    }
    if (hrv !== undefined) {
      records.push({
        recordType: "HeartRateVariabilityRmssdRecord",
        time: `${date}T06:00:00Z`,
        heartRateVariabilityMillis: Number(hrv.toFixed(2)),
      });
    }
    if (weight !== undefined) {
      records.push({
        recordType: "WeightRecord",
        time: `${date}T07:00:00Z`,
        weight: { inKilograms: Number(weight.toFixed(2)) },
      });
    }
  }

  for (const w of workoutsRes.workouts) {
    records.push({
      recordType: "ExerciseSessionRecord",
      startTime: w.startDate,
      endTime: w.endDate,
      title: w.workoutType,
      durationMinutes: Math.max(1, Math.round(w.duration / 60)),
      ...(w.totalEnergyBurned !== undefined
        ? { energy: { inKilocalories: Math.round(w.totalEnergyBurned) } }
        : {}),
    });
  }

  if (records.length === 0) {
    return {
      ok: true,
      daysSynced: 0,
      workoutsSynced: 0,
      message: "Permissions granted, but Health Connect has no recent watch records yet.",
      authorizedScopes: auth.readAuthorized,
    };
  }

  const response = await fetch("/api/ingest/health", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${trimmedToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ records }),
  });

  const payload = (await response.json()) as {
    ok?: boolean;
    daysUpserted?: number;
    workoutsInserted?: number;
    error?: string;
  };

  if (!response.ok || !payload.ok) {
    return {
      ok: false,
      daysSynced: 0,
      workoutsSynced: 0,
      message: payload.error ?? `Sync failed with HTTP ${response.status}`,
      authorizedScopes: auth.readAuthorized,
    };
  }

  return {
    ok: true,
    daysSynced: payload.daysUpserted ?? 0,
    workoutsSynced: payload.workoutsInserted ?? 0,
    message: `Synced ${payload.daysUpserted ?? 0} days & ${payload.workoutsInserted ?? 0} workouts from Health Connect.`,
    authorizedScopes: auth.readAuthorized,
  };
}
