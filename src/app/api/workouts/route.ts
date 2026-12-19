import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSupabaseAdminClient,
  getSupabaseServerReadClient,
} from "@/lib/supabase/server";

const ExerciseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sets: z.number().int().min(1).max(50),
  reps: z.number().int().min(1).max(200),
  weight_kg: z.number().min(0).max(1000).default(0),
  rpe: z.number().min(1).max(10).nullable().optional(),
});

const CreateWorkoutSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.string().trim().min(1).max(80),
  duration_minutes: z.number().int().min(1).max(1440),
  calories_burned: z.number().int().min(0).max(10000).nullable().optional(),
  avg_hr: z.number().int().min(30).max(240).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  exercises_json: z.array(ExerciseSchema).max(40).default([]),
});

const UpdateWorkoutExercisesSchema = z.object({
  id: z.string().uuid(),
  exercises_json: z.array(ExerciseSchema).max(40),
  notes: z.string().trim().max(500).nullable().optional(),
});

function computeVolumeKg(
  exercises: Array<{ sets: number; reps: number; weight_kg: number }>
): number {
  return Number(
    exercises
      .reduce(
        (sum, ex) =>
          sum +
          Number(ex.sets || 0) * Number(ex.reps || 0) * Number(ex.weight_kg || 0),
        0
      )
      .toFixed(1)
  );
}

export async function GET(request: NextRequest) {
  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    return NextResponse.json({ workouts: [], total: 0 });
  }

  const { searchParams } = new URL(request.url);
  const typeFilter = searchParams.get("type")?.trim();
  const daysParam = Number(searchParams.get("days") ?? "30");
  const limitParam = Math.min(500, Math.max(1, Number(searchParams.get("limit") ?? "100")));

  let query = supabase
    .from("workouts")
    .select(
      "id, date, type, duration_minutes, calories_burned, avg_hr, notes, exercises_json, total_volume_kg, created_at",
      { count: "exact" }
    )
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limitParam);

  if (typeFilter && typeFilter !== "all") {
    query = query.ilike("type", `%${typeFilter}%`);
  }

  if (Number.isFinite(daysParam) && daysParam > 0) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysParam);
    query = query.gte("date", cutoff.toISOString().slice(0, 10));
  }

  const { data, count, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: "Failed to fetch workouts", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    workouts: data ?? [],
    total: count ?? data?.length ?? 0,
  });
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = CreateWorkoutSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid workout payload", details: parsed.error.flatten() },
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
    .from("workouts")
    .insert({
      ...parsed.data,
      calories_burned: parsed.data.calories_burned ?? null,
      avg_hr: parsed.data.avg_hr ?? null,
      notes: parsed.data.notes || null,
      exercises_json: parsed.data.exercises_json,
      total_volume_kg: computeVolumeKg(parsed.data.exercises_json),
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save workout", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/workouts");
  revalidatePath("/insights");
  revalidatePath("/coach");

  return NextResponse.json({ ok: true, workout: data }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Missing workout id" }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service credentials are not configured" },
      { status: 503 }
    );
  }

  const { error } = await supabase.from("workouts").delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { error: "Failed to delete workout", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/workouts");
  revalidatePath("/insights");

  return NextResponse.json({ ok: true });
}

export async function PATCH(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = UpdateWorkoutExercisesSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid exercise update payload", details: parsed.error.flatten() },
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

  const volumeKg = computeVolumeKg(parsed.data.exercises_json);
  const updateFields: Record<string, unknown> = {
    exercises_json: parsed.data.exercises_json,
    total_volume_kg: volumeKg,
  };
  if (parsed.data.notes !== undefined) {
    updateFields.notes = parsed.data.notes || null;
  }

  const { data, error } = await supabase
    .from("workouts")
    .update(updateFields)
    .eq("id", parsed.data.id)
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to update workout exercises", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/workouts");
  revalidatePath("/insights");
  revalidatePath("/coach");

  return NextResponse.json({ ok: true, workout: data });
}
