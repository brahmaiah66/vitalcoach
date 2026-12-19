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

const ExtractedLabSchema = z.object({
  report_date: z.string().nullable().optional(),
  lab_name: z.string().min(1),
  category: z.string().min(1),
  biomarkers: z
    .array(
      z.object({
        name: z.string(),
        value: z.string(),
        unit: z.string().default(""),
        referenceRange: z.string().default(""),
        status: z.enum(["optimal", "borderline", "out_of_range"]),
        note: z.string().nullable().optional(),
      })
    )
    .min(1),
  summary: z.string(),
  awarenessHighlights: z
    .array(z.string())
    .describe(
      "3-6 crisp, plain-English bullet points highlighting key takeaways and things the athlete should be aware of based strictly on this report."
    )
    .default([]),
  actionPlan: z
    .object({
      headline: z.string(),
      flaggedMarkers: z
        .array(
          z.object({
            name: z.string(),
            value: z.string(),
            status: z.enum(["borderline", "out_of_range"]),
            targetNote: z.string(),
          })
        )
        .default([]),
      nutritionFocus: z
        .array(z.string())
        .describe("2-3 concrete foods, drinks, or macro targets to prioritize/limit to improve flagged markers."),
      exerciseFocus: z
        .array(z.string())
        .describe("2-3 specific exercise types, frequencies, or workouts to improve flagged markers."),
      followupReminder: z.string(),
    })
    .optional(),
});

const MAX_FILE_BYTES = 10 * 1024 * 1024;

function resolveMediaType(file: File): string {
  const raw = file.type?.trim().toLowerCase();
  if (raw && raw !== "application/octet-stream") {
    if (raw === "image/jpg") return "image/jpeg";
    return raw;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".heic")) return "image/heic";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "image/jpeg";
}

function normalizeIsoDate(raw: string | null | undefined): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const cleaned = raw.trim().replace(/[./]/g, "-");
  const ymd = cleaned.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  }
  const dmy = cleaned.match(/(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  return new Date().toISOString().slice(0, 10);
}

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data" },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  const rawText = String(formData.get("raw_text") ?? "").trim();
  const reportDateInput = String(formData.get("report_date") ?? "").trim();
  const labNameInput = String(formData.get("lab_name") ?? "").trim();
  const categoryInput = String(formData.get("category") ?? "").trim();

  const hasFile = file instanceof File && file.size > 0;
  if (!hasFile && !rawText) {
    return NextResponse.json(
      { error: "Upload a lab report PDF/image or paste lab text." },
      { status: 400 }
    );
  }

  if (hasFile && file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "File exceeds 10 MB limit." },
      { status: 400 }
    );
  }

  const candidates = getCoachModelCandidates();
  if (candidates.length === 0) {
    return NextResponse.json(
      {
        error: "AI provider key is not configured.",
        hint: "Add GEMINI_API_KEY (supports PDF & image extraction) or OPENROUTER_API_KEY to .env.local, or use Manual Marker Entry.",
      },
      { status: 503 }
    );
  }

  const ctx = await loadAthleteGroundingContext();
  const contextText = formatGroundingPromptBlock(ctx);

  const contentParts: Array<
    | { type: "text"; text: string }
    | { type: "file"; data: Buffer; mediaType: string }
  > = [];

  if (hasFile) {
    const buffer = Buffer.from(await file.arrayBuffer());
    const mediaType = resolveMediaType(file);
    contentParts.push({ type: "file", data: buffer, mediaType });
  }

  contentParts.push({
    type: "text",
    text: `Extract ONLY the lab or body-composition metrics actually visible in this ${hasFile ? `document (${file.name})` : "text"}.
Never fabricate markers or reference ranges that do not appear.
For body-composition scans (e.g., InBody), also include visible metrics like Height, Weight, Target Weight, Skeletal Muscle Mass (SMM), Body Fat Mass, Percent Body Fat (PBF), BMI, Basal Metabolic Rate (BMR kcal), Visceral Fat Level, Waist-Hip Ratio, ECW Ratio, and Segmental Lean balance if visible, matching each metric strictly to its own reference range (never copy another metric's range).
Extract the document's own printed Test Date / Report Date into report_date (formatted YYYY-MM-DD, e.g., '2026.12.03' -> '2026-12-03') whenever visible.
${rawText ? `Additional pasted lab text:\n${rawText}\n` : ""}
${reportDateInput ? `Fallback report date ONLY if no date is visible in document: ${reportDateInput}` : ""}
${labNameInput ? `Provided lab name: ${labNameInput}` : ""}
${categoryInput ? `Provided category: ${categoryInput}` : ""}

Return:
1. summary: Plain-English Performance & Fitness Coach overview of what this report looks like, plus a brief disclaimer advising consultation with a licensed physician for any abnormal/borderline markers.
2. awarenessHighlights: 3-6 specific bullet points explaining what the athlete should be aware of (out-of-range/borderline values, muscle/fat imbalances, BMR/hydration context, and next focus areas).
3. actionPlan: Actionable daily reminder plan containing flaggedMarkers (every borderline/out_of_range marker), nutritionFocus (concrete foods/drinks/macros to eat or limit), exerciseFocus (exact strength/cardio workouts to prioritize), and followupReminder.`,
  });

  try {
    let extracted: z.infer<typeof ExtractedLabSchema> | null = null;
    let lastErr: unknown = null;
    for (const candidate of candidates) {
      try {
        const res = await generateText({
          model: candidate.model,
          output: Output.object({ schema: ExtractedLabSchema }),
          system: `${STRICT_COACH_SYSTEM_RULES}\n\n${contextText}`,
          messages: [{ role: "user", content: contentParts }],
        });
        extracted = res.output;
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!extracted) {
      throw lastErr instanceof Error ? lastErr : new Error("Lab extraction failed");
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Supabase service credentials are not configured" },
        { status: 503 }
      );
    }

    const finalDate =
      extracted.report_date
        ? normalizeIsoDate(extracted.report_date)
        : reportDateInput && /^\d{4}-\d{2}-\d{2}$/.test(reportDateInput)
          ? reportDateInput
          : normalizeIsoDate(reportDateInput);

    const normalizedMarkers = extracted.biomarkers.map((b) => ({
      name: b.name,
      value: b.value,
      unit: b.unit || "",
      referenceRange: b.referenceRange || "",
      status: b.status,
      ...(b.note ? { note: b.note } : {}),
    }));

    const awarenessBlock =
      extracted.awarenessHighlights.length > 0
        ? `\n\nKey Things to Be Aware Of:\n${extracted.awarenessHighlights
            .map((h) => `• ${h}`)
            .join("\n")}`
        : "";
    const fullSummary = `${extracted.summary}${awarenessBlock}`;

    const { data, error } = await supabase
      .from("lab_reports")
      .insert({
        report_date: finalDate,
        lab_name: labNameInput || extracted.lab_name,
        category: categoryInput || extracted.category,
        biomarkers_json: normalizedMarkers,
        action_plan_json: extracted.actionPlan ?? {},
        summary: fullSummary,
        file_name: hasFile ? file.name : null,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json(
        { error: "Failed to store extracted lab report", details: error.message },
        { status: 500 }
      );
    }

    revalidatePath("/");
    revalidatePath("/labs");
    revalidatePath("/coach");
    revalidatePath("/insights");
    revalidatePath("/settings");

    return NextResponse.json(
      {
        ok: true,
        report: data,
        awarenessHighlights: extracted.awarenessHighlights,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "Failed to parse lab report.",
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
