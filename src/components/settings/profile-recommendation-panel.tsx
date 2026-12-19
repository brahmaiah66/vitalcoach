"use client";

import * as React from "react";
import { ArrowRight, CheckCircle2, Sparkles, X } from "lucide-react";
import type { ProfileRecommendationPayload } from "@/app/api/profile/recommend/route";
import { Button } from "@/components/ui/button";

export function ProfileRecommendationPanel({
  recommendation,
  applying,
  appliedBanner,
  onApprove,
  onDismiss,
}: {
  recommendation: ProfileRecommendationPayload;
  applying: boolean;
  appliedBanner?: boolean;
  onApprove: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-[#09090B]/90 p-4 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 shrink-0 text-emerald-400" />
          <div>
            <p className="font-semibold text-zinc-100">
              AI Coach Proposed Profile &amp; Target Tuning
            </p>
            <p className="text-[11px] text-zinc-400">
              Review what is changing and why before approving &amp; saving to your profile.
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Dismiss recommendation"
          onClick={onDismiss}
          className="rounded p-1 text-zinc-500 hover:text-zinc-200"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <p className="leading-relaxed text-zinc-300">
        {recommendation.overallRationale}
      </p>

      {recommendation.changes.length === 0 ? (
        <div className="rounded-lg border border-[#27272A] bg-[#111114] p-3 text-zinc-300">
          Your current targets already match your recorded biometrics and reports closely—no adjustments needed right now.
        </div>
      ) : (
        <div className="space-y-2">
          {recommendation.changes.map((c, idx) => (
            <div
              key={`${c.field}-${idx}`}
              className="rounded-lg border border-[#27272A] bg-[#111114] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-zinc-100">{c.label}</span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                  <span className="text-zinc-500">{c.currentValue}</span>
                  <ArrowRight className="size-3 text-emerald-400" />
                  <span className="font-semibold text-emerald-400">
                    {c.proposedValue}
                  </span>
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                {c.reason}
              </p>
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-zinc-500">{recommendation.disclaimer}</p>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {appliedBanner && (
          <span className="mr-auto inline-flex items-center gap-1.5 text-emerald-400">
            <CheckCircle2 className="size-3.5" />
            Approved &amp; saved to Athlete Profile!
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="text-zinc-400 hover:text-zinc-200"
        >
          Dismiss
        </Button>
        {recommendation.changes.length > 0 && (
          <Button
            type="button"
            size="sm"
            disabled={applying}
            onClick={onApprove}
            className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
          >
            {applying ? "Saving..." : "Approve & Save Changes"}
          </Button>
        )}
      </div>
    </div>
  );
}
