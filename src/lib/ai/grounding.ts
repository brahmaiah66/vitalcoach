import {
  computePerformanceInsights,
  type PerformanceInsightsBundle,
} from "@/lib/analytics/performance-engine";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type {
  AthleteProfileRow,
  DailyCheckinRow,
  DailyMetricRow,
  LabReportRow,
  MealLogRow,
  WorkoutRow,
} from "@/lib/supabase/types";

export const DEFAULT_ATHLETE_PROFILE: AthleteProfileRow = {
  id: "default",
  display_name: "Athlete",
  height_cm: null,
  weight_kg: null,
  goal_weight_kg: null,
  primary_goal: "recomposition",
  daily_calorie_target: 2200,
  daily_protein_g: 150,
  daily_fiber_g: 35,
  daily_water_target_ml: 3000,
  daily_step_target: 10000,
  dietary_notes: null,
};

export interface GroundingContext {
  referenceDate: string;
  profile: AthleteProfileRow;
  profileCustomized: boolean;
  recentMetrics: DailyMetricRow[];
  recentWorkouts: WorkoutRow[];
  labReports: LabReportRow[];
  mealsForDate: MealLogRow[];
  performanceInsights: PerformanceInsightsBundle | null;
  averages7d: {
    daysCount: number;
    avgSteps: number | null;
    avgActiveCalories: number | null;
    avgSleepMinutes: number | null;
    avgRestingHr: number | null;
    avgHrv: number | null;
  };
  nutritionTotalsForDate: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fiber_g: number;
    water_ml: number;
    mealsLogged: number;
  };
}

function meanOf(nums: Array<number | null | undefined>): number | null {
  const valid = nums.filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  if (valid.length === 0) return null;
  return Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1));
}

export async function loadAthleteGroundingContext(
  requestedDate?: string
): Promise<GroundingContext> {
  const supabase = getSupabaseServerReadClient();
  const fallbackDate = new Date().toISOString().slice(0, 10);

  if (!supabase) {
    return {
      referenceDate: requestedDate || fallbackDate,
      profile: DEFAULT_ATHLETE_PROFILE,
      profileCustomized: false,
      recentMetrics: [],
      recentWorkouts: [],
      labReports: [],
      mealsForDate: [],
      performanceInsights: null,
      averages7d: {
        daysCount: 0,
        avgSteps: null,
        avgActiveCalories: null,
        avgSleepMinutes: null,
        avgRestingHr: null,
        avgHrv: null,
      },
      nutritionTotalsForDate: {
        calories: 0,
        protein_g: 0,
        carbs_g: 0,
        fat_g: 0,
        fiber_g: 0,
        water_ml: 0,
        mealsLogged: 0,
      },
    };
  }

  let metricsQuery = supabase
    .from("daily_metrics")
    .select(
      "date, steps, active_calories, sleep_minutes, resting_hr, avg_hr, hrv, weight_kg"
    )
    .order("date", { ascending: false })
    .limit(14);

  if (requestedDate) {
    metricsQuery = metricsQuery.lte("date", requestedDate);
  }

  const [profileRes, metricsRes, workoutsRes, labsRes, preMealsRes, checkinsRes] =
    await Promise.all([
      supabase
        .from("athlete_profile")
        .select("*")
        .eq("id", "default")
        .maybeSingle(),
      metricsQuery,
      supabase
        .from("workouts")
        .select(
          "id, date, type, duration_minutes, calories_burned, avg_hr, notes, exercises_json, total_volume_kg, created_at"
        )
        .order("date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(15),
      supabase
        .from("lab_reports")
        .select(
          "id, report_date, lab_name, category, biomarkers_json, summary, file_name, created_at"
        )
        .order("report_date", { ascending: false })
        .limit(5),
      requestedDate
        ? supabase
            .from("meal_logs")
            .select(
              "id, date, meal_type, description, items_json, calories, protein_g, carbs_g, fat_g, fiber_g, water_ml, verdict, coach_recommendation, created_at"
            )
            .eq("date", requestedDate)
            .order("created_at", { ascending: true })
        : Promise.resolve({ data: null }),
      supabase
        .from("daily_checkins")
        .select("*")
        .order("date", { ascending: false })
        .limit(14),
    ]);

  const recentMetrics = (metricsRes.data ?? []) as DailyMetricRow[];
  const referenceDate =
    requestedDate || recentMetrics[0]?.date || fallbackDate;

  const mealsForDate = (
    requestedDate
      ? preMealsRes.data ?? []
      : (
          await supabase
            .from("meal_logs")
            .select(
              "id, date, meal_type, description, items_json, calories, protein_g, carbs_g, fat_g, fiber_g, water_ml, verdict, coach_recommendation, created_at"
            )
            .eq("date", referenceDate)
            .order("created_at", { ascending: true })
        ).data ?? []
  ) as MealLogRow[];
  const profileRow = profileRes.data as AthleteProfileRow | null;
  const profile = profileRow ?? DEFAULT_ATHLETE_PROFILE;

  const last7 = recentMetrics.slice(0, 7);
  const averages7d = {
    daysCount: last7.length,
    avgSteps: meanOf(last7.map((d) => d.steps)),
    avgActiveCalories: meanOf(last7.map((d) => d.active_calories)),
    avgSleepMinutes: meanOf(last7.map((d) => d.sleep_minutes)),
    avgRestingHr: meanOf(last7.map((d) => d.resting_hr)),
    avgHrv: meanOf(last7.map((d) => d.hrv)),
  };

  const nutritionTotalsForDate = mealsForDate.reduce(
    (acc, meal) => ({
      calories: acc.calories + Number(meal.calories || 0),
      protein_g: Number((acc.protein_g + Number(meal.protein_g || 0)).toFixed(1)),
      carbs_g: Number((acc.carbs_g + Number(meal.carbs_g || 0)).toFixed(1)),
      fat_g: Number((acc.fat_g + Number(meal.fat_g || 0)).toFixed(1)),
      fiber_g: Number((acc.fiber_g + Number(meal.fiber_g || 0)).toFixed(1)),
      water_ml: acc.water_ml + Number(meal.water_ml || 0),
      mealsLogged: acc.mealsLogged + 1,
    }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, water_ml: 0, mealsLogged: 0 }
  );

  const performanceInsights =
    recentMetrics.length > 0
      ? computePerformanceInsights({
          metricsDesc: recentMetrics,
          workouts: (workoutsRes.data ?? []) as WorkoutRow[],
          meals: mealsForDate,
          checkins: (checkinsRes.data ?? []) as DailyCheckinRow[],
        })
      : null;

  return {
    referenceDate,
    profile,
    profileCustomized: Boolean(profileRow),
    recentMetrics,
    recentWorkouts: (workoutsRes.data ?? []) as WorkoutRow[],
    labReports: (labsRes.data ?? []) as LabReportRow[],
    mealsForDate,
    performanceInsights,
    averages7d,
    nutritionTotalsForDate,
  };
}

export const STRICT_COACH_SYSTEM_RULES = `You are VitalOS — a unified Performance, Fitness, and Nutrition Coach (NEVER a medical doctor).

STRICT ANTI-HALLUCINATION & GROUNDING RULES:
1. Base EVERY insight, calculation, and recommendation strictly on the recorded Supabase Telemetry Context below and any uploaded photo/document in the current turn.
2. NEVER invent, guess, or fabricate metrics, workouts, lab markers, or past meals that are not explicitly listed in the context. If a metric (e.g., weight, HRV, lab panel, or meals) is missing or says "None logged", say so clearly and explain what logging it would unlock.
3. For meal/drink photos: state clearly that macro/calorie/fiber numbers are visual estimates based on visible ingredients and portion sizes, and mention any uncertainty (e.g., hidden cooking oils, dressings, or exact gram weights).
4. Give concrete, actionable portion guidance (e.g., exact grams, cups, or tablespoons to add or reduce) tied directly to the athlete's recorded daily targets, active calorie burn, and already-logged meals for that day.
5. Whenever discussing abnormal or borderline lab biomarkers, frame commentary strictly as Performance & Fitness Coach context and include a brief reminder to consult a licensed physician or healthcare professional.`;

export function formatGroundingPromptBlock(ctx: GroundingContext): string {
  const { profile, recentMetrics, recentWorkouts, labReports, mealsForDate, performanceInsights, averages7d, nutritionTotalsForDate } =
    ctx;

  const lines: string[] = [];
  lines.push(`=== VITALOS GROUNDED ATHLETE CONTEXT (Reference Date: ${ctx.referenceDate}) ===`);
  lines.push("");
  lines.push(
    `[Athlete Profile (${ctx.profileCustomized ? "User Customized" : "Default Targets — Not Yet Customized"})]`
  );
  lines.push(
    `Name: ${profile.display_name} | Primary Goal: ${profile.primary_goal} | Height: ${profile.height_cm ?? "Not recorded"} cm | Weight: ${profile.weight_kg ?? "Not recorded"} kg | Goal Weight: ${profile.goal_weight_kg ?? "Not recorded"} kg`
  );
  lines.push(
    `Daily Targets: ${profile.daily_calorie_target} kcal | Protein: ${profile.daily_protein_g} g | Fiber: ${profile.daily_fiber_g} g | Water: ${profile.daily_water_target_ml ?? 3000} ml | Steps: ${profile.daily_step_target}`
  );
  if (profile.dietary_notes) {
    lines.push(`Dietary Preferences / Notes: ${profile.dietary_notes}`);
  }

  lines.push("");
  lines.push(`[7-Day Biometric Averages (${averages7d.daysCount} days recorded)]`);
  lines.push(
    `Avg Steps: ${averages7d.avgSteps ?? "N/A"} | Avg Active Burn: ${averages7d.avgActiveCalories ?? "N/A"} kcal | Avg Sleep: ${averages7d.avgSleepMinutes !== null ? `${Math.round(averages7d.avgSleepMinutes)} min` : "N/A"} | Avg Resting HR: ${averages7d.avgRestingHr ?? "N/A"} bpm | Avg HRV: ${averages7d.avgHrv ?? "N/A"} ms`
  );

  lines.push("");
  lines.push(`[Recent Daily Metrics (up to 14 days)]`);
  if (recentMetrics.length === 0) {
    lines.push("No daily_metrics rows recorded yet.");
  } else {
    for (const m of recentMetrics) {
      lines.push(
        `- ${m.date}: steps=${m.steps ?? "N/A"}, active_kcal=${m.active_calories ?? "N/A"}, sleep_min=${m.sleep_minutes ?? "N/A"}, resting_hr=${m.resting_hr ?? "N/A"}, avg_hr=${m.avg_hr ?? "N/A"}, hrv=${m.hrv ?? "N/A"}, weight_kg=${m.weight_kg ?? "N/A"}`
      );
    }
  }

  lines.push("");
  lines.push(`[Recent Workouts (up to 20 latest)]`);
  if (recentWorkouts.length === 0) {
    lines.push("No workouts logged yet.");
  } else {
    for (const w of recentWorkouts.slice(0, 12)) {
      const exList = Array.isArray(w.exercises_json) && w.exercises_json.length > 0
        ? ` | Exercises: ${w.exercises_json.map((ex) => `${ex.name} ${ex.sets}x${ex.reps}${ex.weight_kg ? ` @ ${ex.weight_kg}kg` : ""}`).join(", ")} (Volume: ${w.total_volume_kg ?? 0} kg)`
        : "";
      lines.push(
        `- ${w.date}: ${w.type}, ${w.duration_minutes} min, ${w.calories_burned ?? "N/A"} kcal, avg_hr=${w.avg_hr ?? "N/A"}${exList}`
      );
    }
  }

  lines.push("");
  lines.push(`[Meals Logged on ${ctx.referenceDate}]`);
  const waterTarget = profile.daily_water_target_ml ?? 3000;
  lines.push(
    `Day Totals So Far (${nutritionTotalsForDate.mealsLogged} entries): ${nutritionTotalsForDate.calories} / ${profile.daily_calorie_target} kcal | Protein: ${nutritionTotalsForDate.protein_g} / ${profile.daily_protein_g} g | Fiber: ${nutritionTotalsForDate.fiber_g} / ${profile.daily_fiber_g} g | Water: ${nutritionTotalsForDate.water_ml} / ${waterTarget} ml | Carbs: ${nutritionTotalsForDate.carbs_g} g | Fat: ${nutritionTotalsForDate.fat_g} g`
  );
  if (mealsForDate.length > 0) {
    for (const meal of mealsForDate) {
      lines.push(
        `- [${meal.meal_type}] ${meal.description}: ${meal.calories} kcal, P ${meal.protein_g}g, C ${meal.carbs_g}g, F ${meal.fat_g}g, Fiber ${meal.fiber_g}g, Water ${meal.water_ml ?? 0}ml`
      );
    }
  }

  if (performanceInsights && performanceInsights.daysAnalyzed > 0) {
    const { triad, strain, sleepDebt, correlations, latestCheckin } = performanceInsights;
    lines.push("");
    lines.push(`[Autonomic & Load Analytics (${performanceInsights.referenceDate})]`);
    lines.push(
      `Body Battery: ${triad.battery}% (${triad.batteryLabel}) | Physiological Stress: ${triad.stress}% (${triad.stressLabel}, ${triad.autonomicBalance}) | Cognitive Focus: ${triad.focus}% (${triad.focusLabel}) | Readiness: ${triad.readiness}%`
    );
    lines.push(
      `HRV Z-Score: ${triad.hrvZScore ?? "N/A"} (Baseline ${triad.hrvBaselineMs ?? "N/A"} ms) | RHR Delta: ${triad.rhrDeltaBpm ?? "N/A"} bpm (Baseline ${triad.rhrBaselineBpm ?? "N/A"} bpm)`
    );
    lines.push(
      `Daily Strain: ${strain.dailyStrain}/21 (Optimal Target: ${strain.targetStrainMin}-${strain.targetStrainMax}, Status: ${strain.targetZoneStatus}) | ACWR: ${strain.acwr ?? "N/A"} (${strain.acwrStatus})`
    );
    lines.push(
      `Sleep Need: ${Math.round(sleepDebt.sleepNeedMinutes)} min | 7d Sleep Debt: ${sleepDebt.cumulativeDebt7dMinutes} min (${sleepDebt.sleepDebtStatus}) | Sleep Consistency: ${sleepDebt.consistencyScore ?? "N/A"}%`
    );
    if (latestCheckin) {
      lines.push(
        `Daily Check-In: Energy=${latestCheckin.energy_rating ?? "N/A"}/5, Stress=${latestCheckin.stress_rating ?? "N/A"}/5, Soreness=${latestCheckin.soreness_rating ?? "N/A"}/5, BP=${latestCheckin.bp_systolic && latestCheckin.bp_diastolic ? `${latestCheckin.bp_systolic}/${latestCheckin.bp_diastolic}` : "N/A"}, SpO2=${latestCheckin.spo2_percent ?? "N/A"}%, Tags=${(latestCheckin.tags_json ?? []).join(", ") || "None"}`
      );
    }
    if (correlations.length > 0) {
      lines.push(
        `Top Data Correlations: ${correlations.slice(0, 3).map((c) => `${c.title} (r=${c.r}, n=${c.sampleCount})`).join(" | ")}`
      );
    }
  }

  lines.push("");
  lines.push(`[Lab Reports]`);
  if (labReports.length === 0) {
    lines.push("None logged yet.");
  } else {
    for (const lab of labReports) {
      const abnormal = (lab.biomarkers_json ?? []).filter(
        (b) => b.status !== "optimal"
      );
      const markerText = (lab.biomarkers_json ?? [])
        .slice(0, 12)
        .map((b) => `${b.name}=${b.value}${b.unit ? " " + b.unit : ""} (${b.status})`)
        .join("; ");
      lines.push(
        `- ${lab.report_date} | ${lab.lab_name} (${lab.category}): ${markerText || lab.summary || "No markers parsed"} [Flagged: ${abnormal.length}]`
      );
    }
  }

  return lines.join("\n");
}
