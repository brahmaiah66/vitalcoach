import {
  computePerformanceInsights,
  type PerformanceInsightsBundle,
} from "@/lib/analytics/performance-engine";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type {
  DailyCheckinRow,
  DailyMetricRow,
  MealLogRow,
  WorkoutRow,
} from "@/lib/supabase/types";

export interface InsightsPageData {
  bundle: PerformanceInsightsBundle;
  selectedDate: string;
  minDate: string;
  maxDate: string;
  prevDate: string | null;
  nextDate: string | null;
}

export async function loadPerformanceInsights(
  daysWindow = 42,
  requestedDate?: string | null
): Promise<InsightsPageData> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const validRequested =
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
      ? requestedDate
      : null;

  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    const empty = computePerformanceInsights({
      metricsDesc: [],
      workouts: [],
      meals: [],
      checkins: [],
    });
    return {
      bundle: empty,
      selectedDate: validRequested ?? todayIso,
      minDate: validRequested ?? todayIso,
      maxDate: validRequested ?? todayIso,
      prevDate: null,
      nextDate: null,
    };
  }

  let metricsQuery = supabase
    .from("daily_metrics")
    .select(
      "date, steps, active_calories, sleep_minutes, resting_hr, avg_hr, hrv, weight_kg"
    )
    .order("date", { ascending: false })
    .limit(daysWindow);

  if (validRequested) {
    metricsQuery = metricsQuery.lte("date", validRequested);
  }

  const [metricsRes, minRes, maxRes, nextRes, workoutsRes, mealsRes, checkinsRes] =
    await Promise.all([
      metricsQuery,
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
      validRequested
        ? supabase
            .from("daily_metrics")
            .select("date")
            .gt("date", validRequested)
            .order("date", { ascending: true })
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("workouts")
        .select(
          "id, date, type, duration_minutes, calories_burned, avg_hr, notes, exercises_json, total_volume_kg, created_at"
        )
        .order("date", { ascending: false })
        .limit(200),
      supabase
        .from("meal_logs")
        .select("id, date, meal_type, calories, protein_g, fiber_g, water_ml, created_at")
        .order("date", { ascending: false })
        .limit(300),
      supabase
        .from("daily_checkins")
        .select("*")
        .order("date", { ascending: false })
        .limit(daysWindow),
    ]);

  const metricsDesc = (metricsRes.data ?? []) as DailyMetricRow[];
  const minDate = minRes.data?.date ?? metricsDesc[metricsDesc.length - 1]?.date ?? todayIso;
  const maxDate = maxRes.data?.date ?? metricsDesc[0]?.date ?? todayIso;
  const activeDate = metricsDesc[0]?.date ?? validRequested ?? maxDate;

  const prevDate =
    metricsDesc.length > 1
      ? metricsDesc[1].date
      : (
          await supabase
            .from("daily_metrics")
            .select("date")
            .lt("date", activeDate)
            .order("date", { ascending: false })
            .limit(1)
            .maybeSingle()
        ).data?.date ?? null;

  const nextDate =
    activeDate === maxDate
      ? null
      : nextRes.data?.date ??
        (
          await supabase
            .from("daily_metrics")
            .select("date")
            .gt("date", activeDate)
            .order("date", { ascending: true })
            .limit(1)
            .maybeSingle()
        ).data?.date ??
        null;

  const bundle = computePerformanceInsights({
    metricsDesc,
    workouts: (workoutsRes.data ?? []) as WorkoutRow[],
    meals: (mealsRes.data ?? []) as MealLogRow[],
    checkins: (checkinsRes.data ?? []) as DailyCheckinRow[],
  });

  return {
    bundle,
    selectedDate: activeDate,
    minDate,
    maxDate,
    prevDate,
    nextDate,
  };
}
