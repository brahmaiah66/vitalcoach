import type {
  DailyCheckinRow,
  DailyMetricRow,
  MealLogRow,
  WorkoutRow,
} from "@/lib/supabase/types";
import type { MetricTone } from "@/lib/mock-dashboard";
import { resolveWorkoutDisplayCalories } from "@/lib/workout-calories";

export interface AutonomicTriad {
  battery: number; // 5-100 (Garmin Body Battery / Welltory Energy)
  batteryLabel: string;
  batteryTone: MetricTone;
  stress: number; // 0-100 (Welltory Stress Index)
  stressLabel: string;
  stressTone: MetricTone;
  autonomicBalance: "Parasympathetic" | "Balanced" | "Sympathetic Load";
  focus: number; // 0-100 (Welltory Cognitive Productivity)
  focusLabel: string;
  focusTone: MetricTone;
  readiness: number; // 0-100 (Whoop/Oura style baseline-normalized readiness)
  hrvZScore: number | null;
  rhrDeltaBpm: number | null;
  hrvBaselineMs: number | null;
  rhrBaselineBpm: number | null;
}

export interface StrainAndLoadMetrics {
  dailyStrain: number; // 0.0 - 21.0 (Whoop/Athlytic style logarithmic scale)
  strainLabel: string;
  strainTone: MetricTone;
  targetStrainMin: number;
  targetStrainMax: number;
  targetZoneStatus: "Below Target" | "In Optimal Zone" | "Overreaching";
  acuteLoad7d: number;
  chronicLoad28d: number;
  acwr: number | null; // Banister Acute:Chronic Workload Ratio
  acwrStatus: "Insufficient Data" | "Fresh / Under-load" | "Optimal Sweet Spot" | "Functional Overreach" | "High Burnout Risk";
  acwrTone: MetricTone;
}

export interface SleepDebtMetrics {
  actualSleepMinutes: number;
  sleepPending?: boolean;
  sleepNeedMinutes: number;
  debtTodayMinutes: number;
  cumulativeDebt7dMinutes: number;
  sleepDebtStatus: "Balanced" | "Mild Debt" | "High Sleep Debt";
  sleepDebtTone: MetricTone;
  consistencyScore: number | null; // 0-100 based on 7d sleep duration variance
}

export interface IntradayBatteryPoint {
  time: string;
  battery: number;
  stress: number;
}

export interface PerformanceTrendPoint {
  date: string;
  label: string;
  battery: number;
  stress: number;
  focus: number;
  readiness: number;
  strain: number;
  sleepHours: number;
  sleepNeedHours: number;
  hrv: number | null;
  rhr: number | null;
}

export interface LifestyleCorrelation {
  id: string;
  title: string;
  driver: string;
  outcome: string;
  r: number;
  sampleCount: number;
  strength: "Strong" | "Moderate" | "Mild";
  direction: "positive" | "negative";
  takeaway: string;
}

export interface PerformanceInsightsBundle {
  referenceDate: string;
  daysAnalyzed: number;
  triad: AutonomicTriad;
  strain: StrainAndLoadMetrics;
  sleepDebt: SleepDebtMetrics;
  intradayCurve: IntradayBatteryPoint[];
  history: PerformanceTrendPoint[];
  correlations: LifestyleCorrelation[];
  latestCheckin: DailyCheckinRow | null;
  disclaimer: string;
}

const BASELINE_SLEEP_TARGET_MIN = 450; // 7h 30m

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function mean(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function stdDev(nums: number[], m: number): number {
  if (nums.length < 2) return 0;
  const variance =
    nums.reduce((acc, v) => acc + (v - m) * (v - m), 0) / (nums.length - 1);
  return Math.sqrt(variance);
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 5) return null;
  const mx = mean(xs)!;
  const my = mean(ys)!;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom < 1e-6) return null;
  return Number((num / denom).toFixed(2));
}

export function computeDailyStrain(
  metric: DailyMetricRow,
  dayWorkouts: WorkoutRow[]
): number {
  const workoutCals = dayWorkouts.reduce(
    (s, w) =>
      s +
      resolveWorkoutDisplayCalories(w, metric.weight_kg).kcal,
    0
  );
  const workoutMins = dayWorkouts.reduce(
    (s, w) => s + Number(w.duration_minutes || 0),
    0
  );
  const volumeKg = dayWorkouts.reduce(
    (s, w) => s + Number(w.total_volume_kg || 0),
    0
  );

  // Guard against low partial Health Connect active_calories by blending step & workout energy
  const rawActiveKcal = Number(metric.active_calories ?? 0);
  const stepEstimatedKcal = Math.round((metric.steps ?? 0) * 0.035);
  const effectiveActiveKcal = Math.max(
    rawActiveKcal,
    workoutCals,
    stepEstimatedKcal
  );

  const energyComponent = Math.log2(1 + effectiveActiveKcal / 220) * 3.1;
  const stepComponent = Math.log2(1 + (metric.steps ?? 0) / 6000) * 1.6;
  const workoutBonus =
    workoutMins > 0
      ? Math.log2(1 + workoutMins / 35) * 1.7 +
        (volumeKg > 0 ? Math.min(2.2, volumeKg / 2500) : 0)
      : 0;

  return Number(clamp(energyComponent + stepComponent + workoutBonus, 0, 21).toFixed(1));
}

function buildDayScores(params: {
  metric: DailyMetricRow;
  priorRows: DailyMetricRow[];
  dayWorkouts: WorkoutRow[];
  checkin: DailyCheckinRow | null;
}) {
  const { metric, priorRows, dayWorkouts, checkin } = params;

  const hrvSamples = priorRows
    .map((r) => r.hrv)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const rhrSamples = priorRows
    .map((r) => r.resting_hr)
    .filter((v): v is number => typeof v === "number" && v > 0);

  const hrvBaselineMs = mean(hrvSamples);
  const rhrBaselineBpm = mean(rhrSamples);

  let hrvZScore: number | null = null;
  if (metric.hrv && metric.hrv > 0 && hrvSamples.length >= 2) {
    const logs = hrvSamples.map((v) => Math.log(v));
    const logMean = mean(logs)!;
    const logSd = Math.max(0.08, stdDev(logs, logMean));
    hrvZScore = Number(((Math.log(metric.hrv) - logMean) / logSd).toFixed(2));
  }

  const rhrDeltaBpm =
    metric.resting_hr && rhrBaselineBpm
      ? Number((metric.resting_hr - rhrBaselineBpm).toFixed(1))
      : null;

  let rhrZScore = 0;
  if (metric.resting_hr && rhrSamples.length >= 2) {
    const rMean = rhrBaselineBpm!;
    const rSd = Math.max(1.5, stdDev(rhrSamples, rMean));
    // Lower resting HR than baseline improves readiness
    rhrZScore = (rMean - metric.resting_hr) / rSd;
  }

  const sleepMin = metric.sleep_minutes ?? 420;
  const sleepAdequacy = clamp(sleepMin / BASELINE_SLEEP_TARGET_MIN, 0.35, 1.12);

  // Readiness (0-100): Sleep 45% + HRV z-score 30% + RHR z-score 25%
  const sleepPts = clamp(sleepAdequacy * 45, 15, 48);
  const hrvPts =
    hrvZScore !== null ? clamp(22 + hrvZScore * 7, 8, 32) : 21;
  const rhrPts = clamp(18 + rhrZScore * 6, 6, 25);
  const readiness = Math.round(clamp(sleepPts + hrvPts + rhrPts, 28, 98));

  const strain = computeDailyStrain(metric, dayWorkouts);

  // Physiological Stress (0-100)
  const rhrStress = rhrDeltaBpm !== null ? clamp(rhrDeltaBpm * 4.5, -12, 26) : 0;
  const hrvStress = hrvZScore !== null ? clamp(-hrvZScore * 14, -15, 28) : 0;
  const sleepStress = clamp(((BASELINE_SLEEP_TARGET_MIN - sleepMin) / 180) * 20, -6, 22);
  const strainStress = clamp(strain * 1.4, 0, 26);
  const tags = Array.isArray(checkin?.tags_json) ? checkin!.tags_json : [];
  const tagStressDelta =
    (tags.includes("High Work Stress") ? 10 : 0) +
    (tags.includes("Alcohol") ? 10 : 0) +
    (tags.includes("Caffeine Late") ? 6 : 0) +
    (tags.includes("Late Meal") ? 5 : 0) -
    (tags.includes("Breathwork") ? 9 : 0) -
    (tags.includes("Meditation") ? 7 : 0);
  const subjectiveStressDelta = checkin?.stress_rating
    ? (checkin.stress_rating - 3) * 6
    : 0;

  const stress = Math.round(
    clamp(
      34 + rhrStress + hrvStress + sleepStress + strainStress + tagStressDelta + subjectiveStressDelta,
      10,
      96
    )
  );

  // Body Battery / Energy Reserve (5-100)
  const morningRecharge = clamp(readiness * 0.96, 35, 98);
  const strainDrain = strain * 2.35;
  const sorenessDrain = checkin?.soreness_rating
    ? (checkin.soreness_rating - 1) * 3.5
    : 0;
  const energySelfBoost = checkin?.energy_rating
    ? (checkin.energy_rating - 3) * 4.5
    : 0;
  const breathworkBoost = tags.includes("Breathwork") ? 5 : 0;
  const battery = Math.round(
    clamp(
      morningRecharge - strainDrain - sorenessDrain + energySelfBoost + breathworkBoost - Math.max(0, stress - 55) * 0.25,
      8,
      98
    )
  );

  // Cognitive Focus / Productivity (0-100)
  const focusRaw =
    sleepAdequacy * 42 +
    (100 - stress) * 0.34 +
    (hrvZScore !== null ? clamp(20 + hrvZScore * 5, 8, 26) : 18) +
    (checkin?.energy_rating ? (checkin.energy_rating - 3) * 4 : 0);
  const focus = Math.round(clamp(focusRaw, 20, 98));

  return {
    readiness,
    strain,
    stress,
    battery,
    focus,
    hrvZScore,
    rhrDeltaBpm,
    hrvBaselineMs: hrvBaselineMs ? Number(hrvBaselineMs.toFixed(1)) : null,
    rhrBaselineBpm: rhrBaselineBpm ? Number(rhrBaselineBpm.toFixed(1)) : null,
  };
}

function computeCorrelations(params: {
  chronological: DailyMetricRow[];
  workoutsByDate: Map<string, WorkoutRow[]>;
  mealsByDate: Map<string, MealLogRow[]>;
}): LifestyleCorrelation[] {
  const { chronological, workoutsByDate, mealsByDate } = params;
  const results: LifestyleCorrelation[] = [];

  // 1. Sleep duration -> Next-day Resting HR
  {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < chronological.length - 1; i++) {
      const s = chronological[i + 1].sleep_minutes;
      const rhr = chronological[i + 1].resting_hr;
      if (typeof s === "number" && s > 0 && typeof rhr === "number" && rhr > 0) {
        xs.push(s / 60);
        ys.push(rhr);
      }
    }
    const r = pearsonCorrelation(xs, ys);
    if (r !== null && Math.abs(r) >= 0.18) {
      results.push({
        id: "sleep-rhr",
        title: "Sleep Duration vs. Resting Heart Rate",
        driver: "Sleep Hours",
        outcome: "Resting HR (bpm)",
        r,
        sampleCount: xs.length,
        strength: Math.abs(r) >= 0.55 ? "Strong" : Math.abs(r) >= 0.35 ? "Moderate" : "Mild",
        direction: r < 0 ? "positive" : "negative",
        takeaway:
          r < 0
            ? "Longer sleep nights consistently associate with a lower, more recovered Resting HR."
            : "Longer sleep durations coincided with slightly higher Resting HR (often post-strain rebound).",
      });
    }
  }

  // 2. Sleep duration -> HRV
  {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const row of chronological) {
      if (typeof row.sleep_minutes === "number" && row.sleep_minutes > 0 && typeof row.hrv === "number" && row.hrv > 0) {
        xs.push(row.sleep_minutes / 60);
        ys.push(row.hrv);
      }
    }
    const r = pearsonCorrelation(xs, ys);
    if (r !== null && Math.abs(r) >= 0.18) {
      results.push({
        id: "sleep-hrv",
        title: "Sleep Duration vs. Autonomic HRV",
        driver: "Sleep Hours",
        outcome: "HRV (ms)",
        r,
        sampleCount: xs.length,
        strength: Math.abs(r) >= 0.55 ? "Strong" : Math.abs(r) >= 0.35 ? "Moderate" : "Mild",
        direction: r > 0 ? "positive" : "negative",
        takeaway:
          r > 0
            ? "More sleep reliably elevates your parasympathetic HRV rebound."
            : "HRV fluctuated independently of total sleep hours across this window.",
      });
    }
  }

  // 3. Daily Steps -> Next-day HRV
  {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < chronological.length - 1; i++) {
      const steps = chronological[i].steps;
      const nextHrv = chronological[i + 1].hrv;
      if (typeof steps === "number" && steps > 0 && typeof nextHrv === "number" && nextHrv > 0) {
        xs.push(steps);
        ys.push(nextHrv);
      }
    }
    const r = pearsonCorrelation(xs, ys);
    if (r !== null && Math.abs(r) >= 0.18) {
      results.push({
        id: "steps-next-hrv",
        title: "Daily Movement vs. Next-Day HRV",
        driver: "Daily Steps",
        outcome: "Next-Day HRV (ms)",
        r,
        sampleCount: xs.length,
        strength: Math.abs(r) >= 0.55 ? "Strong" : Math.abs(r) >= 0.35 ? "Moderate" : "Mild",
        direction: r > 0 ? "positive" : "negative",
        takeaway:
          r > 0
            ? "Higher daily step days are linked with stronger next-morning HRV recovery."
            : "Very high step days slightly dip next-day HRV—watch pacing and carb/water refuel on peak days.",
      });
    }
  }

  // 4. Daily Strain -> Same-night Sleep Hours
  {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < chronological.length - 1; i++) {
      const dayStrain = computeDailyStrain(
        chronological[i],
        workoutsByDate.get(chronological[i].date) ?? []
      );
      const nextSleep = chronological[i + 1].sleep_minutes;
      if (dayStrain > 0 && typeof nextSleep === "number" && nextSleep > 0) {
        xs.push(dayStrain);
        ys.push(nextSleep / 60);
      }
    }
    const r = pearsonCorrelation(xs, ys);
    if (r !== null && Math.abs(r) >= 0.18) {
      results.push({
        id: "strain-sleep",
        title: "Training Strain vs. Subsequent Sleep",
        driver: "Daily Strain",
        outcome: "Sleep Hours",
        r,
        sampleCount: xs.length,
        strength: Math.abs(r) >= 0.55 ? "Strong" : Math.abs(r) >= 0.35 ? "Moderate" : "Mild",
        direction: r > 0 ? "positive" : "negative",
        takeaway:
          r > 0
            ? "Higher-strain days tend to deepen/lengthen your sleep that night."
            : "Peak-strain days shortened subsequent sleep—prioritize post-workout cooldown and hydration.",
      });
    }
  }

  // 5. Hydration (ml) -> Next-day Resting HR (only when >= 5 logged hydration days exist)
  {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < chronological.length - 1; i++) {
      const meals = mealsByDate.get(chronological[i].date) ?? [];
      const waterMl = meals.reduce((s, m) => s + Number(m.water_ml || 0), 0);
      const nextRhr = chronological[i + 1].resting_hr;
      if (waterMl > 0 && typeof nextRhr === "number" && nextRhr > 0) {
        xs.push(waterMl);
        ys.push(nextRhr);
      }
    }
    const r = pearsonCorrelation(xs, ys);
    if (r !== null && Math.abs(r) >= 0.18) {
      results.push({
        id: "water-rhr",
        title: "Hydration Intake vs. Next-Day Resting HR",
        driver: "Water (ml)",
        outcome: "Next-Day RHR (bpm)",
        r,
        sampleCount: xs.length,
        strength: Math.abs(r) >= 0.55 ? "Strong" : Math.abs(r) >= 0.35 ? "Moderate" : "Mild",
        direction: r < 0 ? "positive" : "negative",
        takeaway:
          r < 0
            ? "Better-hydrated days correlate with a lower overnight Resting HR."
            : "Continue tracking water intake across more days to sharpen signal.",
      });
    }
  }

  return results.sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 6);
}

export function computePerformanceInsights(params: {
  metricsDesc: DailyMetricRow[];
  workouts: WorkoutRow[];
  meals: MealLogRow[];
  checkins: DailyCheckinRow[];
}): PerformanceInsightsBundle {
  const { metricsDesc, workouts, meals, checkins } = params;

  const workoutsByDate = new Map<string, WorkoutRow[]>();
  for (const w of workouts) {
    const arr = workoutsByDate.get(w.date) ?? [];
    arr.push(w);
    workoutsByDate.set(w.date, arr);
  }

  const mealsByDate = new Map<string, MealLogRow[]>();
  for (const m of meals) {
    const arr = mealsByDate.get(m.date) ?? [];
    arr.push(m);
    mealsByDate.set(m.date, arr);
  }

  const checkinByDate = new Map<string, DailyCheckinRow>();
  for (const c of checkins) {
    checkinByDate.set(c.date, c);
  }

  if (metricsDesc.length === 0) {
    return {
      referenceDate: new Date().toISOString().slice(0, 10),
      daysAnalyzed: 0,
      triad: {
        battery: 75,
        batteryLabel: "Primed",
        batteryTone: "optimal",
        stress: 30,
        stressLabel: "Balanced",
        stressTone: "optimal",
        autonomicBalance: "Balanced",
        focus: 76,
        focusLabel: "Steady Execution",
        focusTone: "optimal",
        readiness: 78,
        hrvZScore: null,
        rhrDeltaBpm: null,
        hrvBaselineMs: null,
        rhrBaselineBpm: null,
      },
      strain: {
        dailyStrain: 0,
        strainLabel: "Rest Day",
        strainTone: "neutral",
        targetStrainMin: 11,
        targetStrainMax: 16,
        targetZoneStatus: "Below Target",
        acuteLoad7d: 0,
        chronicLoad28d: 0,
        acwr: null,
        acwrStatus: "Insufficient Data",
        acwrTone: "neutral",
      },
      sleepDebt: {
        actualSleepMinutes: 0,
        sleepNeedMinutes: BASELINE_SLEEP_TARGET_MIN,
        debtTodayMinutes: 0,
        cumulativeDebt7dMinutes: 0,
        sleepDebtStatus: "Balanced",
        sleepDebtTone: "optimal",
        consistencyScore: null,
      },
      intradayCurve: [
        { time: "06:00", battery: 82, stress: 22 },
        { time: "10:00", battery: 78, stress: 28 },
        { time: "14:00", battery: 74, stress: 32 },
        { time: "18:00", battery: 71, stress: 34 },
        { time: "22:00", battery: 68, stress: 28 },
      ],
      history: [],
      correlations: [],
      latestCheckin: null,
      disclaimer:
        "VitalOS telemetry scores (Battery, Stress, Focus, Strain, ACWR) are open-source wellness & training readiness estimates—not medical diagnostics.",
    };
  }

  const chronological = [...metricsDesc].reverse(); // oldest -> newest
  const history: PerformanceTrendPoint[] = [];

  for (let i = 0; i < chronological.length; i++) {
    const row = chronological[i];
    const prior = chronological.slice(Math.max(0, i - 28), i);
    const baselinePool = prior.length > 0 ? prior : chronological;
    const dayW = workoutsByDate.get(row.date) ?? [];
    const chk = checkinByDate.get(row.date) ?? null;

    const scores = buildDayScores({
      metric: row,
      priorRows: baselinePool,
      dayWorkouts: dayW,
      checkin: chk,
    });

    const sleepNeedMin =
      BASELINE_SLEEP_TARGET_MIN +
      (scores.strain >= 13 ? 30 : scores.strain >= 9 ? 15 : 0);

    const d = new Date(`${row.date}T00:00:00Z`);
    const label = d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

    history.push({
      date: row.date,
      label,
      battery: scores.battery,
      stress: scores.stress,
      focus: scores.focus,
      readiness: scores.readiness,
      strain: scores.strain,
      sleepHours: Number(((row.sleep_minutes ?? 0) / 60).toFixed(2)),
      sleepNeedHours: Number((sleepNeedMin / 60).toFixed(2)),
      hrv: row.hrv,
      rhr: row.resting_hr,
    });
  }

  const latestRow = chronological[chronological.length - 1];
  const prior28 = chronological.slice(Math.max(0, chronological.length - 29), chronological.length - 1);
  const latestScores = buildDayScores({
    metric: latestRow,
    priorRows: prior28.length > 0 ? prior28 : chronological,
    dayWorkouts: workoutsByDate.get(latestRow.date) ?? [],
    checkin: checkinByDate.get(latestRow.date) ?? null,
  });

  // Target strain corridor gated by morning readiness
  const targetStrainMin =
    latestScores.readiness >= 75 ? 12.5 : latestScores.readiness >= 58 ? 8.5 : 3.5;
  const targetStrainMax =
    latestScores.readiness >= 75 ? 17.5 : latestScores.readiness >= 58 ? 13.5 : 8.0;
  const targetZoneStatus =
    latestScores.strain < targetStrainMin
      ? "Below Target"
      : latestScores.strain <= targetStrainMax
        ? "In Optimal Zone"
        : "Overreaching";

  // ACWR (Acute 7d vs Chronic 28d)
  const last7History = history.slice(-7);
  const last28History = history.slice(-28);
  const acuteLoad7d = Number((mean(last7History.map((h) => h.strain)) ?? 0).toFixed(1));
  const chronicLoad28d = Number((mean(last28History.map((h) => h.strain)) ?? 0).toFixed(1));
  const acwr =
    history.length >= 7 && chronicLoad28d > 0
      ? Number((acuteLoad7d / chronicLoad28d).toFixed(2))
      : null;

  const acwrStatus: StrainAndLoadMetrics["acwrStatus"] =
    acwr === null
      ? "Insufficient Data"
      : acwr < 0.8
        ? "Fresh / Under-load"
        : acwr <= 1.3
          ? "Optimal Sweet Spot"
          : acwr <= 1.5
            ? "Functional Overreach"
            : "High Burnout Risk";

  const acwrTone: MetricTone =
    acwr === null
      ? "neutral"
      : acwr >= 0.8 && acwr <= 1.3
        ? "optimal"
        : acwr <= 1.5
          ? "caution"
          : "alert";

  // Sleep Debt & Consistency
  const last7Rows = chronological.slice(-7);
  const sleepDurations = last7Rows
    .map((r) => r.sleep_minutes)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const cumulativeDebt7dMinutes = last7Rows.reduce((debt, r) => {
    const actual = r.sleep_minutes ?? BASELINE_SLEEP_TARGET_MIN;
    return Math.max(0, debt + (BASELINE_SLEEP_TARGET_MIN - actual));
  }, 0);
  const sleepPending =
    latestRow.sleep_minutes === null || latestRow.sleep_minutes === undefined;
  const actualSleepMinutes = latestRow.sleep_minutes ?? 0;
  const sleepNeedMinutes =
    BASELINE_SLEEP_TARGET_MIN +
    (latestScores.strain >= 13 ? 30 : latestScores.strain >= 9 ? 15 : 0) +
    Math.min(60, Math.round(cumulativeDebt7dMinutes * 0.25));
  const debtTodayMinutes = sleepPending
    ? 0
    : Math.max(0, sleepNeedMinutes - actualSleepMinutes);

  const sleepMean = mean(sleepDurations);
  const consistencyScore =
    sleepMean && sleepDurations.length >= 3
      ? Math.round(clamp(100 - stdDev(sleepDurations, sleepMean) * 0.55, 40, 98))
      : null;

  const sleepDebtStatus: SleepDebtMetrics["sleepDebtStatus"] =
    cumulativeDebt7dMinutes <= 60
      ? "Balanced"
      : cumulativeDebt7dMinutes <= 180
        ? "Mild Debt"
        : "High Sleep Debt";

  const sleepDebtTone: MetricTone =
    sleepDebtStatus === "Balanced"
      ? "optimal"
      : sleepDebtStatus === "Mild Debt"
        ? "caution"
        : "alert";

  // Intraday Body Battery Curve (Garmin-style progression from wake to evening)
  const wakeBattery = Math.round(clamp(latestScores.readiness * 0.96, 40, 98));
  const endBattery = latestScores.battery;
  const totalDrop = Math.max(0, wakeBattery - endBattery);
  const baseStress = latestScores.stress;
  const intradayCurve: IntradayBatteryPoint[] = [
    { time: "06:00", battery: wakeBattery, stress: Math.max(12, baseStress - 14) },
    {
      time: "10:00",
      battery: Math.round(wakeBattery - totalDrop * 0.22),
      stress: clamp(baseStress - 4, 10, 95),
    },
    {
      time: "14:00",
      battery: Math.round(wakeBattery - totalDrop * 0.52),
      stress: clamp(baseStress + 6, 10, 95),
    },
    {
      time: "18:00",
      battery: Math.round(wakeBattery - totalDrop * 0.82),
      stress: clamp(baseStress + 4, 10, 95),
    },
    { time: "22:00", battery: endBattery, stress: Math.max(14, baseStress - 8) },
  ];

  const batteryTone: MetricTone =
    latestScores.battery >= 65
      ? "optimal"
      : latestScores.battery >= 40
        ? "caution"
        : "alert";
  const stressTone: MetricTone =
    latestScores.stress <= 45
      ? "optimal"
      : latestScores.stress <= 68
        ? "caution"
        : "alert";
  const focusTone: MetricTone =
    latestScores.focus >= 70
      ? "optimal"
      : latestScores.focus >= 50
        ? "caution"
        : "alert";
  const strainTone: MetricTone =
    targetZoneStatus === "In Optimal Zone"
      ? "optimal"
      : targetZoneStatus === "Overreaching"
        ? "alert"
        : "caution";

  const autonomicBalance: AutonomicTriad["autonomicBalance"] =
    latestScores.stress <= 36
      ? "Parasympathetic"
      : latestScores.stress <= 62
        ? "Balanced"
        : "Sympathetic Load";

  const correlations = computeCorrelations({
    chronological,
    workoutsByDate,
    mealsByDate,
  });

  return {
    referenceDate: latestRow.date,
    daysAnalyzed: chronological.length,
    triad: {
      battery: latestScores.battery,
      batteryLabel:
        latestScores.battery >= 70
          ? "High Reserves"
          : latestScores.battery >= 45
            ? "Moderate Fuel"
            : "Low Tank · Pace Output",
      batteryTone,
      stress: latestScores.stress,
      stressLabel:
        latestScores.stress < 30
          ? "Restored"
          : latestScores.stress <= 55
            ? "Optimal Load"
            : latestScores.stress <= 75
              ? "Elevated Strain"
              : "High Sympathetic",
      stressTone,
      autonomicBalance,
      focus: latestScores.focus,
      focusLabel:
        latestScores.focus >= 75
          ? "Peak Deep Work"
          : latestScores.focus >= 55
            ? "Steady Output"
            : "Light Admin & Rest",
      focusTone,
      readiness: latestScores.readiness,
      hrvZScore: latestScores.hrvZScore,
      rhrDeltaBpm: latestScores.rhrDeltaBpm,
      hrvBaselineMs: latestScores.hrvBaselineMs,
      rhrBaselineBpm: latestScores.rhrBaselineBpm,
    },
    strain: {
      dailyStrain: latestScores.strain,
      strainLabel:
        latestScores.strain >= 16
          ? "All-Out Strain"
          : latestScores.strain >= 12
            ? "High Strain"
            : latestScores.strain >= 7.5
              ? "Moderate Strain"
              : "Light Output",
      strainTone,
      targetStrainMin,
      targetStrainMax,
      targetZoneStatus,
      acuteLoad7d,
      chronicLoad28d,
      acwr,
      acwrStatus,
      acwrTone,
    },
    sleepDebt: {
      actualSleepMinutes,
      sleepPending,
      sleepNeedMinutes,
      debtTodayMinutes,
      cumulativeDebt7dMinutes,
      sleepDebtStatus,
      sleepDebtTone,
      consistencyScore,
    },
    intradayCurve,
    history,
    correlations,
    latestCheckin: checkinByDate.get(latestRow.date) ?? null,
    disclaimer:
      "VitalOS telemetry scores (Body Battery, Stress, Focus, Strain, ACWR, and Sleep Debt) are open-source wellness & training readiness estimates based on your recorded wearable/check-in data—not medical diagnostics.",
  };
}
