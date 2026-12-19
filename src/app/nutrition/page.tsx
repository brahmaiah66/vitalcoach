import { AppShell } from "@/components/app-shell";
import { NutritionClient } from "@/components/nutrition/nutrition-client";
import { DEFAULT_ATHLETE_PROFILE } from "@/lib/ai/grounding";
import { getModelConfigStatus } from "@/lib/ai/provider";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type { AthleteProfileRow, MealLogRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function NutritionPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const params = await searchParams;
  const aiStatus = getModelConfigStatus();
  const supabase = getSupabaseServerReadClient();

  const requestedDate =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
      ? params.date
      : null;

  let selectedDate = requestedDate ?? new Date().toISOString().slice(0, 10);
  let meals: MealLogRow[] = [];
  let profile: AthleteProfileRow = DEFAULT_ATHLETE_PROFILE;
  let activeBurnKcal: number | null = null;
  let loggedDates: string[] = [];

  if (supabase) {
    // Single parallel round-trip
    const [metricRes, profileRes, mealsRes, recentMealDatesRes] = await Promise.all([
      requestedDate
        ? supabase
            .from("daily_metrics")
            .select("date, active_calories")
            .eq("date", requestedDate)
            .maybeSingle()
        : supabase
            .from("daily_metrics")
            .select("date, active_calories")
            .order("date", { ascending: false })
            .limit(1)
            .maybeSingle(),
      supabase
        .from("athlete_profile")
        .select("*")
        .eq("id", "default")
        .maybeSingle(),
      requestedDate
        ? supabase
            .from("meal_logs")
            .select("*")
            .eq("date", requestedDate)
            .order("created_at", { ascending: true })
        : supabase
            .from("meal_logs")
            .select("*")
            .order("date", { ascending: false })
            .order("created_at", { ascending: true })
            .limit(30),
      supabase
        .from("meal_logs")
        .select("date")
        .order("date", { ascending: false })
        .limit(40),
    ]);

    const rawMeals = (mealsRes.data ?? []) as MealLogRow[];
    const latestMetricDate = metricRes.data?.date ?? null;
    const latestMealDate = rawMeals[0]?.date ?? null;
    if (!requestedDate) {
      if (latestMetricDate && latestMealDate) {
        selectedDate = latestMealDate > latestMetricDate ? latestMealDate : latestMetricDate;
      } else {
        selectedDate = latestMetricDate ?? latestMealDate ?? selectedDate;
      }
    }

    loggedDates = Array.from(
      new Set((recentMealDatesRes.data ?? []).map((r) => r.date as string))
    ).slice(0, 7);

    if (profileRes.data) {
      profile = profileRes.data as AthleteProfileRow;
    }
    activeBurnKcal = metricRes.data?.active_calories ?? null;

    meals = requestedDate
      ? rawMeals
      : rawMeals.filter((m) => m.date === selectedDate);
  }

  return (
    <AppShell>
      <NutritionClient
        selectedDate={selectedDate}
        initialMeals={meals}
        profile={profile}
        activeBurnKcal={activeBurnKcal}
        aiStatus={aiStatus}
        loggedDates={loggedDates}
      />
    </AppShell>
  );
}
