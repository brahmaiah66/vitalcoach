export interface NormalizedDailyIngest {
  date: string;
  steps?: number;
  active_calories?: number;
  sleep_minutes?: number;
  resting_hr?: number;
  avg_hr?: number;
  hrv?: number;
  weight_kg?: number;
  raw_json: Record<string, unknown>;
}

export interface NormalizedWorkoutIngest {
  date: string;
  type: string;
  duration_minutes: number;
  calories_burned?: number;
  avg_hr?: number;
  notes?: string;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

function toIsoDateFromTimestamp(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (isValidIsoDate(trimmed)) return trimmed;
    const ms = Date.parse(trimmed);
    if (!Number.isNaN(ms)) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  } else if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  return null;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function readEnergyKcal(record: Record<string, unknown>): number | null {
  const energy = record.energy;
  if (isPlainObject(energy)) {
    const kcal = readNumber(energy.inKilocalories ?? energy.kilocalories ?? energy.kcal);
    if (kcal !== null) return kcal;
    const cal = readNumber(energy.inCalories ?? energy.calories);
    if (cal !== null) return cal / 1000;
  }
  return readNumber(
    record.active_calories ??
      record.activeCalories ??
      record.calories ??
      record.kcal
  );
}

function readWeightKg(record: Record<string, unknown>): number | null {
  const weight = record.weight;
  if (isPlainObject(weight)) {
    const kg = readNumber(weight.inKilograms ?? weight.kilograms ?? weight.kg);
    if (kg !== null) return kg;
  }
  return readNumber(record.weight_kg ?? record.weightKg ?? record.kg);
}

function durationMinutesBetween(startVal: unknown, endVal: unknown): number | null {
  const startMs =
    typeof startVal === "number"
      ? startVal > 1e12
        ? startVal
        : startVal * 1000
      : typeof startVal === "string"
        ? Date.parse(startVal)
        : NaN;
  const endMs =
    typeof endVal === "number"
      ? endVal > 1e12
        ? endVal
        : endVal * 1000
      : typeof endVal === "string"
        ? Date.parse(endVal)
        : NaN;

  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 60000);
}

function inferRecordDate(record: Record<string, unknown>): string | null {
  return (
    toIsoDateFromTimestamp(record.date) ??
    toIsoDateFromTimestamp(record.endTime) ??
    toIsoDateFromTimestamp(record.startTime) ??
    toIsoDateFromTimestamp(record.time) ??
    toIsoDateFromTimestamp(record.timestamp)
  );
}

function extractRecordType(record: Record<string, unknown>, fallbackType?: string): string {
  const raw = String(
    record.recordType ?? record.type ?? record.dataType ?? fallbackType ?? ""
  ).toLowerCase();

  if (raw.includes("step")) return "steps";
  if (raw.includes("sleep")) return "sleep";
  if (raw.includes("resting") && (raw.includes("heart") || raw.includes("hr"))) {
    return "resting_hr";
  }
  if (raw.includes("hrv") || raw.includes("variability") || raw.includes("rmssd")) {
    return "hrv";
  }
  if (raw.includes("heart") || raw.includes("bpm")) return "heart_rate";
  if (raw.includes("calorie") || raw.includes("energy")) return "calories";
  if (raw.includes("weight")) return "weight";
  if (raw.includes("exercise") || raw.includes("workout")) return "exercise";

  if ("count" in record && ("startTime" in record || "endTime" in record)) return "steps";
  if ("energy" in record) return "calories";
  if ("beatsPerMinute" in record) return "resting_hr";
  if ("samples" in record && Array.isArray(record.samples)) return "heart_rate";
  if ("heartRateVariabilityMillis" in record) return "hrv";
  if ("weight" in record) return "weight";

  return "";
}

interface DayAccumulator {
  steps: number;
  hasSteps: boolean;
  activeCalories: number;
  hasCalories: boolean;
  sleepMinutes: number;
  hasSleep: boolean;
  sleepDeep: number;
  sleepRem: number;
  sleepLight: number;
  sleepAwake: number;
  hasSleepStages: boolean;
  restingHrSamples: number[];
  hrSamples: number[];
  hrvSamples: number[];
  weightKg?: number;
  rawRecords: unknown[];
}

function getOrCreateDay(
  map: Map<string, DayAccumulator>,
  date: string
): DayAccumulator {
  let entry = map.get(date);
  if (!entry) {
    entry = {
      steps: 0,
      hasSteps: false,
      activeCalories: 0,
      hasCalories: false,
      sleepMinutes: 0,
      hasSleep: false,
      sleepDeep: 0,
      sleepRem: 0,
      sleepLight: 0,
      sleepAwake: 0,
      hasSleepStages: false,
      restingHrSamples: [],
      hrSamples: [],
      hrvSamples: [],
      rawRecords: [],
    };
    map.set(date, entry);
  }
  return entry;
}

const GROUPED_HC_KEYS: Record<string, string> = {
  steps: "steps",
  stepsRecord: "steps",
  Steps: "steps",
  StepsRecord: "steps",
  sleep: "sleep",
  sleepSession: "sleep",
  sleepSessions: "sleep",
  SleepSession: "sleep",
  SleepSessionRecord: "sleep",
  activeCaloriesBurned: "calories",
  activeCalories: "calories",
  ActiveCaloriesBurned: "calories",
  ActiveCaloriesBurnedRecord: "calories",
  restingHeartRate: "resting_hr",
  RestingHeartRate: "resting_hr",
  RestingHeartRateRecord: "resting_hr",
  heartRate: "heart_rate",
  HeartRate: "heart_rate",
  HeartRateRecord: "heart_rate",
  hrv: "hrv",
  heartRateVariabilityRmssd: "hrv",
  HeartRateVariabilityRmssdRecord: "hrv",
  weight: "weight",
  Weight: "weight",
  WeightRecord: "weight",
  exercise: "exercise",
  exerciseSession: "exercise",
  ExerciseSessionRecord: "exercise",
};

export function isHealthConnectBatchPayload(body: unknown): boolean {
  if (Array.isArray(body)) return true;
  if (!isPlainObject(body)) return false;

  if (Array.isArray(body.records) || Array.isArray(body.data)) {
    return true;
  }

  return Object.keys(body).some(
    (k) => k in GROUPED_HC_KEYS && Array.isArray(body[k])
  );
}

export function normalizeHealthConnectBatch(body: unknown): {
  days: NormalizedDailyIngest[];
  workouts: NormalizedWorkoutIngest[];
} {
  const taggedRecords: Array<{ record: Record<string, unknown>; hint?: string }> = [];

  if (Array.isArray(body)) {
    for (const item of body) {
      if (isPlainObject(item)) taggedRecords.push({ record: item });
    }
  } else if (isPlainObject(body)) {
    const flatArray = Array.isArray(body.records)
      ? body.records
      : Array.isArray(body.data)
        ? body.data
        : null;

    if (flatArray) {
      for (const item of flatArray) {
        if (isPlainObject(item)) taggedRecords.push({ record: item });
      }
    } else {
      for (const [key, hint] of Object.entries(GROUPED_HC_KEYS)) {
        const list = body[key];
        if (Array.isArray(list)) {
          for (const item of list) {
            if (isPlainObject(item)) taggedRecords.push({ record: item, hint });
          }
        }
      }
    }
  }

  const dayMap = new Map<string, DayAccumulator>();
  const workouts: NormalizedWorkoutIngest[] = [];

  for (const { record, hint } of taggedRecords) {
    const date = inferRecordDate(record);
    if (!date) continue;

    const kind = extractRecordType(record, hint);
    const acc = getOrCreateDay(dayMap, date);
    acc.rawRecords.push(record);

    switch (kind) {
      case "steps": {
        const count = readNumber(record.count ?? record.steps ?? record.value);
        if (count !== null && count >= 0) {
          acc.steps =
            record.aggregated === true
              ? Math.round(count)
              : acc.steps + Math.round(count);
          acc.hasSteps = true;
        }
        break;
      }
      case "calories": {
        const kcal = readEnergyKcal(record);
        if (kcal !== null && kcal >= 0) {
          acc.activeCalories =
            record.aggregated === true
              ? Math.round(kcal)
              : acc.activeCalories + Math.round(kcal);
          acc.hasCalories = true;
        }
        break;
      }
      case "sleep": {
        const explicitMins = readNumber(
          record.sleep_minutes ?? record.durationMinutes ?? record.minutes
        );
        const mins =
          explicitMins ?? durationMinutesBetween(record.startTime, record.endTime);
        if (mins !== null && mins > 0) {
          acc.sleepMinutes += Math.round(mins);
          acc.hasSleep = true;
        }
        const deepM = readNumber(record.deep_minutes);
        const remM = readNumber(record.rem_minutes);
        const lightM = readNumber(record.light_minutes);
        const awakeM = readNumber(record.awake_minutes);
        if (deepM !== null || remM !== null || lightM !== null) {
          acc.sleepDeep += Math.max(0, Math.round(deepM ?? 0));
          acc.sleepRem += Math.max(0, Math.round(remM ?? 0));
          acc.sleepLight += Math.max(0, Math.round(lightM ?? 0));
          acc.sleepAwake += Math.max(0, Math.round(awakeM ?? 0));
          acc.hasSleepStages = true;
        }
        break;
      }
      case "resting_hr": {
        const bpm = readNumber(record.beatsPerMinute ?? record.bpm ?? record.resting_hr);
        if (bpm !== null && bpm > 0) {
          acc.restingHrSamples.push(bpm);
        }
        break;
      }
      case "heart_rate": {
        const single = readNumber(record.beatsPerMinute ?? record.bpm);
        if (single !== null && single > 0) {
          acc.hrSamples.push(single);
        }
        if (Array.isArray(record.samples)) {
          for (const sample of record.samples) {
            if (isPlainObject(sample)) {
              const bpm = readNumber(sample.beatsPerMinute ?? sample.bpm);
              if (bpm !== null && bpm > 0) acc.hrSamples.push(bpm);
            }
          }
        }
        break;
      }
      case "hrv": {
        const ms = readNumber(
          record.heartRateVariabilityMillis ?? record.hrv ?? record.rmssd
        );
        if (ms !== null && ms >= 0) {
          acc.hrvSamples.push(ms);
        }
        break;
      }
      case "weight": {
        const kg = readWeightKg(record);
        if (kg !== null && kg > 0) {
          acc.weightKg = Number(kg.toFixed(2));
        }
        break;
      }
      case "exercise": {
        const mins =
          readNumber(record.durationMinutes ?? record.duration_minutes) ??
          durationMinutesBetween(record.startTime, record.endTime);
        if (mins !== null && mins > 0) {
          const kcal = readEnergyKcal(record);
          const avgHr = readNumber(record.avgHeartRate ?? record.avg_hr);
          workouts.push({
            date,
            type: String(
              record.title ?? record.exerciseType ?? record.activityType ?? "Workout"
            ),
            duration_minutes: Math.round(mins),
            ...(kcal !== null && kcal >= 0 ? { calories_burned: Math.round(kcal) } : {}),
            ...(avgHr !== null && avgHr > 0 ? { avg_hr: Math.round(avgHr) } : {}),
            ...(typeof record.notes === "string" && record.notes.trim()
              ? { notes: record.notes.trim() }
              : {}),
          });
        }
        break;
      }
      default:
        break;
    }
  }

  const days: NormalizedDailyIngest[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, acc]) => {
      const avg = (arr: number[]) =>
        arr.length > 0
          ? arr.reduce((sum, n) => sum + n, 0) / arr.length
          : null;

      const avgResting = avg(acc.restingHrSamples);
      const avgHr = avg(acc.hrSamples);
      const avgHrv = avg(acc.hrvSamples);

      return {
        date,
        ...(acc.hasSteps ? { steps: acc.steps } : {}),
        ...(acc.hasCalories ? { active_calories: acc.activeCalories } : {}),
        ...(acc.hasSleep ? { sleep_minutes: acc.sleepMinutes } : {}),
        ...(avgResting !== null ? { resting_hr: Math.round(avgResting) } : {}),
        ...(avgHr !== null ? { avg_hr: Math.round(avgHr) } : {}),
        ...(avgHrv !== null ? { hrv: Number(avgHrv.toFixed(2)) } : {}),
        ...(acc.weightKg !== undefined ? { weight_kg: acc.weightKg } : {}),
        raw_json: {
          source: "health_connect",
          record_count: acc.rawRecords.length,
          ...(acc.hasSleepStages
            ? {
                sleep_stages: {
                  deep_minutes: acc.sleepDeep,
                  rem_minutes: acc.sleepRem,
                  light_minutes: acc.sleepLight,
                  awake_minutes: acc.sleepAwake,
                },
              }
            : {}),
        },
      };
    });

  return { days, workouts };
}
