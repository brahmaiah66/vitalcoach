import Link from "next/link";
import { AlertTriangle, ArrowRight, Dumbbell, FlaskConical, Utensils } from "lucide-react";
import { deriveLabActionPlan } from "@/lib/analytics/lab-action-plan";
import type { LabReportRow } from "@/lib/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function LabFocusTile({ report }: { report: LabReportRow | null }) {
  const plan = deriveLabActionPlan(report);

  return (
    <section aria-label="Lab watch-outs and daily action reminder">
      <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
        <CardHeader className="flex flex-col gap-2 p-0 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-amber-400">
              <FlaskConical className="size-4" />
            </div>
            <div>
              <CardTitle className="text-sm font-medium text-zinc-100">
                {plan ? plan.headline : "Lab Watch-Outs & Daily Action Plan"}
              </CardTitle>
              <p className="text-[11px] text-zinc-500">
                {report
                  ? `Daily focus from ${report.lab_name} (${report.report_date}) until follow-up test`
                  : "Upload a lab report or InBody scan to pin daily food & workout targets here"}
              </p>
            </div>
          </div>

          <Link
            href="/labs"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            {report ? "View / Log Follow-Up Lab" : "Upload Lab Report"}
            <ArrowRight className="size-3" />
          </Link>
        </CardHeader>

        <CardContent className="space-y-4 p-0">
          {!plan || !report ? (
            <div className="rounded-lg border border-dashed border-[#27272A] bg-[#09090B]/50 p-4 text-xs text-zinc-500">
              No lab reports uploaded yet. Add a blood test or InBody scan in Lab Reports so VitalOS can remind you daily of flagged markers, foods to eat, and workouts to prioritize.
            </div>
          ) : (
            <>
              {plan.flaggedMarkers.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {plan.flaggedMarkers.map((m, idx) => (
                    <Badge
                      key={`${m.name}-${idx}`}
                      variant="outline"
                      className={
                        m.status === "out_of_range"
                          ? "h-auto max-w-full whitespace-normal break-words border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-left text-[11px] text-rose-300 tabular-nums"
                          : "h-auto max-w-full whitespace-normal break-words border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-left text-[11px] text-amber-300 tabular-nums"
                      }
                    >
                      <AlertTriangle className="mr-1 size-3 shrink-0" />
                      {m.name}: {m.value} ({m.status === "out_of_range" ? "Red Flag" : "Borderline"} · {m.targetNote})
                    </Badge>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-[#27272A] bg-[#09090B]/70 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                      <Utensils className="size-3.5" />
                      What to Eat &amp; Drink Daily
                    </span>
                    <Link
                      href="/nutrition"
                      className="text-[11px] text-zinc-400 hover:text-emerald-400"
                    >
                      Open Nutrition →
                    </Link>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-zinc-300">
                    {plan.nutritionFocus.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-[#27272A] bg-[#09090B]/70 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-amber-400">
                      <Dumbbell className="size-3.5" />
                      Exercises &amp; Workouts to Prioritize
                    </span>
                    <Link
                      href="/workouts"
                      className="text-[11px] text-zinc-400 hover:text-amber-400"
                    >
                      Log Lifts →
                    </Link>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-zinc-300">
                    {plan.exerciseFocus.map((item, idx) => (
                      <li key={idx}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <p className="text-[11px] text-zinc-500">{plan.followupReminder}</p>
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
