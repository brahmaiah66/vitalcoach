"use client";

import * as React from "react";
import {
  AlertCircle,
  Loader2,
  MessageSquareText,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ModelConfigStatus } from "@/lib/ai/provider";
import type { CoachMessageRow } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

const QUICK_PROMPTS = [
  "Review my last 7 days of sleep, HRV, and active burn. What stands out?",
  "Based on my recovery and recent workouts, what intensity should I train today?",
  "Look at my logged meals and daily targets — what should I increase or reduce next?",
  "Summarize any gaps in my logged health data so I get better coaching.",
];

function renderInlineBold(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-zinc-50">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

function FormattedCoachMessage({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  return (
    <div className="space-y-1.5">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (/^#{1,4}\s+/.test(trimmed)) {
          return (
            <p key={idx} className="pt-1 text-xs font-semibold text-emerald-400">
              {renderInlineBold(trimmed.replace(/^#{1,4}\s+/, ""))}
            </p>
          );
        }
        if (/^[-*]\s+/.test(trimmed)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 size-1 shrink-0 rounded-full bg-emerald-400" />
              <span>{renderInlineBold(trimmed.replace(/^[-*]\s+/, ""))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(trimmed)}</p>;
      })}
    </div>
  );
}

export function CoachClient({
  initialMessages,
  aiStatus,
  groundingSummary,
}: {
  initialMessages: CoachMessageRow[];
  aiStatus: ModelConfigStatus;
  groundingSummary: {
    latestDate: string | null;
    daysCount: number;
    workoutsCount: number;
    mealsTodayCount: number;
    labsCount: number;
  };
}) {
  const [messages, setMessages] =
    React.useState<CoachMessageRow[]>(initialMessages);
  const [input, setInput] = React.useState("");
  const [streaming, setStreaming] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const scrollEndRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setInput("");
    setErrorMsg(null);
    setStreaming(true);

    const tempUserId = `user-${Date.now()}`;
    const tempAssistantId = `assistant-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: "user",
        content: trimmed,
        created_at: new Date().toISOString(),
      },
      {
        id: tempAssistantId,
        role: "assistant",
        content: "",
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          date: groundingSummary.latestDate ?? undefined,
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as {
          error?: string;
          hint?: string;
        };
        setErrorMsg(
          errJson.hint
            ? `${errJson.error} ${errJson.hint}`
            : errJson.error ?? `Coach failed with HTTP ${res.status}`
        );
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        setErrorMsg("Streaming response unavailable.");
        return;
      }

      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        accumulated += decoder.decode(value, { stream: true });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAssistantId ? { ...m, content: accumulated } : m
          )
        );
      }

      if (!accumulated.trim()) {
        setErrorMsg(
          "Coach returned an empty response. Verify your GEMINI_API_KEY and model quota."
        );
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
      }
    } catch {
      setErrorMsg("Network error communicating with Ask Coach.");
      setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
    } finally {
      setStreaming(false);
    }
  }

  async function handleClear() {
    const res = await fetch("/api/coach", { method: "DELETE" });
    if (res.ok) {
      setMessages([]);
      setErrorMsg(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
            Performance, Fitness &amp; Nutrition Coach
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Ask Coach
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px]",
              aiStatus.configured
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                : "border-amber-500/25 bg-amber-500/10 text-amber-400"
            )}
          >
            {aiStatus.configured
              ? `Grounded · ${aiStatus.provider}`
              : "AI Key Needed"}
          </Badge>
          {messages.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void handleClear()}
              className="border-[#27272A] bg-[#111114] text-zinc-400 hover:text-rose-400"
            >
              <Trash2 className="size-3" />
              Clear Chat
            </Button>
          )}
        </div>
      </div>

      {/* Live Grounding Context Strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#27272A] bg-[#111114] px-4 py-2.5 text-xs text-zinc-400 tabular-nums">
        <span className="font-medium text-zinc-200">Grounded Context:</span>
        <span className="rounded-md border border-[#27272A] bg-[#09090B] px-2 py-0.5">
          {groundingSummary.daysCount} metric days
        </span>
        <span className="rounded-md border border-[#27272A] bg-[#09090B] px-2 py-0.5">
          {groundingSummary.workoutsCount} workouts
        </span>
        <span className="rounded-md border border-[#27272A] bg-[#09090B] px-2 py-0.5">
          {groundingSummary.mealsTodayCount} meals on latest date
        </span>
        <span className="rounded-md border border-[#27272A] bg-[#09090B] px-2 py-0.5">
          {groundingSummary.labsCount} lab panels
        </span>
      </div>

      {!aiStatus.configured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-400" />
          <p>
            Add <code className="text-amber-100">GEMINI_API_KEY</code> or{" "}
            <code className="text-amber-100">OPENROUTER_API_KEY</code> to{" "}
            <code className="text-amber-100">.env.local</code> and restart the
            server to chat with your grounded Performance Coach.
          </p>
        </div>
      )}

      {/* Chat Container */}
      <Card className="flex min-h-[520px] flex-col justify-between border border-[#27272A] bg-[#111114] p-4 ring-0 sm:p-5">
        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-10 text-center">
              <div className="flex size-10 items-center justify-center rounded-xl border border-[#27272A] bg-[#09090B] text-emerald-400">
                <MessageSquareText className="size-5" />
              </div>
              <h2 className="mt-3 text-sm font-medium text-zinc-100">
                Ask anything about your training, recovery, nutrition, or labs
              </h2>
              <p className="mt-1 max-w-md text-xs text-zinc-500">
                Every answer is strictly grounded in your recorded Supabase telemetry
                and never fabricates missing numbers.
              </p>

              <div className="mt-5 grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-xl border border-[#27272A] bg-[#09090B]/70 p-3 text-left text-xs text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-zinc-100"
                  >
                    <Sparkles className="mb-1.5 size-3.5 text-emerald-400" />
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "flex",
                  m.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap sm:max-w-[75%]",
                    m.role === "user"
                      ? "bg-emerald-500/15 text-emerald-50 border border-emerald-500/25"
                      : "bg-[#09090B] text-zinc-200 border border-[#27272A]"
                  )}
                >
                  {m.content ? (
                    m.role === "assistant" ? (
                      <FormattedCoachMessage content={m.content} />
                    ) : (
                      m.content
                    )
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-zinc-500">
                      <Loader2 className="size-3 animate-spin" />
                      Reviewing your data...
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={scrollEndRef} />
        </div>

        <div className="mt-4 space-y-2 border-t border-[#27272A] pt-3">
          {errorMsg && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
              {errorMsg}
            </p>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask your Performance, Fitness & Nutrition Coach..."
              disabled={streaming}
              className="flex-1 rounded-xl border border-[#27272A] bg-[#09090B] px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/50 focus:outline-none"
            />
            <Button
              type="submit"
              disabled={streaming || !input.trim()}
              className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
            >
              {streaming ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </Button>
          </form>

          <p className="text-[11px] text-zinc-500">
            Performance, Fitness &amp; Nutrition Coach only — not medical advice.
            Consult a clinician for medical concerns or abnormal lab markers.
          </p>
        </div>
      </Card>
    </div>
  );
}
