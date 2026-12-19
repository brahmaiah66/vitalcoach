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
import {
  estimateWorkoutCalories,
  resolveEffectiveActiveCalories,
} from "@/lib/workout-calories";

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

    const [{ data: profileRow }, { data: existingDailyRows }] = await Promise.all([
      supabase
        .from("athlete_profile")
        .select("weight_kg")
        .eq("id", "default")
        .maybeSingle(),
      days.length > 0
        ? supabase
            .from("daily_metrics")
            .select(
              "date, steps, active_calories, sleep_minutes, resting_hr, avg_hr, hrv, weight_kg, raw_json"
            )
            .in(
              "date",
              days.map((d) => d.date)
            )
        : Promise.resolve({
            data: [] as Array<{
              date: string;
              steps: number | null;
              active_calories: number | null;
              sleep_minutes: number | null;
              resting_hr: number | null;
              avg_hr: number | null;
              hrv: number | null;
              weight_kg: number | null;
              raw_json: Record<string, unknown> | null;
            }>,
          }),
    ]);

    const weightFromDays = days.find((d) => typeof d.weight_kg === "number")?.weight_kg;
    const refWeightKg =
      Number(profileRow?.weight_kg ?? weightFromDays ?? existingDailyRows?.find((r) => r.weight_kg)?.weight_kg ?? 80) || 80;

    // Enrich any synced workout missing calories_burned using athlete weight + MET formula
    const enrichedWorkouts = workouts.map((w) => {
      const kcal =
        typeof w.calories_burned === "number" && w.calories_burned > 0
          ? w.calories_burned
          : estimateWorkoutCalories({
              type: w.type,
              durationMinutes: w.duration_minutes,
              avgHr: w.avg_hr,
              weightKg: refWeightKg,
            });
      return { ...w, calories_burned: kcal };
    });

    const workoutCalsByDate = new Map<string, number>();
    for (const w of enrichedWorkouts) {
      workoutCalsByDate.set(
        w.date,
        (workoutCalsByDate.get(w.date) ?? 0) + Number(w.calories_burned || 0)
      );
    }

    const existingMapByDate = new Map<
      string,
      {
        steps: number | null;
        active_calories: number | null;
        sleep_minutes: number | null;
        resting_hr: number | null;
        avg_hr: number | null;
        hrv: number | null;
        weight_kg: number | null;
        raw_json: Record<string, unknown> | null;
      }
    >();
    for (const r of existingDailyRows ?? []) {
      existingMapByDate.set(r.date, {
        steps: r.steps,
        active_calories: r.active_calories,
        sleep_minutes: r.sleep_minutes,
        resting_hr: r.resting_hr,
        avg_hr: r.avg_hr,
        hrv: r.hrv !== null && r.hrv !== undefined ? Number(r.hrv) : null,
        weight_kg: r.weight_kg !== null && r.weight_kg !== undefined ? Number(r.weight_kg) : null,
        raw_json: isPlainObject(r.raw_json) ? r.raw_json : null,
      });
    }

    let upsertedDays: unknown[] = [];

    if (days.length > 0) {
      const rows = days.map((d) => {
        const prev = existingMapByDate.get(d.date);
        const rawCal = d.active_calories ?? prev?.active_calories ?? null;
        const effectiveSteps = d.steps ?? prev?.steps ?? 0;
        const workoutTotal = workoutCalsByDate.get(d.date) ?? 0;
        const resolved = resolveEffectiveActiveCalories({
          rawActiveCalories: rawCal,
          steps: effectiveSteps,
          workoutCaloriesTotal: workoutTotal,
        });
        const shouldPreserveExisting =
          typeof d.active_calories === "number" &&
          d.active_calories < Math.max(25, Math.round(workoutTotal * 0.5), Math.round(effectiveSteps * 0.02)) &&
          typeof prev?.active_calories === "number" &&
          prev.active_calories >= Math.max(100, resolved.kcal);

        const hasNewStages = isPlainObject(d.raw_json) && isPlainObject(d.raw_json.sleep_stages);
        const prevStages =
          prev?.raw_json && isPlainObject(prev.raw_json.sleep_stages)
            ? prev.raw_json.sleep_stages
            : null;

        return {
          date: d.date,
          steps: d.steps !== undefined ? (d.steps === 0 && prev?.steps ? prev.steps : d.steps) : (prev?.steps ?? null),
          active_calories: shouldPreserveExisting
            ? prev!.active_calories!
            : d.active_calories !== undefined || resolved.kcal > 0
              ? resolved.kcal
              : (prev?.active_calories ?? null),
          sleep_minutes:
            d.sleep_minutes !== undefined
              ? typeof prev?.sleep_minutes === "number" && !hasNewStages && prev.sleep_minutes > d.sleep_minutes
                ? prev.sleep_minutes
                : d.sleep_minutes
              : (prev?.sleep_minutes ?? null),
          resting_hr: d.resting_hr ?? prev?.resting_hr ?? null,
          avg_hr: d.avg_hr ?? prev?.avg_hr ?? null,
          hrv: d.hrv ?? prev?.hrv ?? null,
          weight_kg: d.weight_kg ?? prev?.weight_kg ?? null,
          raw_json: {
            ...d.raw_json,
            ...(!hasNewStages && prevStages ? { sleep_stages: prevStages } : {}),
          },
          updated_at: nowIso,
        };
      });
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
    if (enrichedWorkouts.length > 0) {
      const wDates = enrichedWorkouts.map((w) => w.date).sort();
      const { data: existingWorkouts } = await supabase
        .from("workouts")
        .select("id, date, type, duration_minutes, calories_burned, avg_hr")
        .gte("date", wDates[0])
        .lte("date", wDates[wDates.length - 1]);

      const existingMap = new Map<
        string,
        { id: string; calories_burned: number | null; avg_hr: number | null }
      >();
      for (const ew of existingWorkouts ?? []) {
        existingMap.set(`${ew.date}|${ew.type}|${ew.duration_minutes}`, {
          id: ew.id,
          calories_burned: ew.calories_burned,
          avg_hr: ew.avg_hr,
        });
      }

      const toInsert: typeof enrichedWorkouts = [];
      for (const w of enrichedWorkouts) {
        const key = `${w.date}|${w.type}|${w.duration_minutes}`;
        const existing = existingMap.get(key);
        if (!existing) {
          existingMap.set(key, {
            id: "pending",
            calories_burned: w.calories_burned,
            avg_hr: w.avg_hr ?? null,
          });
          toInsert.push(w);
        } else if (
          existing.id !== "pending" &&
          ((!existing.calories_burned || existing.calories_burned <= 0) &&
            w.calories_burned > 0 ||
            (existing.avg_hr === null && w.avg_hr !== undefined))
        ) {
          await supabase
            .from("workouts")
            .update({
              calories_burned:
                existing.calories_burned && existing.calories_burned > 0
                  ? existing.calories_burned
                  : w.calories_burned,
              ...(existing.avg_hr === null && w.avg_hr !== undefined
                ? { avg_hr: w.avg_hr }
                : {}),
            })
            .eq("id", existing.id);
        }
      }

      if (toInsert.length > 0) {
        const { data: workoutData, error: workoutErr } = await supabase
          .from("workouts")
          .insert(toInsert)
          .select("id");

        if (workoutErr) {
          return NextResponse.json(
            { error: "Failed to insert Health Connect workouts", details: workoutErr.message },
            { status: 500 }
          );
        }
        insertedWorkouts = workoutData?.length ?? 0;
      }
    }

    revalidatePath("/");
    revalidatePath("/workouts");
    revalidatePath("/insights");
    revalidatePath("/coach");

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
