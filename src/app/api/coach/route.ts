import { streamText } from "ai";
import { NextRequest, NextResponse } from "next/server";
import {
  formatGroundingPromptBlock,
  loadAthleteGroundingContext,
  STRICT_COACH_SYSTEM_RULES,
} from "@/lib/ai/grounding";
import {
  getCoachModelCandidates,
  getModelConfigStatus,
} from "@/lib/ai/provider";
import {
  getSupabaseAdminClient,
  getSupabaseServerReadClient,
} from "@/lib/supabase/server";

export async function GET() {
  const modelStatus = getModelConfigStatus();
  const supabase = getSupabaseServerReadClient();

  if (!supabase) {
    return NextResponse.json({
      messages: [],
      modelStatus,
    });
  }

  const { data, error } = await supabase
    .from("coach_messages")
    .select("id, role, content, created_at")
    .order("created_at", { ascending: true })
    .limit(60);

  if (error) {
    return NextResponse.json(
      { error: "Failed to load coach history", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    messages: data ?? [],
    modelStatus,
  });
}

export async function DELETE() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase service credentials are not configured" },
      { status: 503 }
    );
  }

  const { error } = await supabase
    .from("coach_messages")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");

  if (error) {
    return NextResponse.json(
      { error: "Failed to clear coach history", details: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  let body: { message?: string; date?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const userMessage = body.message?.trim();
  if (!userMessage) {
    return NextResponse.json(
      { error: "Message cannot be empty." },
      { status: 400 }
    );
  }

  const candidates = getCoachModelCandidates();
  if (candidates.length === 0) {
    return NextResponse.json(
      {
        error: "AI provider key is not configured.",
        hint: "Add GEMINI_API_KEY or OPENROUTER_API_KEY to .env.local and restart the server.",
      },
      { status: 503 }
    );
  }

  const supabaseAdmin = getSupabaseAdminClient();
  const [ctx, historyRes] = await Promise.all([
    loadAthleteGroundingContext(body.date),
    supabaseAdmin
      ? supabaseAdmin
          .from("coach_messages")
          .select("role, content")
          .order("created_at", { ascending: false })
          .limit(16)
      : Promise.resolve({ data: [] }),
  ]);

  const history = [...(historyRes.data ?? [])]
    .reverse()
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  if (supabaseAdmin) {
    await supabaseAdmin.from("coach_messages").insert({
      role: "user",
      content: userMessage,
    });
  }

  const contextBlock = formatGroundingPromptBlock(ctx);
  const systemPrompt = `${STRICT_COACH_SYSTEM_RULES}

Additional Coaching Guidance:
- Cite exact dates and numbers from the athlete's recorded data when answering (e.g., "On Dec 18 your sleep was 3h 43m and HRV was 49 ms").
- Combine biometrics, workouts, logged nutrition, and lab reports to act as a unified Performance, Fitness & Nutrition Coach.
- Keep responses well-structured, concise, and practical.

${contextBlock}`;
  const fullMessages = [...history, { role: "user" as const, content: userMessage }];

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let fullText = "";
      for (const candidate of candidates) {
        let emittedFromCandidate = false;
        try {
          const result = streamText({
            model: candidate.model,
            system: systemPrompt,
            messages: fullMessages,
          });

          for await (const delta of result.textStream) {
            if (!delta) continue;
            emittedFromCandidate = true;
            fullText += delta;
            controller.enqueue(encoder.encode(delta));
          }

          if (emittedFromCandidate) {
            break;
          }
        } catch {
          if (emittedFromCandidate) {
            break;
          }
        }
      }

      if (supabaseAdmin && fullText.trim()) {
        await supabaseAdmin.from("coach_messages").insert({
          role: "assistant",
          content: fullText,
        });
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
