import { AppShell } from "@/components/app-shell";
import { WorkoutsClient } from "@/components/workouts/workouts-client";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type { WorkoutRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  const supabase = getSupabaseServerReadClient();
  let workouts: WorkoutRow[] = [];
  let totalCount = 0;
  let defaultDate = new Date().toISOString().slice(0, 10);

  if (supabase) {
    const [wRes, latestDay] = await Promise.all([
      supabase
        .from("workouts")
        .select(
          "id, date, type, duration_minutes, calories_burned, avg_hr, notes, exercises_json, total_volume_kg, created_at",
          { count: "exact" }
        )
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(60),
      supabase
        .from("daily_metrics")
        .select("date")
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    workouts = (wRes.data ?? []) as WorkoutRow[];
    totalCount = wRes.count ?? workouts.length;
    if (latestDay.data?.date) {
      defaultDate = latestDay.data.date;
    }
  }

  return (
    <AppShell>
      <WorkoutsClient
        initialWorkouts={workouts}
        totalCount={totalCount}
        defaultDate={defaultDate}
      />
    </AppShell>
  );
}
