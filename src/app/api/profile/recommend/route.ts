import { generateText, Output } from "ai";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  formatGroundingPromptBlock,
  loadAthleteGroundingContext,
  STRICT_COACH_SYSTEM_RULES,
} from "@/lib/ai/grounding";
import { getCoachModelCandidates } from "@/lib/ai/provider";

const RecommendationSchema = z.object({
  proposed: z.object({
    height_cm: z.number().positive().max(260).nullable(),
    weight_kg: z.number().positive().max(400).nullable(),
    goal_weight_kg: z.number().positive().max(400).nullable(),
    primary_goal: z.enum(["fat_loss", "maintenance", "recomposition", "endurance"]),
    daily_calorie_target: z.number().min(1000).max(6000),
    daily_protein_g: z.number().min(40).max(400),
    daily_fiber_g: z.number().min(15).max(100),
    daily_water_target_ml: z.number().min(1000).max(7000),
    daily_step_target: z.number().min(3000).max(35000),
    dietary_notes: z.string().nullable(),
  }),
  changes: z
    .array(
      z.object({
        field: z.string(),
        label: z.string(),
        currentValue: z.string(),
        proposedValue: z.string(),
        reason: z.string(),
      })
    )
    .describe("Only fields that are missing or meaningfully changed, explaining WHAT is changing and WHY."),
  overallRationale: z.string(),
  disclaimer: z.string(),
});

export type ProfileRecommendationPayload = z.infer<typeof RecommendationSchema>;

function buildDeterministicRecommendation(
  cur: {
    height_cm: number | null;
    weight_kg: number | null;
    goal_weight_kg: number | null;
    primary_goal: "fat_loss" | "maintenance" | "recomposition" | "endurance";
    daily_calorie_target: number;
    daily_protein_g: number;
    daily_fiber_g: number;
    daily_water_target_ml: number;
    daily_step_target: number;
    dietary_notes: string | null;
  },
  ctx: Awaited<ReturnType<typeof loadAthleteGroundingContext>>
): ProfileRecommendationPayload {
  // Infer missing anthropometric fields from InBody/labs or daily_metrics
  let inferredHeight = cur.height_cm;
  let inferredWeight = cur.weight_kg ?? ctx.recentMetrics.find((m) => m.weight_kg)?.weight_kg ?? null;
  let inferredGoalWeight = cur.goal_weight_kg;
  let bmrKcal: number | null = null;

  for (const lab of ctx.labReports) {
    for (const marker of lab.biomarkers_json ?? []) {
      const n = marker.name.toLowerCase();
      const numVal = Number(String(marker.value).replace(/[^0-9.]/g, ""));
      if (!Number.isFinite(numVal) || numVal <= 0) continue;
      if (inferredHeight === null && n.includes("height")) inferredHeight = Number(numVal.toFixed(1));
      if (inferredWeight === null && (n === "weight" || n.includes("body weight"))) inferredWeight = Number(numVal.toFixed(1));
      if (inferredGoalWeight === null && n.includes("target weight")) inferredGoalWeight = Number(numVal.toFixed(1));
      if (bmrKcal === null && (n.includes("basal metabolic") || n === "bmr")) bmrKcal = Math.round(numVal);
    }
  }

  const refWeight = inferredWeight ?? 75;
  const estBmr = bmrKcal ?? Math.round(refWeight * 22);
  const avgActive = ctx.averages7d.avgActiveCalories ?? 450;
  const tdeeEst = estBmr + Math.round(avgActive * 0.9) + 250;

  let targetCal = Math.round(tdeeEst / 50) * 50;
  if (cur.primary_goal === "fat_loss") targetCal = Math.round((tdeeEst - 450) / 50) * 50;
  if (cur.primary_goal === "recomposition") targetCal = Math.round((tdeeEst - 300) / 50) * 50;
  if (cur.primary_goal === "endurance") targetCal = Math.round((tdeeEst + 150) / 50) * 50;
  targetCal = Math.min(4500, Math.max(1500, targetCal));

  const targetPro = Math.min(
    260,
    Math.max(80, Math.round((refWeight * (cur.primary_goal === "recomposition" ? 1.85 : 1.7)) / 5) * 5)
  );
  const targetFiber = Math.min(60, Math.max(25, Math.round((targetCal / 1000) * 14)));
  const targetWater = Math.min(
    5000,
    Math.max(2500, Math.round((refWeight * 40 + (avgActive > 600 ? 500 : 0)) / 250) * 250)
  );
  const avgSteps = ctx.averages7d.avgSteps ?? 10000;
  const targetSteps = Math.min(20000, Math.max(8000, Math.round(Math.min(15000, avgSteps * 0.9) / 1000) * 1000));

  const proposed = {
    height_cm: inferredHeight,
    weight_kg: inferredWeight,
    goal_weight_kg: inferredGoalWeight,
    primary_goal: cur.primary_goal,
    daily_calorie_target: targetCal,
    daily_protein_g: targetPro,
    daily_fiber_g: targetFiber,
    daily_water_target_ml: targetWater,
    daily_step_target: targetSteps,
    dietary_notes: cur.dietary_notes,
  };

  const changes: ProfileRecommendationPayload["changes"] = [];
  if (inferredHeight !== null && inferredHeight !== cur.height_cm) {
    changes.push({
      field: "height_cm",
      label: "Height (cm)",
      currentValue: cur.height_cm ? `${cur.height_cm} cm` : "Unset",
      proposedValue: `${inferredHeight} cm`,
      reason: "Populated from your recorded body-composition report.",
    });
  }
  if (inferredWeight !== null && inferredWeight !== cur.weight_kg) {
    changes.push({
      field: "weight_kg",
      label: "Current Weight (kg)",
      currentValue: cur.weight_kg ? `${cur.weight_kg} kg` : "Unset",
      proposedValue: `${inferredWeight} kg`,
      reason: "Updated from your latest recorded weight / lab scan.",
    });
  }
  if (Math.abs(targetCal - cur.daily_calorie_target) >= 100) {
    changes.push({
      field: "daily_calorie_target",
      label: "Daily Calories",
      currentValue: `${cur.daily_calorie_target} kcal`,
      proposedValue: `${targetCal} kcal`,
      reason: `Calibrated for ${cur.primary_goal} using BMR (${estBmr} kcal) and ${ctx.averages7d.avgActiveCalories ?? "recorded"} kcal average daily active burn.`,
    });
  }
  if (Math.abs(targetPro - cur.daily_protein_g) >= 5) {
    changes.push({
      field: "daily_protein_g",
      label: "Protein Target",
      currentValue: `${cur.daily_protein_g} g`,
      proposedValue: `${targetPro} g`,
      reason: `Scaled to ~1.8 g/kg at ${refWeight} kg body weight to support muscle retention and recovery.`,
    });
  }
  if (Math.abs(targetFiber - cur.daily_fiber_g) >= 3) {
    changes.push({
      field: "daily_fiber_g",
      label: "Fiber Target",
      currentValue: `${cur.daily_fiber_g} g`,
      proposedValue: `${targetFiber} g`,
      reason: `Matched to ~14 g per 1,000 kcal of your ${targetCal} kcal target.`,
    });
  }
  if (Math.abs(targetWater - cur.daily_water_target_ml) >= 250) {
    changes.push({
      field: "daily_water_target_ml",
      label: "Water Target",
      currentValue: `${cur.daily_water_target_ml} ml`,
      proposedValue: `${targetWater} ml`,
      reason: `Targeted ~40 ml/kg (${refWeight} kg) plus activity hydration allowance.`,
    });
  }
  if (Math.abs(targetSteps - cur.daily_step_target) >= 1000) {
    changes.push({
      field: "daily_step_target",
      label: "Step Target",
      currentValue: `${cur.daily_step_target} steps`,
      proposedValue: `${targetSteps} steps`,
      reason: `Aligned sustainably with your ${ctx.averages7d.daysCount}-day average of ${Math.round(avgSteps).toLocaleString("en-US")} steps/day.`,
    });
  }

  return {
    proposed,
    changes,
    overallRationale: `Calculated directly from your recorded telemetry (${refWeight} kg weight${bmrKcal ? `, ${bmrKcal} kcal BMR` : ""}, ${Math.round(avgSteps).toLocaleString("en-US")} avg steps, ${ctx.averages7d.avgActiveCalories ?? "N/A"} kcal avg active burn) while AI model demand was temporarily high.`,
    disclaimer:
      "Performance & Fitness Coach nutrition/training guidance only — not medical advice. Consult a licensed physician for medical evaluations.",
  };
}

export async function POST(request: NextRequest) {
  let body: {
    height_cm?: number | null;
    weight_kg?: number | null;
    goal_weight_kg?: number | null;
    primary_goal?: string;
    daily_calorie_target?: number;
    daily_protein_g?: number;
    daily_fiber_g?: number;
    daily_water_target_ml?: number;
    daily_step_target?: number;
    dietary_notes?: string | null;
    triggerContext?: string;
  } = {};

  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const candidates = getCoachModelCandidates();
  if (candidates.length === 0) {
    return NextResponse.json(
      {
        error: "AI provider key is not configured.",
        hint: "Add GEMINI_API_KEY or OPENROUTER_API_KEY to .env.local.",
      },
      { status: 503 }
    );
  }

  const ctx = await loadAthleteGroundingContext();
  const contextText = formatGroundingPromptBlock(ctx);

  const cur = {
    height_cm: body.height_cm ?? ctx.profile.height_cm ?? null,
    weight_kg: body.weight_kg ?? ctx.profile.weight_kg ?? null,
    goal_weight_kg: body.goal_weight_kg ?? ctx.profile.goal_weight_kg ?? null,
    primary_goal: (body.primary_goal ?? ctx.profile.primary_goal) as
      | "fat_loss"
      | "maintenance"
      | "recomposition"
      | "endurance",
    daily_calorie_target: body.daily_calorie_target ?? ctx.profile.daily_calorie_target,
    daily_protein_g: body.daily_protein_g ?? ctx.profile.daily_protein_g,
    daily_fiber_g: body.daily_fiber_g ?? ctx.profile.daily_fiber_g,
    daily_water_target_ml: body.daily_water_target_ml ?? ctx.profile.daily_water_target_ml ?? 3000,
    daily_step_target: body.daily_step_target ?? ctx.profile.daily_step_target,
    dietary_notes: body.dietary_notes ?? ctx.profile.dietary_notes ?? null,
  };

  const prompt = `Review the athlete's current profile inputs alongside their recorded Samsung watch biometrics, workouts, and uploaded lab / body-composition reports (such as InBody BMR, SMM, Body Fat %, or bloodwork).

Current Profile Form Values:
- Height: ${cur.height_cm ?? "Not populated"} cm
- Current Weight: ${cur.weight_kg ?? "Not populated"} kg
- Goal Weight: ${cur.goal_weight_kg ?? "Not populated"} kg
- Primary Goal: ${cur.primary_goal}
- Daily Calories: ${cur.daily_calorie_target} kcal
- Protein Target: ${cur.daily_protein_g} g
- Fiber Target: ${cur.daily_fiber_g} g
- Water Target: ${cur.daily_water_target_ml} ml
- Step Target: ${cur.daily_step_target} steps
- Dietary Notes: ${cur.dietary_notes ?? "None"}
${body.triggerContext ? `Context: ${body.triggerContext}` : ""}

INSTRUCTIONS:
1. If height_cm, weight_kg, or goal_weight_kg are blank/unpopulated, fill them from recorded lab/InBody reports or latest daily_metrics weight if present (otherwise keep null and note why).
2. Tune daily_calorie_target, daily_protein_g, daily_fiber_g, daily_water_target_ml, and daily_step_target realistically using ONLY observed data:
   - Use BMR (if available in labs/InBody) + recorded 7-day active burn/steps to set a realistic intake for their goal (e.g., modest ~300–450 kcal deficit for recomposition/fat loss, avoiding crash dieting).
   - Set protein realistically (~1.6–2.0 g per kg of body weight or target weight for recomposition/muscle gain).
   - Set fiber realistically (~14 g per 1,000 kcal, typically 30–40 g/day; raise slightly if glucose/lipids need support).
   - Set water realistically (~35–40 ml per kg body weight plus sweat/step load, typically 2,800–4,000 ml/day).
   - Set step target sustainably near or modestly above their 7-day average (unless already very high, keep realistic and sustainable).
3. In \`changes\`, list EVERY field where \`proposed\` differs from \`Current Profile Form Values\` (or fills a blank field), clearly stating \`currentValue\`, \`proposedValue\`, and a grounded 1-sentence \`reason\` explaining WHAT is changing and WHY.
4. Keep \`disclaimer\` framed strictly as Performance & Fitness Coach context (non-medical).`;

  try {
    let output: z.infer<typeof RecommendationSchema> | null = null;
    let lastErr: unknown = null;
    for (const candidate of candidates) {
      try {
        const res = await generateText({
          model: candidate.model,
          output: Output.object({ schema: RecommendationSchema }),
          system: `${STRICT_COACH_SYSTEM_RULES}\n\n${contextText}`,
          messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
        });
        output = res.output;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!output) {
      throw lastErr instanceof Error ? lastErr : new Error("Recommendation failed");
    }

    const normalized = {
      ...output,
      proposed: {
        ...output.proposed,
        height_cm:
          output.proposed.height_cm !== null
            ? Number(output.proposed.height_cm.toFixed(1))
            : null,
        weight_kg:
          output.proposed.weight_kg !== null
            ? Number(output.proposed.weight_kg.toFixed(1))
            : null,
        goal_weight_kg:
          output.proposed.goal_weight_kg !== null
            ? Number(output.proposed.goal_weight_kg.toFixed(1))
            : null,
        daily_calorie_target: Math.round(output.proposed.daily_calorie_target),
        daily_protein_g: Math.round(output.proposed.daily_protein_g),
        daily_fiber_g: Math.round(output.proposed.daily_fiber_g),
        daily_water_target_ml: Math.round(output.proposed.daily_water_target_ml),
        daily_step_target: Math.round(output.proposed.daily_step_target),
      },
    };

    return NextResponse.json({
      ok: true,
      source: "ai",
      recommendation: normalized,
    });
  } catch {
    const fallback = buildDeterministicRecommendation(cur, ctx);
    return NextResponse.json({
      ok: true,
      source: "telemetry_fallback",
      recommendation: fallback,
    });
  }
}
