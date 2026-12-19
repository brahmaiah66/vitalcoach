/**
 * Shared deterministic calorie estimation helpers for workouts and active burn
 * when Health Connect omits energy records on a session or intraday sync.
 */

const MET_BY_TYPE: Array<[string, number]> = [
  ["running", 8.5],
  ["hiit", 8.0],
  ["swimming", 7.0],
  ["rowing", 7.0],
  ["cycling", 6.8],
  ["hiking", 5.5],
  ["weight", 5.0],
  ["strength", 5.0],
  ["walking", 4.2],
  ["yoga", 2.8],
];

export function estimateWorkoutCalories(params: {
  type: string;
  durationMinutes: number;
  avgHr?: number | null;
  weightKg?: number | null;
}): number {
  const mins = Math.max(0, Number(params.durationMinutes || 0));
  if (mins <= 0) return 0;

  const weight =
    typeof params.weightKg === "number" && params.weightKg > 30
      ? params.weightKg
      : 80;
  const lower = (params.type || "").toLowerCase();
  const matched = MET_BY_TYPE.find(([key]) => lower.includes(key));
  let met = matched ? matched[1] : 4.5;

  if (typeof params.avgHr === "number" && params.avgHr > 90) {
    // Gentle heart-rate adjustment around brisk baseline (~105 bpm)
    const hrFactor = Math.min(1.35, Math.max(0.85, params.avgHr / 105));
    met *= hrFactor;
  }

  // Standard ACSM kcal/min formula: (MET * 3.5 * weightKg) / 200
  return Math.max(1, Math.round(((met * 3.5 * weight) / 200) * mins));
}

export function resolveWorkoutDisplayCalories(
  workout: {
    type: string;
    duration_minutes: number;
    calories_burned: number | null;
    avg_hr?: number | null;
  },
  weightKg?: number | null
): { kcal: number; estimated: boolean } {
  if (
    typeof workout.calories_burned === "number" &&
    workout.calories_burned > 0
  ) {
    return { kcal: Math.round(workout.calories_burned), estimated: false };
  }
  return {
    kcal: estimateWorkoutCalories({
      type: workout.type,
      durationMinutes: workout.duration_minutes,
      avgHr: workout.avg_hr,
      weightKg,
    }),
    estimated: true,
  };
}

export function resolveEffectiveActiveCalories(params: {
  rawActiveCalories: number | null | undefined;
  steps: number | null | undefined;
  workoutCaloriesTotal: number;
}): { kcal: number; estimated: boolean } {
  const raw =
    typeof params.rawActiveCalories === "number" &&
    Number.isFinite(params.rawActiveCalories) &&
    params.rawActiveCalories >= 0
      ? Math.round(params.rawActiveCalories)
      : null;

  const steps = Math.max(0, Number(params.steps ?? 0));
  const stepEstimated = Math.round(steps * 0.038);
  const workoutTotal = Math.max(0, Math.round(params.workoutCaloriesTotal));
  const floorEstimate = Math.max(workoutTotal, stepEstimated);

  // If watch active_calories is missing OR implausibly partial (< half workout burn or < 0.02 kcal/step)
  const implausiblyLow =
    raw !== null &&
    (steps >= 1500 || workoutTotal >= 50) &&
    raw < Math.max(25, Math.round(workoutTotal * 0.5), Math.round(steps * 0.02));

  if (raw === null || implausiblyLow) {
    return {
      kcal: floorEstimate > 0 ? floorEstimate : raw ?? 0,
      estimated: floorEstimate > 0,
    };
  }

  return { kcal: raw, estimated: false };
}
