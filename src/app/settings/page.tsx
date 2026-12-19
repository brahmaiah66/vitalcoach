import { AppShell } from "@/components/app-shell";
import { AthleteProfileCard } from "@/components/settings/athlete-profile-card";
import { SamsungSyncPanel } from "@/components/settings/samsung-sync-panel";
import { DEFAULT_ATHLETE_PROFILE } from "@/lib/ai/grounding";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type { AthleteProfileRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

async function getSettingsData() {
  const ingestKeyConfigured = Boolean(process.env.INGEST_API_KEY?.trim());
  const supabase = getSupabaseServerReadClient();

  if (!supabase) {
    return {
      stats: {
        supabaseConnected: false,
        ingestKeyConfigured,
        totalDaysCount: 0,
        totalWorkoutsCount: 0,
        latestDate: null,
      },
      profile: DEFAULT_ATHLETE_PROFILE,
      profileCustomized: false,
    };
  }

  try {
    const [daysRes, latestRes, workoutsRes, profileRes] = await Promise.all([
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
        .from("athlete_profile")
        .select("*")
        .eq("id", "default")
        .maybeSingle(),
    ]);

    return {
      stats: {
        supabaseConnected: !daysRes.error,
        ingestKeyConfigured,
        totalDaysCount: daysRes.count ?? 0,
        totalWorkoutsCount: workoutsRes.count ?? 0,
        latestDate: latestRes.data?.date ?? null,
      },
      profile:
        (profileRes.data as AthleteProfileRow | null) ?? DEFAULT_ATHLETE_PROFILE,
      profileCustomized: Boolean(profileRes.data),
    };
  } catch {
    return {
      stats: {
        supabaseConnected: false,
        ingestKeyConfigured,
        totalDaysCount: 0,
        totalWorkoutsCount: 0,
        latestDate: null,
      },
      profile: DEFAULT_ATHLETE_PROFILE,
      profileCustomized: false,
    };
  }
}

export default async function SettingsPage() {
  const { stats, profile, profileCustomized } = await getSettingsData();

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
            Profile, Goals &amp; Wearable Sync
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Settings
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Customize your body targets for grounded coaching and manage Samsung
            Galaxy Watch LTE data sync.
          </p>
        </div>

        <AthleteProfileCard
          initialProfile={profile}
          customized={profileCustomized}
        />

        <SamsungSyncPanel stats={stats} />
      </div>
    </AppShell>
  );
}
