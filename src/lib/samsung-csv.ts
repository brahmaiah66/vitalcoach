import type {
  NormalizedDailyIngest,
  NormalizedWorkoutIngest,
} from "@/lib/health-connect";

const SAMSUNG_EXERCISE_TYPES: Record<string, string> = {
  "1001": "Walking",
  "1002": "Running",
  "1003": "Baseball",
  "1004": "Softball",
  "1005": "Cricket",
  "1006": "Golf",
  "1007": "Billiards",
  "1008": "Bowling",
  "11001": "Hiking",
  "11002": "Rock Climbing",
  "11003": "Mountain Biking",
  "11004": "Skiing",
  "11005": "Snowboarding",
  "11007": "Cycling",
  "12001": "Swimming",
  "13001": "Weight Training",
  "13002": "Circuit Training",
  "14001": "Yoga",
  "14002": "Pilates",
  "15001": "Elliptical",
  "15002": "Treadmill",
  "15003": "Rowing",
  "0": "Other Workout",
};

function parseCsvMatrix(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && next === "\n") i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== "")) {
      rows.push(row);
    }
  }

  return rows;
}

function parseUtcOffsetMinutes(offsetRaw: string | undefined): number {
  if (!offsetRaw) return 0;
  const match = offsetRaw.trim().match(/^UTC([+-])(\d{2}):?(\d{2})$/i);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2]);
  const mins = Number(match[3]);
  return sign * (hours * 60 + mins);
}

function parseTimestampMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d{10,13}$/.test(trimmed)) {
    const num = Number(trimmed);
    return trimmed.length === 13 ? num : num * 1000;
  }

  const normalized =
    trimmed.includes(" ") && !trimmed.includes("T")
      ? `${trimmed.replace(" ", "T")}Z`
      : trimmed;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

function parseDateValue(
  raw: string | undefined,
  offsetMinutes = 0
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  // Samsung day_time strings like "2026-12-18 00:00:00.000" are already local midnight
  if (/^\d{4}-\d{2}-\d{2}\s+00:00:00(?:\.0+)?$/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }

  const ms = parseTimestampMs(trimmed);
  if (ms !== null) {
    return new Date(ms + offsetMinutes * 60000).toISOString().slice(0, 10);
  }

  return null;
}

function parseNum(raw: string | undefined): number | null {
  if (!raw || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/^com\.samsung\.(?:s)?health\.[^.]*\./, "")
    .replace(/\s+/g, "_");
}

interface DayBucket {
  steps?: number;
  activeCalories?: number;
  sleepMinutes: number;
  hasSleep: boolean;
  hrValues: number[];
  minHrValues: number[];
  restingHrValues: number[];
  hrvValues: number[];
  weightKg?: number;
  sources: Set<string>;
}

function getDayBucket(map: Map<string, DayBucket>, date: string): DayBucket {
  let b = map.get(date);
  if (!b) {
    b = {
      sleepMinutes: 0,
      hasSleep: false,
      hrValues: [],
      minHrValues: [],
      restingHrValues: [],
      hrvValues: [],
      sources: new Set(),
    };
    map.set(date, b);
  }
  return b;
}

export interface SamsungCsvImportResult {
  days: NormalizedDailyIngest[];
  workouts: NormalizedWorkoutIngest[];
  filesProcessed: string[];
  warnings: string[];
}

export function parseSamsungHealthCsvFiles(
  files: Array<{ name: string; content: string }>
): SamsungCsvImportResult {
  const dayMap = new Map<string, DayBucket>();
  const workouts: NormalizedWorkoutIngest[] = [];
  const filesProcessed: string[] = [];
  const warnings: string[] = [];

  for (const file of files) {
    const matrix = parseCsvMatrix(file.content);
    if (matrix.length < 2) {
      warnings.push(`${file.name}: file has fewer than 2 rows and was skipped.`);
      continue;
    }

    // Samsung Health CSVs begin with a 1-line metadata row like:
    // com.samsung.shealth.tracker.pedometer_day_summary,7014003,8
    let headerIdx = 0;
    if (
      matrix.length >= 3 &&
      (matrix[0][0]?.startsWith("com.samsung.") ||
        matrix[0].length < matrix[1].length)
    ) {
      headerIdx = 1;
    }

    const headers = matrix[headerIdx].map(normalizeHeader);
    const dataRows = matrix.slice(headerIdx + 1);
    const lowerName = file.name.toLowerCase();

    const getVal = (row: string[], ...candidates: string[]): string | undefined => {
      for (const name of candidates) {
        const idx = headers.indexOf(name);
        if (idx !== -1 && row[idx] !== undefined && row[idx] !== "") {
          return row[idx];
        }
      }
      return undefined;
    };

    const isGeneric = headers.includes("date");
    const isVitality =
      lowerName.includes("vitality_score") ||
      (headers.includes("shr_value") && headers.includes("shrv_value"));
    const isSleep =
      !isVitality &&
      (lowerName.includes("sleep") ||
        headers.includes("sleep_duration") ||
        headers.includes("mental_recovery"));
    const isExercise =
      lowerName.includes("exercise") || headers.includes("exercise_type");
    const isHeartRate =
      lowerName.includes("heart_rate") ||
      headers.includes("heart_rate") ||
      headers.includes("bpm");
    const isWeight =
      lowerName.includes("weight") ||
      headers.includes("weight") ||
      headers.includes("weight_kg");
    const isPedometerOrActivity =
      lowerName.includes("pedometer") ||
      lowerName.includes("activity") ||
      lowerName.includes("calories") ||
      headers.includes("step_count") ||
      headers.includes("steps") ||
      headers.includes("active_calorie");

    if (
      !isGeneric &&
      !isVitality &&
      !isSleep &&
      !isExercise &&
      !isHeartRate &&
      !isWeight &&
      !isPedometerOrActivity
    ) {
      warnings.push(
        `${file.name}: unrecognized columns (${headers.slice(0, 5).join(", ")}).`
      );
      continue;
    }

    filesProcessed.push(file.name);

    for (const row of dataRows) {
      const offsetMinutes = parseUtcOffsetMinutes(getVal(row, "time_offset"));
      const date = parseDateValue(
        getVal(row, "date", "day_time", "end_time", "start_time", "create_time"),
        offsetMinutes
      );
      if (!date) continue;

      if (isExercise && !isGeneric) {
        const startMs = parseTimestampMs(getVal(row, "start_time"));
        const endMs = parseTimestampMs(getVal(row, "end_time"));
        const rawDuration = parseNum(getVal(row, "duration", "duration_minutes"));
        let durationMin =
          startMs && endMs && endMs > startMs
            ? Math.round((endMs - startMs) / 60000)
            : null;
        if (durationMin === null && rawDuration !== null) {
          durationMin =
            rawDuration > 1000
              ? Math.round(rawDuration / 60000)
              : Math.round(rawDuration);
        }

        if (durationMin && durationMin > 0) {
          const rawType = getVal(row, "exercise_type", "type") ?? "0";
          const typeLabel =
            SAMSUNG_EXERCISE_TYPES[rawType] ??
            (/^\d+$/.test(rawType) ? `Workout #${rawType}` : rawType);
          const cal = parseNum(
            getVal(row, "calorie", "total_calorie", "calories", "calories_burned")
          );
          const hr = parseNum(getVal(row, "mean_heart_rate", "avg_hr", "heart_rate"));
          workouts.push({
            date,
            type: typeLabel,
            duration_minutes: durationMin,
            ...(cal !== null && cal >= 0 ? { calories_burned: Math.round(cal) } : {}),
            ...(hr !== null && hr > 0 ? { avg_hr: Math.round(hr) } : {}),
            notes: `Imported from ${file.name}`,
          });
        }
        continue;
      }

      const bucket = getDayBucket(dayMap, date);
      bucket.sources.add(file.name);

      if (isGeneric) {
        const steps = parseNum(getVal(row, "steps", "step_count"));
        const cal = parseNum(
          getVal(row, "active_calories", "active_calorie", "calorie", "calories")
        );
        const sleep = parseNum(getVal(row, "sleep_minutes"));
        const restingHr = parseNum(getVal(row, "resting_hr"));
        const avgHr = parseNum(getVal(row, "avg_hr"));
        const hrv = parseNum(getVal(row, "hrv"));
        const weight = parseNum(getVal(row, "weight_kg", "weight"));

        if (steps !== null && steps >= 0) bucket.steps = Math.round(steps);
        if (cal !== null && cal >= 0) bucket.activeCalories = Math.round(cal);
        if (sleep !== null && sleep >= 0) {
          bucket.sleepMinutes = Math.round(sleep);
          bucket.hasSleep = true;
        }
        if (restingHr !== null && restingHr > 0) bucket.restingHrValues.push(restingHr);
        if (avgHr !== null && avgHr > 0) bucket.hrValues.push(avgHr);
        if (hrv !== null && hrv >= 0) bucket.hrvValues.push(hrv);
        if (weight !== null && weight > 0) bucket.weightKg = Number(weight.toFixed(2));
        continue;
      }

      if (isVitality) {
        const shr = parseNum(getVal(row, "shr_value"));
        const shrv = parseNum(getVal(row, "shrv_value"));
        if (shr !== null && shr > 0) bucket.restingHrValues.push(shr);
        if (shrv !== null && shrv > 0) bucket.hrvValues.push(shrv);
        continue;
      }

      if (isPedometerOrActivity) {
        const steps = parseNum(getVal(row, "step_count", "steps"));
        const cal = parseNum(
          getVal(row, "active_calorie", "active_calories", "calorie", "calories")
        );
        if (steps !== null && steps >= 0) {
          bucket.steps = Math.max(bucket.steps ?? 0, Math.round(steps));
        }
        if (cal !== null && cal >= 0) {
          bucket.activeCalories = Math.max(bucket.activeCalories ?? 0, Math.round(cal));
        }
      }

      if (isSleep) {
        const startMs = parseTimestampMs(getVal(row, "start_time"));
        const endMs = parseTimestampMs(getVal(row, "end_time"));
        const rawDur = parseNum(getVal(row, "sleep_duration", "duration", "sleep_minutes"));
        let mins =
          rawDur !== null
            ? rawDur > 1440
              ? Math.round(rawDur / 60000)
              : Math.round(rawDur)
            : null;
        if (mins === null && startMs && endMs && endMs > startMs) {
          mins = Math.round((endMs - startMs) / 60000);
        }
        if (mins !== null && mins > 0) {
          bucket.sleepMinutes += mins;
          bucket.hasSleep = true;
        }
      }

      if (isHeartRate) {
        const hr = parseNum(getVal(row, "heart_rate", "bpm", "avg_hr"));
        const minHr = parseNum(getVal(row, "min", "min_heart_rate", "resting_hr"));
        if (hr !== null && hr >= 35 && hr <= 230) bucket.hrValues.push(hr);
        if (minHr !== null && minHr >= 35 && minHr <= 230) {
          bucket.minHrValues.push(minHr);
        }
      }

      if (isWeight) {
        const weight = parseNum(getVal(row, "weight", "weight_kg"));
        if (weight !== null && weight > 0) {
          bucket.weightKg = Number(weight.toFixed(2));
        }
      }
    }
  }

  const days: NormalizedDailyIngest[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => {
      const avg = (arr: number[]) =>
        arr.length > 0 ? arr.reduce((s, v) => s + v, 0) / arr.length : null;

      const avgHr = avg(b.hrValues);
      let restingHr = avg(b.restingHrValues);
      if (restingHr === null && b.minHrValues.length > 0) {
        restingHr = Math.min(...b.minHrValues);
      }
      if (restingHr === null && b.hrValues.length >= 5) {
        const sorted = [...b.hrValues].sort((x, y) => x - y);
        const fifthPctIdx = Math.max(0, Math.floor(sorted.length * 0.05));
        restingHr = sorted[fifthPctIdx];
      }
      const avgHrv = avg(b.hrvValues);

      return {
        date,
        ...(b.steps !== undefined ? { steps: b.steps } : {}),
        ...(b.activeCalories !== undefined ? { active_calories: b.activeCalories } : {}),
        ...(b.hasSleep ? { sleep_minutes: b.sleepMinutes } : {}),
        ...(restingHr !== null ? { resting_hr: Math.round(restingHr) } : {}),
        ...(avgHr !== null ? { avg_hr: Math.round(avgHr) } : {}),
        ...(avgHrv !== null ? { hrv: Number(avgHrv.toFixed(2)) } : {}),
        ...(b.weightKg !== undefined ? { weight_kg: b.weightKg } : {}),
        raw_json: {
          source: "samsung_health_csv",
          files: Array.from(b.sources),
        },
      };
    });

  return { days, workouts, filesProcessed, warnings };
}
