import { generateText, Output } from "ai";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  formatGroundingPromptBlock,
  loadAthleteGroundingContext,
  STRICT_COACH_SYSTEM_RULES,
} from "@/lib/ai/grounding";
import { getCoachModelCandidates } from "@/lib/ai/provider";
import { getSupabaseAdminClient } from "@/lib/supabase/server";

const MealAnalysisSchema = z.object({
  description: z
    .string()
    .describe("Concise meal title describing visible foods/drinks."),
  items: z
    .array(
      z.object({
        name: z.string(),
        estimatedPortion: z.string(),
        calories: z.number().min(0),
        protein_g: z.number().min(0),
        carbs_g: z.number().min(0),
        fat_g: z.number().min(0),
        fiber_g: z.number().min(0),
      })
    )
    .min(1),
  totals: z.object({
    calories: z.number().min(0),
    protein_g: z.number().min(0),
    carbs_g: z.number().min(0),
    fat_g: z.number().min(0),
    fiber_g: z.number().min(0),
    water_ml: z.number().min(0).default(0),
  }),
  verdict: z.enum(["on_target", "increase", "reduce", "rebalance"]),
  increaseGuidance: z
    .string()
    .describe(
      "Specific foods & exact portions to ADD if protein, fiber, or energy is low (or 'None needed')."
    ),
  reduceGuidance: z
    .string()
    .describe(
      "Specific items & exact portions to REDUCE if calories/refined carbs/fats are too high (or 'None needed')."
    ),
  coachSummary: z
    .string()
    .describe(
      "2-3 concise sentences tying this meal to the athlete's recorded daily burn, workouts, and remaining calorie/protein/fiber targets."
    ),
  uncertaintyNote: z
    .string()
    .describe(
      "Explicit note about visual portion estimation limits (e.g., hidden oils, sauces, exact gram weights)."
    ),
});

function parseDataUrl(
  dataUrl: string
): { buffer: Buffer; mediaType: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return {
    mediaType: match[1],
    buffer: Buffer.from(match[2], "base64"),
  };
}

export async function POST(request: NextRequest) {
  let body: {
    date?: string;
    meal_type?: "breakfast" | "lunch" | "dinner" | "snack" | "drink";
    notes?: string;
    imageDataUrl?: string;
    save?: boolean;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const mealType = body.meal_type ?? "lunch";
  const notes = body.notes?.trim() ?? "";
  const imageDataUrl = body.imageDataUrl?.trim() ?? "";
  const targetDate =
    body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : new Date().toISOString().slice(0, 10);

  if (!imageDataUrl && !notes) {
    return NextResponse.json(
      { error: "Please upload a meal/drink photo or enter a food description." },
      { status: 400 }
    );
  }

  const candidates = getCoachModelCandidates();
  if (candidates.length === 0) {
    return NextResponse.json(
      {
        error: "AI provider key is not configured.",
        hint: "Add GEMINI_API_KEY (recommended for meal photo vision) or OPENROUTER_API_KEY to .env.local and restart the server.",
      },
      { status: 503 }
    );
  }

  const ctx = await loadAthleteGroundingContext(targetDate);
  const contextText = formatGroundingPromptBlock(ctx);

  const remainingCalories =
    ctx.profile.daily_calorie_target - ctx.nutritionTotalsForDate.calories;
  const remainingProtein =
    ctx.profile.daily_protein_g - ctx.nutritionTotalsForDate.protein_g;
  const remainingFiber =
    ctx.profile.daily_fiber_g - ctx.nutritionTotalsForDate.fiber_g;
  const waterTarget = ctx.profile.daily_water_target_ml ?? 3000;
  const remainingWater = waterTarget - ctx.nutritionTotalsForDate.water_ml;

  const userParts: Array<
    | { type: "text"; text: string }
    | { type: "image"; image: Buffer; mediaType: string }
  > = [];

  if (imageDataUrl) {
    const parsedImg = parseDataUrl(imageDataUrl);
    if (!parsedImg) {
      return NextResponse.json(
        { error: "Invalid image data URL. Please upload a valid PNG/JPEG/WEBP photo." },
        { status: 400 }
      );
    }
    userParts.push({
      type: "image",
      image: parsedImg.buffer,
      mediaType: parsedImg.mediaType,
    });
  }

  userParts.push({
    type: "text",
    text: `Analyze this ${mealType} for date ${targetDate}.
${notes ? `Athlete notes / extra details: "${notes}"` : "No extra text notes provided; estimate strictly from what is visible in the photo."}

Remaining budget BEFORE this ${mealType} (from recorded Supabase logs):
- Remaining Calories: ${remainingCalories} kcal (Target: ${ctx.profile.daily_calorie_target} kcal)
- Remaining Protein: ${remainingProtein.toFixed(1)} g (Target: ${ctx.profile.daily_protein_g} g)
- Remaining Fiber: ${remainingFiber.toFixed(1)} g (Target: ${ctx.profile.daily_fiber_g} g)
- Remaining Water: ${Math.max(0, remainingWater)} ml (Target: ${waterTarget} ml)

Estimate each visible food/drink item's portion, calories, protein, carbs, fat, and fiber, plus liquid hydration contribution (totals.water_ml in ml for water/juice/coffee/tea/shakes/soups, 0 for solid foods). Then evaluate whether this meal fits the athlete's goals, workout load, and remaining targets—explicitly recommending what to INCREASE (and exact portion) or REDUCE (and exact portion).`,
  });

  try {
    let analysis: z.infer<typeof MealAnalysisSchema> | null = null;
    let usedProvider = candidates[0].provider;
    let lastErr: unknown = null;

    for (const candidate of candidates) {
      try {
        const res = await generateText({
          model: candidate.model,
          output: Output.object({ schema: MealAnalysisSchema }),
          system: `${STRICT_COACH_SYSTEM_RULES}\n\n${contextText}`,
          messages: [
            {
              role: "user",
              content: userParts,
            },
          ],
        });
        analysis = res.output;
        usedProvider = candidate.provider;
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!analysis) {
      throw lastErr instanceof Error ? lastErr : new Error("AI meal analysis failed");
    }

    const recommendationText = [
      analysis.coachSummary,
      analysis.increaseGuidance !== "None needed"
        ? `Increase: ${analysis.increaseGuidance}`
        : null,
      analysis.reduceGuidance !== "None needed"
        ? `Reduce: ${analysis.reduceGuidance}`
        : null,
      `Note: ${analysis.uncertaintyNote}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    let savedMeal = null;
    if (body.save !== false) {
      const supabase = getSupabaseAdminClient();
      if (supabase) {
        const { data, error } = await supabase
          .from("meal_logs")
          .insert({
            date: targetDate,
            meal_type: mealType,
            description: analysis.description,
            items_json: analysis.items,
            calories: Math.round(analysis.totals.calories),
            protein_g: Number(analysis.totals.protein_g.toFixed(1)),
            carbs_g: Number(analysis.totals.carbs_g.toFixed(1)),
            fat_g: Number(analysis.totals.fat_g.toFixed(1)),
            fiber_g: Number(analysis.totals.fiber_g.toFixed(1)),
            water_ml: Math.max(0, Math.round(analysis.totals.water_ml ?? 0)),
            verdict: analysis.verdict,
            coach_recommendation: recommendationText,
            image_preview:
              imageDataUrl && imageDataUrl.length <= 250000
                ? imageDataUrl
                : null,
          })
          .select()
          .single();

        if (!error) {
          savedMeal = data;
          revalidatePath("/");
          revalidatePath("/nutrition");
          revalidatePath("/coach");
        }
      }
    }

    return NextResponse.json({
      ok: true,
      provider: usedProvider,
      analysis,
      recommendationText,
      meal: savedMeal,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Failed to analyze meal with AI provider.",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
