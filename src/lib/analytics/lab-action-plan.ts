import type { LabActionPlan, LabReportRow } from "@/lib/supabase/types";

export function deriveLabActionPlan(report: LabReportRow | null): LabActionPlan | null {
  if (!report) return null;

  const existing = report.action_plan_json;
  if (
    existing &&
    Array.isArray(existing.nutritionFocus) &&
    existing.nutritionFocus.length > 0 &&
    Array.isArray(existing.exerciseFocus) &&
    existing.exerciseFocus.length > 0
  ) {
    return existing;
  }

  const markers = report.biomarkers_json ?? [];
  const flaggedMarkers = markers
    .filter((m) => m.status === "borderline" || m.status === "out_of_range")
    .map((m) => ({
      name: m.name,
      value: `${m.value}${m.unit ? ` ${m.unit}` : ""}`,
      status: m.status as "borderline" | "out_of_range",
      targetNote: m.referenceRange ? `Target: ${m.referenceRange}` : m.note || "Needs follow-up",
    }));

  const nutritionFocus: string[] = [];
  const exerciseFocus: string[] = [];

  const lowerNames = markers.map((m) => m.name.toLowerCase());
  const hasPbfOrFat = lowerNames.some(
    (n) => n.includes("body fat") || n.includes("pbf") || n.includes("visceral")
  );
  const hasGlucose = lowerNames.some(
    (n) => n.includes("glucose") || n.includes("hba1c") || n.includes("sugar")
  );
  const hasLipids = lowerNames.some(
    (n) => n.includes("ldl") || n.includes("triglyceride") || n.includes("cholesterol")
  );
  const hasVitD = lowerNames.some((n) => n.includes("vitamin d"));
  const hasIron = lowerNames.some(
    (n) => n.includes("ferritin") || n.includes("iron") || n.includes("hemoglobin")
  );

  if (hasPbfOrFat || flaggedMarkers.some((f) => f.name.toLowerCase().includes("fat"))) {
    nutritionFocus.push(
      "Hit 145–160g lean protein daily (eggs, paneer/tofu, chicken/fish, Greek yogurt) to protect muscle mass while lowering body fat %.",
      "Target 35g+ fiber (soaked chia seeds, dal, leafy greens, vegetables) and keep a steady 300–400 kcal daily deficit with minimal liquid sugars."
    );
    exerciseFocus.push(
      "3–4x/week progressive dumbbell or resistance training (presses, rows, squats, RDLs) to build lean skeletal muscle mass.",
      "30–45 min Zone 2 brisk walking or cycling (10,000–14,000+ steps) to burn fat without spiking fatigue."
    );
  }

  if (hasGlucose) {
    nutritionFocus.push(
      "Pair carbs with protein & fiber (vinegar/salad starter, 10–15 min post-meal walk) and avoid refined sweets/late heavy carbs."
    );
    exerciseFocus.push("Add 10–15 min brisk walks after your largest carb meal.");
  }

  if (hasLipids) {
    nutritionFocus.push(
      "Swap saturated fried fats for soluble fiber (oats, chia, flaxseed, legumes) and omega-3 rich foods (walnuts, fatty fish)."
    );
  }

  if (hasVitD) {
    nutritionFocus.push(
      "Include Vitamin D-rich foods (egg yolks, fortified milk/mushrooms) and 15–20 min morning sunlight exposure."
    );
  }

  if (hasIron) {
    nutritionFocus.push(
      "Combine iron sources (spinach, lentils, lean meats) with Vitamin C (citrus/amla) and keep tea/coffee 1 hr away from meals."
    );
  }

  if (nutritionFocus.length === 0) {
    nutritionFocus.push(
      "Maintain balanced whole-food protein (1.6–1.8g/kg), 30–35g daily fiber, and 3,000+ ml hydration aligned with activity."
    );
  }

  if (exerciseFocus.length === 0) {
    exerciseFocus.push(
      "Combine 3x/week compound strength work with 150+ min/week Zone 2 cardio and consistent sleep hygiene."
    );
  }

  return {
    headline:
      flaggedMarkers.length > 0
        ? `${flaggedMarkers.length} Watch-Out Marker${flaggedMarkers.length === 1 ? "" : "s"} from ${report.lab_name}`
        : `All ${markers.length} Markers Optimal — Maintain Momentum (${report.lab_name})`,
    flaggedMarkers,
    nutritionFocus: nutritionFocus.slice(0, 3),
    exerciseFocus: exerciseFocus.slice(0, 3),
    followupReminder: `Re-test ${report.lab_name} markers in 8–12 weeks to confirm body composition & biomarker alignment. Performance coaching guidance only—review lab results with your physician.`,
  };
}
