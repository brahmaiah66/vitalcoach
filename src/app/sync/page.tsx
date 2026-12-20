import { AppShell } from "@/components/app-shell";
import { SyncClient, type SyncPageInitialState } from "@/components/sync/sync-client";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function resolveCloudEdgeBase(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url) return null;
  try {
    return `${new URL(url).origin}/functions/v1`;
  } catch {
    return null;
  }
}

export default async function SyncPage() {
  const ingestKeyConfigured = Boolean(process.env.INGEST_API_KEY?.trim());
  const cloudEdgeBase = resolveCloudEdgeBase();
  const supabase = getSupabaseServerReadClient();

  let initial: SyncPageInitialState = {
    supabaseConnected: false,
    ingestKeyConfigured,
    totalDaysCount: 0,
    totalWorkoutsCount: 0,
    latestDate: null,
    latestUpdatedAt: null,
    cloudEdgeBase,
    todayMetrics: null,
  };

  if (supabase) {
    const [daysRes, workoutsRes, latestRes] = await Promise.all([
      supabase.from("daily_metrics").select("date", { count: "exact", head: true }),
      supabase.from("workouts").select("id", { count: "exact", head: true }),
      supabase
        .from("daily_metrics")
        .select("date, steps, active_calories, sleep_minutes, resting_hr, hrv, updated_at")
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    initial = {
      supabaseConnected: !daysRes.error,
      ingestKeyConfigured,
      totalDaysCount: daysRes.count ?? 0,
      totalWorkoutsCount: workoutsRes.count ?? 0,
      latestDate: latestRes.data?.date ?? null,
      latestUpdatedAt: latestRes.data?.updated_at ?? null,
      cloudEdgeBase,
      todayMetrics: latestRes.data
        ? {
            date: latestRes.data.date,
            steps: latestRes.data.steps,
            active_calories: latestRes.data.active_calories,
            sleep_minutes: latestRes.data.sleep_minutes,
            resting_hr: latestRes.data.resting_hr,
            hrv: latestRes.data.hrv !== null ? Number(latestRes.data.hrv) : null,
          }
        : null,
    };
  }

  return (
    <AppShell>
      <SyncClient initial={initial} />
    </AppShell>
  );
}
