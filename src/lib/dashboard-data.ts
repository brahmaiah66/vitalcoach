import { DEFAULT_ATHLETE_PROFILE } from "@/lib/ai/grounding";
import {
  DAILY_COACH_BRIEF,
  DailyCoachBriefData,
  DailyMetricSummary,
  MetricTone,
  SEVEN_DAY_TREND,
  SevenDayTrendPoint,
  TODAY_METRICS,
} from "@/lib/mock-dashboard";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type {
  AthleteProfileRow,
  DailyMetricRow,
  MealLogRow,
  WorkoutRow,
} from "@/lib/supabase/types";

export interface DashboardPayload {
  metrics: DailyMetricSummary;
  trend: SevenDayTrendPoint[];
  brief: DailyCoachBriefData;
  source: "supabase" | "mock";
  selectedDate: string;
  minDate: string;
  maxDate: string;
  prevDate: string | null;
  nextDate: string | null;
  rangeDays: 7 | 14 | 30;
  dayWorkouts: WorkoutRow[];
  dayNutrition: {
    calories: number;
    protein_g: number;
    fiber_g: number;
    water_ml: number;
    mealsCount: number;
    calorieTarget: number;
    proteinTarget: number;
    fiberTarget: number;
    waterTarget: number;
  };
}

function formatMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  return `${hours}h ${minutes.toString().padStart(2, "0")}m`;
}

function formatShortDate(isoDate: string): {
  weekday: string;
  monthDay: string;
  headerLabel: string;
} {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return {
    weekday: d.toLocaleDateString("en-US", {
      weekday: "short",
      timeZone: "UTC",
    }),
    monthDay: d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }),
    headerLabel: d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }),
  };
}

function estimateSleepQuality(sleepMinutes: number): number {
  if (sleepMinutes <= 0) return 50;
  return Math.min(96, Math.max(55, Math.round((sleepMinutes / 480) * 90)));
}

function computeReadinessScore(latest: DailyMetricRow, avgRhr: number): number {
  const sleepMinutes = latest.sleep_minutes ?? 420;
  const rhr = latest.resting_hr ?? avgRhr;
  const sleepComponent = Math.min(1, sleepMinutes / 460) * 52;
  const rhrDelta = avgRhr - rhr;
  const rhrComponent = Math.min(28, Math.max(10, 22 + rhrDelta * 2));
  const hrvComponent = latest.hrv
    ? Math.min(20, Math.max(8, Math.round((latest.hrv / 75) * 17)))
    : 16;

  return Math.min(
    98,
    Math.max(40, Math.round(sleepComponent + rhrComponent + hrvComponent))
  );
}

function toneForScore(score: number): MetricTone {
  if (score >= 75) return "optimal";
  if (score >= 58) return "caution";
  return "alert";
}

function buildLiveDashboard(params: {
  rowsDesc: DailyMetricRow[];
  minDate: string;
  maxDate: string;
  prevDate: string | null;
  nextDate: string | null;
  rangeDays: 7 | 14 | 30;
  dayWorkouts: WorkoutRow[];
  dayMeals: MealLogRow[];
  profile: AthleteProfileRow;
}): DashboardPayload {
  const {
    rowsDesc,
    minDate,
    maxDate,
    prevDate,
    nextDate,
    rangeDays,
    dayWorkouts,
    dayMeals,
    profile,
  } = params;

  const latest = rowsDesc[0];
  const chronological = [...rowsDesc].reverse();

  const baseline7d = rowsDesc.slice(0, 7);
  const rhrBaselineValues = baseline7d
    .map((r) => r.resting_hr)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const avgRhr7d =
    rhrBaselineValues.length > 0
      ? rhrBaselineValues.reduce((a, b) => a + b, 0) / rhrBaselineValues.length
      : latest.resting_hr ?? 55;

  const rhrValues = chronological
    .map((r) => r.resting_hr)
    .filter((v): v is number => typeof v === "number" && v > 0);
  const avgRhr =
    rhrValues.length > 0
      ? rhrValues.reduce((a, b) => a + b, 0) / rhrValues.length
      : latest.resting_hr ?? 55;
  const currentRhr = latest.resting_hr ?? Math.round(avgRhr7d);
  const rhrDiff = Math.round(currentRhr - avgRhr);
  const minRhr = rhrValues.length > 0 ? Math.min(...rhrValues) : currentRhr;
  const maxRhr = rhrValues.length > 0 ? Math.max(...rhrValues) : currentRhr;

  const calorieValues = chronological
    .map((r) => r.active_calories)
    .filter((v): v is number => typeof v === "number" && v >= 0);
  const avgCalories =
    calorieValues.length > 0
      ? Math.round(
          calorieValues.reduce((a, b) => a + b, 0) / calorieValues.length
        )
      : latest.active_calories ?? 0;
  const currentCalories = latest.active_calories ?? 0;
  const calPctDiff =
    avgCalories > 0
      ? Math.round(((currentCalories - avgCalories) / avgCalories) * 100)
      : 0;

  const sleepMinutes = latest.sleep_minutes ?? 0;
  const sleepQuality = estimateSleepQuality(sleepMinutes);
  const deepMinutes = Math.round(sleepMinutes * 0.22);
  const remMinutes = Math.round(sleepMinutes * 0.24);
  const lightMinutes = Math.max(0, sleepMinutes - deepMinutes - remMinutes);

  const stepsCount = latest.steps ?? 0;
  const stepsTarget = profile.daily_step_target || 10000;
  const stepsPercent = Math.min(100, Math.round((stepsCount / stepsTarget) * 100));

  const readinessScore = computeReadinessScore(latest, avgRhr7d);
  const readinessTone = toneForScore(readinessScore);
  const readinessStatus =
    readinessTone === "optimal"
      ? "Optimal"
      : readinessTone === "caution"
        ? "Moderate"
        : "Recover";

  const prevReadiness =
    rowsDesc.length > 1
      ? computeReadinessScore(rowsDesc[1], avgRhr7d)
      : readinessScore;
  const readinessDelta = readinessScore - prevReadiness;

  const strainLabel =
    currentCalories >= 700
      ? "High Strain"
      : currentCalories >= 450
        ? "Moderate Strain"
        : "Light Output";

  const { headerLabel } = formatShortDate(latest.date);

  const metrics: DailyMetricSummary = {
    dateLabel: headerLabel,
    readiness: {
      score: readinessScore,
      status: readinessStatus,
      tone: readinessTone,
      deltaLabel:
        rowsDesc.length > 1
          ? `${readinessDelta >= 0 ? "+" : ""}${readinessDelta} pts vs prior day`
          : "Live telemetry active",
      hrvMs: Math.round(latest.hrv ?? 0),
      hrvBaselineLabel:
        latest.hrv !== null && latest.hrv !== undefined
          ? "Measured overnight HRV"
          : "HRV not recorded on date",
      recoveryBalance: readinessScore,
    },
    sleep: {
      durationLabel: formatMinutes(sleepMinutes),
      hoursDecimal: Number((sleepMinutes / 60).toFixed(2)),
      qualityPercent: sleepQuality,
      tone:
        sleepMinutes >= 420
          ? "optimal"
          : sleepMinutes >= 360
            ? "caution"
            : "alert",
      stages: {
        deep: formatMinutes(deepMinutes),
        rem: formatMinutes(remMinutes),
        light: formatMinutes(lightMinutes),
      },
    },
    restingHeartRate: {
      bpm: currentRhr,
      deltaLabel:
        rhrValues.length > 1
          ? `${rhrDiff > 0 ? "+" : ""}${rhrDiff} bpm vs ${rangeDays}d avg`
          : "Recorded reading",
      tone: rhrDiff <= 0 ? "optimal" : "caution",
      range7d: `${minRhr}–${maxRhr} bpm`,
      lowestLabel: `Lowest: ${minRhr} bpm`,
      samples7d: rhrValues.length > 0 ? rhrValues : [currentRhr],
    },
    steps: {
      count: stepsCount,
      target: stepsTarget,
      percentOfTarget: stepsPercent,
      tone: stepsPercent >= 75 ? "optimal" : "caution",
    },
    activeCalories: {
      kcal: currentCalories,
      deltaLabel:
        calorieValues.length > 1
          ? `${calPctDiff >= 0 ? "+" : ""}${calPctDiff}% vs ${rangeDays}d avg`
          : "Day active burn",
      strainLabel,
      averageLabel: `${chronological.length}d daily average: ${avgCalories.toLocaleString("en-US")} kcal`,
      tone: currentCalories >= 700 ? "alert" : "caution",
    },
  };

  const trend: SevenDayTrendPoint[] = chronological.map((row) => {
    const mins = row.sleep_minutes ?? 0;
    const { weekday, monthDay } = formatShortDate(row.date);
    return {
      isoDate: row.date,
      day: rangeDays > 7 ? monthDay : weekday,
      fullDate: monthDay,
      sleepHours: Number((mins / 60).toFixed(2)),
      sleepFormatted: formatMinutes(mins),
      sleepQuality: estimateSleepQuality(mins),
      activeCalories: row.active_calories ?? 0,
    };
  });

  const intensityLabel =
    readinessScore >= 75
      ? "Zone 2–3 · Moderate-High"
      : readinessScore >= 58
        ? "Zone 2 · Aerobic Base"
        : "Zone 1 · Active Recovery";

  const mealCalories = dayMeals.reduce((s, m) => s + Number(m.calories || 0), 0);
  const mealProtein = Number(
    dayMeals.reduce((s, m) => s + Number(m.protein_g || 0), 0).toFixed(1)
  );
  const mealFiber = Number(
    dayMeals.reduce((s, m) => s + Number(m.fiber_g || 0), 0).toFixed(1)
  );
  const mealWater = Math.round(
    dayMeals.reduce((s, m) => s + Number(m.water_ml || 0), 0)
  );

  const brief: DailyCoachBriefData = {
    headline:
      readinessScore >= 75
        ? "Primed for Productive Training"
        : readinessScore >= 58
          ? "Steady Aerobic Maintenance Day"
          : "Prioritize Recovery & Mobility",
    intensityLabel,
    intensityTone: readinessTone,
    summary: `Recorded telemetry for ${headerLabel} shows ${readinessScore}% readiness after ${formatMinutes(sleepMinutes)} of sleep, resting HR of ${currentRhr} bpm${latest.hrv ? `, HRV ${Math.round(latest.hrv)} ms` : ""}, and ${currentCalories.toLocaleString("en-US")} active kcal burned.`,
    prescription: [
      {
        label: "Primary Session",
        detail:
          dayWorkouts.length > 0
            ? `${dayWorkouts.length} workout${dayWorkouts.length === 1 ? "" : "s"} logged on ${headerLabel} (${dayWorkouts.map((w) => `${w.type} ${w.duration_minutes}m`).slice(0, 2).join(", ")}).`
            : readinessScore >= 75
              ? "40–50 min Zone 2–3 aerobic progression or strength work with full rest intervals."
              : "25–35 min conversational Zone 2 walk or mobility recovery session.",
      },
      {
        label: "Nutrition Snapshot",
        detail:
          dayMeals.length > 0
            ? `${mealCalories.toLocaleString("en-US")} / ${profile.daily_calorie_target.toLocaleString("en-US")} kcal logged (${mealProtein}g protein, ${mealFiber}g fiber).`
            : `No meals logged for ${headerLabel} yet — snap a meal photo in Nutrition for portion feedback against your ${profile.daily_protein_g}g protein & ${profile.daily_fiber_g}g fiber targets.`,
      },
      {
        label: "Recovery Anchor",
        detail:
          sleepMinutes < 420
            ? `Sleep was ${formatMinutes(sleepMinutes)} — aim for an earlier wind-down tonight toward 7.5h+ to rebound readiness.`
            : `Strong ${formatMinutes(sleepMinutes)} sleep foundation — maintain hydration and evening wind-down consistency.`,
      },
    ],
    coachNote: `${latest.date === maxDate ? "Latest day" : "Historical view"} · ${chronological.length}d window`,
    disclaimer: DAILY_COACH_BRIEF.disclaimer,
  };

  return {
    metrics,
    trend,
    brief,
    source: "supabase",
    selectedDate: latest.date,
    minDate,
    maxDate,
    prevDate,
    nextDate,
    rangeDays,
    dayWorkouts,
    dayNutrition: {
      calories: mealCalories,
      protein_g: mealProtein,
      fiber_g: mealFiber,
      water_ml: mealWater,
      mealsCount: dayMeals.length,
      calorieTarget: profile.daily_calorie_target,
      proteinTarget: profile.daily_protein_g,
      fiberTarget: profile.daily_fiber_g,
      waterTarget: profile.daily_water_target_ml ?? 3000,
    },
  };
}

const METRIC_SELECT =
  "date, steps, active_calories, sleep_minutes, resting_hr, avg_hr, hrv, weight_kg";

export async function getDashboardData(options?: {
  date?: string;
  range?: number;
}): Promise<DashboardPayload> {
  const rangeDays: 7 | 14 | 30 =
    options?.range === 14 || options?.range === 30 ? options.range : 7;

  const mockFallback: DashboardPayload = {
    metrics: TODAY_METRICS,
    trend: SEVEN_DAY_TREND,
    brief: DAILY_COACH_BRIEF,
    source: "mock",
    selectedDate: "2026-12-18",
    minDate: "2026-12-12",
    maxDate: "2026-12-18",
    prevDate: null,
    nextDate: null,
    rangeDays,
    dayWorkouts: [],
    dayNutrition: {
      calories: 0,
      protein_g: 0,
      fiber_g: 0,
      water_ml: 0,
      mealsCount: 0,
      calorieTarget: 2200,
      proteinTarget: 150,
      fiberTarget: 35,
      waterTarget: 3000,
    },
  };

  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    return mockFallback;
  }

  try {
    const requested =
      options?.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date)
        ? options.date
        : null;

    if (!requested) {
      // Single parallel round-trip for default `/` load
      const [rowsRes, minRes, profileRes, workoutsRes, mealsRes] =
        await Promise.all([
          supabase
            .from("daily_metrics")
            .select(METRIC_SELECT)
            .order("date", { ascending: false })
            .limit(rangeDays),
          supabase
            .from("daily_metrics")
            .select("date")
            .order("date", { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from("athlete_profile")
            .select("*")
            .eq("id", "default")
            .maybeSingle(),
          supabase
            .from("workouts")
            .select(
              "id, date, type, duration_minutes, calories_burned, avg_hr, notes, exercises_json, total_volume_kg, created_at"
            )
            .order("date", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(15),
          supabase
            .from("meal_logs")
            .select("*")
            .order("date", { ascending: false })
            .order("created_at", { ascending: true })
            .limit(20),
        ]);

      const rowsData = (rowsRes.data ?? []) as DailyMetricRow[];
      if (rowsRes.error || rowsData.length === 0) {
        return mockFallback;
      }

      const activeDate = rowsData[0].date;
      const minDate = minRes.data?.date ?? rowsData[rowsData.length - 1].date;
      const prevDate =
        rowsData.length > 1
          ? rowsData[1].date
          : (
              await supabase
                .from("daily_metrics")
                .select("date")
                .lt("date", activeDate)
                .order("date", { ascending: false })
                .limit(1)
                .maybeSingle()
            ).data?.date ?? null;

      const dayWorkouts = ((workoutsRes.data ?? []) as WorkoutRow[]).filter(
        (w) => w.date === activeDate
      );
      const dayMeals = ((mealsRes.data ?? []) as MealLogRow[]).filter(
        (m) => m.date === activeDate
      );

      return buildLiveDashboard({
        rowsDesc: rowsData,
        minDate,
        maxDate: activeDate,
        prevDate,
        nextDate: null,
        rangeDays,
        dayWorkouts,
        dayMeals,
        profile:
          (profileRes.data as AthleteProfileRow | null) ??
          DEFAULT_ATHLETE_PROFILE,
      });
    }

    // Single parallel round-trip when ?date=YYYY-MM-DD is requested
    const [
      rowsRes,
      minRes,
      maxRes,
      nextRes,
      profileRes,
      workoutsRes,
      mealsRes,
    ] = await Promise.all([
      supabase
        .from("daily_metrics")
        .select(METRIC_SELECT)
        .lte("date", requested)
        .order("date", { ascending: false })
        .limit(rangeDays),
      supabase
        .from("daily_metrics")
        .select("date")
        .order("date", { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("daily_metrics")
        .select("date")
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("daily_metrics")
        .select("date")
        .gt("date", requested)
        .order("date", { ascending: true })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("athlete_profile")
        .select("*")
        .eq("id", "default")
        .maybeSingle(),
      supabase
        .from("workouts")
        .select(
          "id, date, type, duration_minutes, calories_burned, avg_hr, notes, exercises_json, total_volume_kg, created_at"
        )
        .eq("date", requested)
        .order("created_at", { ascending: false }),
      supabase
        .from("meal_logs")
        .select("*")
        .eq("date", requested)
        .order("created_at", { ascending: true }),
    ]);

    let rowsData = (rowsRes.data ?? []) as DailyMetricRow[];
    const minDate = minRes.data?.date;
    const maxDate = maxRes.data?.date;

    if (!minDate || !maxDate) {
      return mockFallback;
    }

    if (rowsData.length === 0) {
      const { data: earliestRows } = await supabase
        .from("daily_metrics")
        .select(METRIC_SELECT)
        .gte("date", minDate)
        .order("date", { ascending: true })
        .limit(rangeDays);
      rowsData = ((earliestRows ?? []) as DailyMetricRow[]).reverse();
      if (rowsData.length === 0) return mockFallback;
    }

    const activeDate = rowsData[0].date;
    const prevDate =
      rowsData.length > 1
        ? rowsData[1].date
        : (
            await supabase
              .from("daily_metrics")
              .select("date")
              .lt("date", activeDate)
              .order("date", { ascending: false })
              .limit(1)
              .maybeSingle()
          ).data?.date ?? null;

    let dayWorkouts = (workoutsRes.data ?? []) as WorkoutRow[];
    let dayMeals = (mealsRes.data ?? []) as MealLogRow[];
    let nextDate = nextRes.data?.date ?? null;

    if (activeDate !== requested) {
      const [wFallback, mFallback, nFallback] = await Promise.all([
        supabase
          .from("workouts")
          .select(
            "id, date, type, duration_minutes, calories_burned, avg_hr, notes, exercises_json, total_volume_kg, created_at"
          )
          .eq("date", activeDate)
          .order("created_at", { ascending: false }),
        supabase
          .from("meal_logs")
          .select("*")
          .eq("date", activeDate)
          .order("created_at", { ascending: true }),
        supabase
          .from("daily_metrics")
          .select("date")
          .gt("date", activeDate)
          .order("date", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ]);
      dayWorkouts = (wFallback.data ?? []) as WorkoutRow[];
      dayMeals = (mFallback.data ?? []) as MealLogRow[];
      nextDate = nFallback.data?.date ?? null;
    }

    return buildLiveDashboard({
      rowsDesc: rowsData,
      minDate,
      maxDate,
      prevDate,
      nextDate,
      rangeDays,
      dayWorkouts,
      dayMeals,
      profile:
        (profileRes.data as AthleteProfileRow | null) ??
        DEFAULT_ATHLETE_PROFILE,
    });
  } catch {
    return mockFallback;
  }
}
