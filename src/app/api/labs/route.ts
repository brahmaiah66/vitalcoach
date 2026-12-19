import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deriveLabActionPlan } from "@/lib/analytics/lab-action-plan";
import {
  getSupabaseAdminClient,
  getSupabaseServerReadClient,
} from "@/lib/supabase/server";
import type { LabReportRow } from "@/lib/supabase/types";

const BiomarkerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  value: z.string().trim().min(1).max(60),
  unit: z.string().trim().max(40).default(""),
  referenceRange: z.string().trim().max(80).default(""),
  status: z.enum(["optimal", "borderline", "out_of_range"]).default("optimal"),
  note: z.string().trim().max(300).optional(),
});

const CreateLabReportSchema = z.object({
  report_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lab_name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  biomarkers_json: z.array(BiomarkerSchema).min(1),
  summary: z.string().trim().max(2000).nullable().optional(),
  file_name: z.string().trim().max(200).nullable().optional(),
});

export async function GET() {
  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    return NextResponse.json({ reports: [] });
  }

  const { data, error } = await supabase
    .from("lab_reports")
    .select("*")
    .order("report_date", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json(
      { error: "Failed to fetch lab reports", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ reports: data ?? [] });
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = CreateLabReportSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lab report payload", details: parsed.error.flatten() },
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

  const derivedPlan = deriveLabActionPlan({
    id: "pending",
    report_date: parsed.data.report_date,
    lab_name: parsed.data.lab_name,
    category: parsed.data.category,
    biomarkers_json: parsed.data.biomarkers_json,
    summary: parsed.data.summary ?? null,
    file_name: parsed.data.file_name ?? null,
    created_at: new Date().toISOString(),
  } as LabReportRow);

  const { data, error } = await supabase
    .from("lab_reports")
    .insert({
      ...parsed.data,
      action_plan_json: derivedPlan ?? {},
      summary: parsed.data.summary ?? null,
      file_name: parsed.data.file_name ?? null,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to save lab report", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/labs");
  revalidatePath("/coach");
  revalidatePath("/insights");

  return NextResponse.json({ ok: true, report: data }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Missing report id" }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service credentials are not configured" },
      { status: 503 }
    );
  }

  const { error } = await supabase.from("lab_reports").delete().eq("id", id);
  if (error) {
    return NextResponse.json(
      { error: "Failed to delete lab report", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");
  revalidatePath("/labs");
  revalidatePath("/coach");
  revalidatePath("/insights");

  return NextResponse.json({ ok: true });
}
