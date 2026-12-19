import { AppShell } from "@/components/app-shell";
import { CoachClient } from "@/components/coach/coach-client";
import { getModelConfigStatus } from "@/lib/ai/provider";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type { CoachMessageRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function CoachPage() {
  const aiStatus = getModelConfigStatus();
  const supabase = getSupabaseServerReadClient();

  let messages: CoachMessageRow[] = [];
  let groundingSummary = {
    latestDate: null as string | null,
    daysCount: 0,
    workoutsCount: 0,
    mealsTodayCount: 0,
    labsCount: 0,
  };

  if (supabase) {
    // Single parallel round-trip
    const [msgRes, daysRes, latestRes, workoutsRes, labsRes, recentMealsRes] =
      await Promise.all([
        supabase
          .from("coach_messages")
          .select("id, role, content, created_at")
          .order("created_at", { ascending: true })
          .limit(60),
        supabase
          .from("daily_metrics")
          .select("date", { count: "exact", head: true }),
        supabase
          .from("daily_metrics")
          .select("date")
          .order("date", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("workouts")
          .select("id", { count: "exact", head: true }),
        supabase
          .from("lab_reports")
          .select("id", { count: "exact", head: true }),
        supabase
          .from("meal_logs")
          .select("date")
          .order("date", { ascending: false })
          .limit(30),
      ]);

    const latestDate = latestRes.data?.date ?? null;
    const mealsTodayCount = latestDate
      ? (recentMealsRes.data ?? []).filter((m) => m.date === latestDate).length
      : 0;

    messages = (msgRes.data ?? []) as CoachMessageRow[];
    groundingSummary = {
      latestDate,
      daysCount: daysRes.count ?? 0,
      workoutsCount: workoutsRes.count ?? 0,
      mealsTodayCount,
      labsCount: labsRes.count ?? 0,
    };
  }

  return (
    <AppShell>
      <CoachClient
        initialMessages={messages}
        aiStatus={aiStatus}
        groundingSummary={groundingSummary}
      />
    </AppShell>
  );
}
