import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSupabaseAdminClient,
  getSupabaseServerReadClient,
} from "@/lib/supabase/server";
import { resolveEffectiveActiveCalories } from "@/lib/workout-calories";

const ManualSyncSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  steps: z.number().int().min(0).max(150000).nullable().optional(),
  active_calories: z.number().int().min(0).max(15000).nullable().optional(),
  sleep_minutes: z.number().int().min(0).max(1440).nullable().optional(),
  resting_hr: z.number().int().min(25).max(220).nullable().optional(),
  avg_hr: z.number().int().min(25).max(230).nullable().optional(),
  hrv: z.number().min(0).max(300).nullable().optional(),
  weight_kg: z.number().min(20).max(350).nullable().optional(),
});

function resolveCloudEdgeBase(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url) return null;
  try {
    const u = new URL(url);
    return `${u.origin}/functions/v1`;
  } catch {
    return null;
  }
}

export async function GET() {
  const supabase = getSupabaseServerReadClient();
  const cloudEdgeBase = resolveCloudEdgeBase();
  const ingestKeyConfigured = Boolean(process.env.INGEST_API_KEY?.trim());

  if (!supabase) {
    return NextResponse.json({
      supabaseConnected: false,
      ingestKeyConfigured,
      totalDaysCount: 0,
      totalWorkoutsCount: 0,
      latestDate: null,
      latestUpdatedAt: null,
      latestRow: null,
      cloudEdgeBase,
    });
  }

  const [daysRes, workoutsRes, latestRes] = await Promise.all([
    supabase.from("daily_metrics").select("date", { count: "exact", head: true }),
    supabase.from("workouts").select("id", { count: "exact", head: true }),
    supabase
      .from("daily_metrics")
      .select(
        "date, steps, active_calories, sleep_minutes, resting_hr, avg_hr, hrv, weight_kg, raw_json, updated_at"
      )
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return NextResponse.json({
    supabaseConnected: !daysRes.error,
    ingestKeyConfigured,
    totalDaysCount: daysRes.count ?? 0,
    totalWorkoutsCount: workoutsRes.count ?? 0,
    latestDate: latestRes.data?.date ?? null,
    latestUpdatedAt: latestRes.data?.updated_at ?? null,
    latestRow: latestRes.data ?? null,
    cloudEdgeBase,
  });
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ManualSyncSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid sync telemetry values", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service credentials are not configured" },
      { status: 503 }
    );
  }

  const d = parsed.data;
  const [{ data: existing }, { data: dayWorkouts }] = await Promise.all([
    supabase
      .from("daily_metrics")
      .select("*")
      .eq("date", d.date)
      .maybeSingle(),
    supabase
      .from("workouts")
      .select("calories_burned")
      .eq("date", d.date),
  ]);

  const workoutCals = (dayWorkouts ?? []).reduce(
    (s, w) => s + Number(w.calories_burned || 0),
    0
  );

  const mergedSteps = d.steps ?? existing?.steps ?? null;
  const rawCal = d.active_calories ?? existing?.active_calories ?? null;
  const resolvedCal =
    rawCal !== null || mergedSteps !== null
      ? resolveEffectiveActiveCalories({
          rawActiveCalories: rawCal,
          steps: mergedSteps,
          workoutCaloriesTotal: workoutCals,
        }).kcal
      : null;

  const row = {
    date: d.date,
    steps: mergedSteps,
    active_calories: resolvedCal,
    sleep_minutes: d.sleep_minutes ?? existing?.sleep_minutes ?? null,
    resting_hr: d.resting_hr ?? existing?.resting_hr ?? null,
    avg_hr: d.avg_hr ?? existing?.avg_hr ?? null,
    hrv: d.hrv ?? existing?.hrv ?? null,
    weight_kg: d.weight_kg ?? existing?.weight_kg ?? null,
    raw_json: {
      ...(existing?.raw_json && typeof existing.raw_json === "object"
        ? existing.raw_json
        : {}),
      source: "manual_web_sync",
    },
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("daily_metrics")
    .upsert(row, { onConflict: "date" })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save telemetry", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/sync");
  revalidatePath("/insights");
  revalidatePath("/nutrition");
  revalidatePath("/coach");
  revalidatePath("/settings");

  return NextResponse.json({ ok: true, row: data });
}
