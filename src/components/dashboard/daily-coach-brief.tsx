import Link from "next/link";
import { ArrowRight, Sparkles, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DailyCoachBriefData, MetricTone } from "@/lib/mock-dashboard";
import { cn } from "@/lib/utils";

function intensityBadgeClass(tone: MetricTone) {
  switch (tone) {
    case "optimal":
      return "border-emerald-500/25 bg-emerald-500/10 text-emerald-400";
    case "caution":
      return "border-amber-500/25 bg-amber-500/10 text-amber-400";
    case "alert":
      return "border-rose-500/25 bg-rose-500/10 text-rose-400";
    default:
      return "border-zinc-700 bg-zinc-800/60 text-zinc-300";
  }
}

export function DailyCoachBrief({ brief }: { brief: DailyCoachBriefData }) {
  return (
    <Card className="flex h-full flex-col justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 transition-colors hover:border-zinc-700/80">
      <div className="space-y-4">
        <CardHeader className="flex flex-col gap-2.5 p-0 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
              <Sparkles className="size-4" />
            </div>
            <div>
              <CardTitle className="text-base font-medium text-zinc-100">
                Daily Coach Brief
              </CardTitle>
              <p className="text-xs text-zinc-500">
                Performance &amp; Fitness Coach
              </p>
            </div>
          </div>

          <Badge
            variant="outline"
            className={cn(
              "w-fit shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
              intensityBadgeClass(brief.intensityTone)
            )}
          >
            {brief.intensityLabel}
          </Badge>
        </CardHeader>

        <CardContent className="space-y-4 p-0">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-zinc-50">
              {brief.headline}
            </h2>
            <p className="text-xs leading-relaxed text-zinc-400">
              {brief.summary}
            </p>
          </div>

          <div className="space-y-2.5 rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
              <Target className="size-3.5 text-emerald-400" />
              <span>Recommended Focus</span>
            </div>
            <ul className="space-y-2">
              {brief.prescription.map((item) => (
                <li
                  key={item.label}
                  className="flex items-start gap-2.5 text-xs leading-relaxed"
                >
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <p className="text-zinc-300">
                    <span className="font-medium text-zinc-100">
                      {item.label}:{" "}
                    </span>
                    {item.detail}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </div>

      <div className="mt-5 space-y-3 border-t border-[#27272A] pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-500 tabular-nums">
            {brief.coachNote}
          </span>
          <Link
            href="/coach"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-400 transition-colors hover:text-emerald-300"
          >
            <span>Ask Coach</span>
            <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <p className="text-[11px] leading-normal text-zinc-500">
          {brief.disclaimer}
        </p>
      </div>
    </Card>
  );
}
