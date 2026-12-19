import { NextResponse } from "next/server";
import { computePerformanceInsights } from "@/lib/analytics/performance-engine";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type {
  DailyCheckinRow,
  DailyMetricRow,
  MealLogRow,
  WorkoutRow,
} from "@/lib/supabase/types";

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET() {
  const supabase = getSupabaseServerReadClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase not configured" },
      { status: 503 }
    );
  }

  const [metricsRes, workoutsRes, mealsRes, checkinsRes] = await Promise.all([
    supabase
      .from("daily_metrics")
      .select("date, steps, active_calories, sleep_minutes, resting_hr, avg_hr, hrv, weight_kg")
      .order("date", { ascending: false })
      .limit(90),
    supabase
      .from("workouts")
      .select("id, date, type, duration_minutes, calories_burned, avg_hr, total_volume_kg")
      .order("date", { ascending: false })
      .limit(250),
    supabase
      .from("meal_logs")
      .select("date, calories, protein_g, fiber_g, water_ml")
      .order("date", { ascending: false })
      .limit(400),
    supabase
      .from("daily_checkins")
      .select("*")
      .order("date", { ascending: false })
      .limit(90),
  ]);

  const metrics = (metricsRes.data ?? []) as DailyMetricRow[];
  const workouts = (workoutsRes.data ?? []) as WorkoutRow[];
  const meals = (mealsRes.data ?? []) as MealLogRow[];
  const checkins = (checkinsRes.data ?? []) as DailyCheckinRow[];

  const bundle = computePerformanceInsights({
    metricsDesc: metrics,
    workouts,
    meals,
    checkins,
  });

  const metricByDate = new Map(metrics.map((m) => [m.date, m]));
  const checkinByDate = new Map(checkins.map((c) => [c.date, c]));
  const historyByDate = new Map(bundle.history.map((h) => [h.date, h]));

  const header = [
    "Date",
    "Steps",
    "Active_Calories_kcal",
    "Sleep_Minutes",
    "Resting_HR_bpm",
    "Avg_HR_bpm",
    "HRV_ms",
    "Weight_kg",
    "Body_Battery_Pct",
    "Stress_Index_Pct",
    "Cognitive_Focus_Pct",
    "Readiness_Pct",
    "Daily_Strain_0_21",
    "BP_Systolic_mmHg",
    "BP_Diastolic_mmHg",
    "SpO2_Pct",
    "Journal_Tags",
    "Notes",
  ];

  const rows = metrics.map((m) => {
    const h = historyByDate.get(m.date);
    const c = checkinByDate.get(m.date);
    const rowValues = [
      m.date,
      metricByDate.get(m.date)?.steps ?? "",
      m.active_calories ?? "",
      m.sleep_minutes ?? "",
      m.resting_hr ?? "",
      m.avg_hr ?? "",
      m.hrv ?? "",
      m.weight_kg ?? "",
      h?.battery ?? "",
      h?.stress ?? "",
      h?.focus ?? "",
      h?.readiness ?? "",
      h?.strain ?? "",
      c?.bp_systolic ?? "",
      c?.bp_diastolic ?? "",
      c?.spo2_percent ?? "",
      (c?.tags_json ?? []).join("; "),
      c?.notes ?? "",
    ];
    return rowValues.map(escapeCsvCell).join(",");
  });

  const csv = [header.join(","), ...rows].join("\n");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vitalos-telemetry-diary-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
