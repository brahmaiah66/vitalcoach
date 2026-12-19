import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSupabaseAdminClient,
  getSupabaseServerReadClient,
} from "@/lib/supabase/server";
import {
  resolveEffectiveActiveCalories,
  resolveWorkoutDisplayCalories,
} from "@/lib/workout-calories";

const ManualMealSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meal_type: z.enum(["breakfast", "lunch", "dinner", "snack", "drink"]),
  description: z.string().trim().min(1).max(300),
  calories: z.number().int().min(0).max(6000).default(0),
  protein_g: z.number().min(0).max(500).default(0),
  carbs_g: z.number().min(0).max(800).default(0),
  fat_g: z.number().min(0).max(500).default(0),
  fiber_g: z.number().min(0).max(200).default(0),
  water_ml: z.number().int().min(0).max(5000).default(0),
  coach_recommendation: z.string().trim().max(1500).nullable().optional(),
});

export async function GET(request: NextRequest) {
  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    return NextResponse.json({ meals: [] });
  }

  const date = new URL(request.url).searchParams.get("date")?.trim();
  let query = supabase
    .from("meal_logs")
    .select("*")
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);

  if (date) {
    query = query.eq("date", date);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: "Failed to fetch meal logs", details: error.message },
      { status: 500 }
    );
  }

  let activeBurnKcal: number | null = null;
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [mRes, wRes, pRes] = await Promise.all([
      supabase
        .from("daily_metrics")
        .select("steps, active_calories")
        .eq("date", date)
        .maybeSingle(),
      supabase
        .from("workouts")
        .select("type, duration_minutes, calories_burned, avg_hr")
        .eq("date", date),
      supabase
        .from("athlete_profile")
        .select("weight_kg")
        .eq("id", "default")
        .maybeSingle(),
    ]);
    const wTotal = (wRes.data ?? []).reduce(
      (s, w) => s + resolveWorkoutDisplayCalories(w, pRes.data?.weight_kg).kcal,
      0
    );
    if (mRes.data || wTotal > 0) {
      const resolved = resolveEffectiveActiveCalories({
        rawActiveCalories: mRes.data?.active_calories,
        steps: mRes.data?.steps,
        workoutCaloriesTotal: wTotal,
      });
      activeBurnKcal = resolved.kcal > 0 ? resolved.kcal : null;
    }
  }

  return NextResponse.json({ meals: data ?? [], activeBurnKcal });
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ManualMealSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid meal log payload", details: parsed.error.flatten() },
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

  const { data, error } = await supabase
    .from("meal_logs")
    .insert({
      ...parsed.data,
      items_json: [],
      verdict: "on_target",
      coach_recommendation: parsed.data.coach_recommendation ?? null,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save meal log", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/nutrition");
  revalidatePath("/coach");

  return NextResponse.json({ ok: true, meal: data }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Missing meal id" }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service credentials are not configured" },
      { status: 503 }
    );
  }

  const { error } = await supabase.from("meal_logs").delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { error: "Failed to delete meal log", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/nutrition");
  revalidatePath("/coach");
  revalidatePath("/insights");

  return NextResponse.json({ ok: true });
}
