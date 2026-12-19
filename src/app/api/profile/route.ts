import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_ATHLETE_PROFILE } from "@/lib/ai/grounding";
import {
  getSupabaseAdminClient,
  getSupabaseServerReadClient,
} from "@/lib/supabase/server";

const ProfileSchema = z.object({
  display_name: z.string().trim().min(1).max(80),
  height_cm: z.number().positive().max(260).nullable().optional(),
  weight_kg: z.number().positive().max(400).nullable().optional(),
  goal_weight_kg: z.number().positive().max(400).nullable().optional(),
  primary_goal: z.enum(["fat_loss", "maintenance", "recomposition", "endurance"]),
  daily_calorie_target: z.number().int().min(800).max(8000),
  daily_protein_g: z.number().int().min(20).max(500),
  daily_fiber_g: z.number().int().min(5).max(150),
  daily_water_target_ml: z.number().int().min(500).max(10000).default(3000),
  daily_step_target: z.number().int().min(1000).max(50000),
  dietary_notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET() {
  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    return NextResponse.json({
      profile: DEFAULT_ATHLETE_PROFILE,
      customized: false,
    });
  }

  const { data, error } = await supabase
    .from("athlete_profile")
    .select("*")
    .eq("id", "default")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Failed to read athlete profile", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    profile: data ?? DEFAULT_ATHLETE_PROFILE,
    customized: Boolean(data),
  });
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid athlete profile payload", details: parsed.error.flatten() },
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

  const row = {
    id: "default",
    ...parsed.data,
    dietary_notes: parsed.data.dietary_notes || null,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("athlete_profile")
    .upsert(row, { onConflict: "id" })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save athlete profile", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/settings");
  revalidatePath("/nutrition");
  revalidatePath("/coach");

  return NextResponse.json({ ok: true, profile: data });
}
