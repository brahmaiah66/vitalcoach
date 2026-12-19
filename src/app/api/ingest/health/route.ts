import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import {
  isHealthConnectBatchPayload,
  isPlainObject,
  isValidIsoDate,
  normalizeHealthConnectBatch,
} from "@/lib/health-connect";
import { getSupabaseAdminClient } from "@/lib/supabase/server";

type NumericFieldRule = {
  integer: boolean;
  min: number;
};

const METRIC_FIELD_RULES: Record<string, NumericFieldRule> = {
  steps: { integer: true, min: 0 },
  active_calories: { integer: true, min: 0 },
  sleep_minutes: { integer: true, min: 0 },
  resting_hr: { integer: true, min: 1 },
  avg_hr: { integer: true, min: 1 },
  hrv: { integer: false, min: 0 },
  weight_kg: { integer: false, min: 0.01 },
};

function isValidBearerToken(authHeader: string | null, expected: string): boolean {
  if (!authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const providedBuf = Buffer.from(match[1].trim(), "utf8");
  const expectedBuf = Buffer.from(expected.trim(), "utf8");
  if (providedBuf.length !== expectedBuf.length) return false;

  return timingSafeEqual(providedBuf, expectedBuf);
}

export async function POST(request: NextRequest) {
  const configuredKey = process.env.INGEST_API_KEY?.trim();
  if (!configuredKey) {
    return NextResponse.json(
      { error: "Server INGEST_API_KEY is not configured" },
      { status: 500 }
    );
  }

  if (!isValidBearerToken(request.headers.get("authorization"), configuredKey)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const supabase = getSupabaseAdminClient();

  if (isHealthConnectBatchPayload(body)) {
    const { days, workouts } = normalizeHealthConnectBatch(body);
    if (days.length === 0 && workouts.length === 0) {
      return NextResponse.json(
        { error: "No valid Health Connect records with dates found in payload" },
        { status: 400 }
      );
    }

    if (!supabase) {
      return NextResponse.json(
        {
          error:
            "Supabase server credentials (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured",
        },
        { status: 503 }
      );
    }

    const nowIso = new Date().toISOString();
    let upsertedDays: unknown[] = [];

    if (days.length > 0) {
      const rows = days.map((d) => ({ ...d, updated_at: nowIso }));
      const { data, error } = await supabase
        .from("daily_metrics")
        .upsert(rows, { onConflict: "date" })
        .select();

      if (error) {
        return NextResponse.json(
          { error: "Failed to upsert Health Connect daily_metrics", details: error.message },
          { status: 500 }
        );
      }
      upsertedDays = data ?? [];
    }

    let insertedWorkouts = 0;
    if (workouts.length > 0) {
      const { data: workoutData, error: workoutErr } = await supabase
        .from("workouts")
        .insert(workouts)
        .select("id");

      if (workoutErr) {
        return NextResponse.json(
          { error: "Failed to insert Health Connect workouts", details: workoutErr.message },
          { status: 500 }
        );
      }
      insertedWorkouts = workoutData?.length ?? 0;
    }

    revalidatePath("/");

    return NextResponse.json(
      {
        ok: true,
        mode: "health_connect",
        daysUpserted: upsertedDays.length,
        workoutsInserted: insertedWorkouts,
        data: upsertedDays,
      },
      { status: 200 }
    );
  }

  if (!isPlainObject(body)) {
    return NextResponse.json(
      { error: "Payload must be a JSON object or Health Connect record batch" },
      { status: 400 }
    );
  }

  if (!isValidIsoDate(body.date)) {
    return NextResponse.json(
      { error: "Field 'date' is required and must be a valid YYYY-MM-DD date" },
      { status: 400 }
    );
  }

  const upsertRow: Record<string, unknown> = {
    date: body.date,
    raw_json: isPlainObject(body.raw_json) ? body.raw_json : body,
    updated_at: new Date().toISOString(),
  };

  for (const [field, rule] of Object.entries(METRIC_FIELD_RULES)) {
    const val = body[field];
    if (val === undefined || val === null) continue;

    if (typeof val !== "number" || !Number.isFinite(val)) {
      return NextResponse.json(
        { error: `Field '${field}' must be a finite number` },
        { status: 400 }
      );
    }
    if (rule.integer && !Number.isInteger(val)) {
      return NextResponse.json(
        { error: `Field '${field}' must be an integer` },
        { status: 400 }
      );
    }
    if (val < rule.min) {
      return NextResponse.json(
        { error: `Field '${field}' must be >= ${rule.min}` },
        { status: 400 }
      );
    }

    upsertRow[field] = val;
  }

  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Supabase server credentials (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are not configured",
      },
      { status: 503 }
    );
  }

  const { data, error } = await supabase
    .from("daily_metrics")
    .upsert(upsertRow, { onConflict: "date" })
    .select()
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Failed to upsert daily_metrics", details: error.message },
      { status: 500 }
    );
  }

  revalidatePath("/");

  return NextResponse.json({ ok: true, data }, { status: 200 });
}
