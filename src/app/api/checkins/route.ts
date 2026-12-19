import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSupabaseAdminClient,
  getSupabaseServerReadClient,
} from "@/lib/supabase/server";

const CheckinSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  energy_rating: z.number().int().min(1).max(5).nullable().optional(),
  stress_rating: z.number().int().min(1).max(5).nullable().optional(),
  soreness_rating: z.number().int().min(1).max(5).nullable().optional(),
  bp_systolic: z.number().int().min(60).max(260).nullable().optional(),
  bp_diastolic: z.number().int().min(40).max(160).nullable().optional(),
  spo2_percent: z.number().min(70).max(100).nullable().optional(),
  tags_json: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET(request: NextRequest) {
  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    return NextResponse.json({ checkins: [] });
  }

  const date = new URL(request.url).searchParams.get("date")?.trim();
  let query = supabase
    .from("daily_checkins")
    .select("*")
    .order("date", { ascending: false })
    .limit(30);

  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    query = query.eq("date", date);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: "Failed to fetch daily check-ins", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ checkins: data ?? [] });
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = CheckinSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid check-in payload", details: parsed.error.flatten() },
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
    date: parsed.data.date,
    energy_rating: parsed.data.energy_rating ?? null,
    stress_rating: parsed.data.stress_rating ?? null,
    soreness_rating: parsed.data.soreness_rating ?? null,
    bp_systolic: parsed.data.bp_systolic ?? null,
    bp_diastolic: parsed.data.bp_diastolic ?? null,
    spo2_percent: parsed.data.spo2_percent ?? null,
    tags_json: parsed.data.tags_json,
    notes: parsed.data.notes || null,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("daily_checkins")
    .upsert(row, { onConflict: "date" })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save daily check-in", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/insights");
  revalidatePath("/coach");

  return NextResponse.json({ ok: true, checkin: data });
}
