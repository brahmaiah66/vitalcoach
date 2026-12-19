import Link from "next/link";
import { ArrowRight, BatteryCharging, Brain, Flame, MoonStar, Zap } from "lucide-react";
import type { PerformanceInsightsBundle } from "@/lib/analytics/performance-engine";
import type { MetricTone } from "@/lib/mock-dashboard";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

function toneClass(tone: MetricTone) {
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

function formatMins(mins: number) {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m.toString().padStart(2, "0")}m`;
}

export function TelemetryTriadStrip({
  insights,
}: {
  insights: PerformanceInsightsBundle;
}) {
  const { triad, strain, sleepDebt, referenceDate } = insights;
  const insightsHref = `/insights?date=${referenceDate}`;

  return (
    <section aria-label="Autonomic stress, battery, strain and sleep debt" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
          Autonomic &amp; Load Telemetry · {referenceDate}
        </p>
        <Link
          href={insightsHref}
          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
        >
          Open Insights Lab
          <ArrowRight className="size-3" />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {/* Body Battery */}
        <Link href={insightsHref} className="group block">
          <Card className="h-full min-w-0 border border-[#27272A] bg-[#111114] p-4 ring-0 transition-colors group-hover:border-zinc-700">
            <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <BatteryCharging className="size-3.5 shrink-0 text-emerald-400" />
                Body Battery
              </span>
              <Badge variant="outline" className={`max-w-full truncate text-[10px] ${toneClass(triad.batteryTone)}`}>
                {triad.batteryLabel}
              </Badge>
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
              {triad.battery}
              <span className="text-sm font-normal text-zinc-500">%</span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${triad.battery}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 tabular-nums">
              Focus {triad.focus}% · {triad.focusLabel}
            </p>
          </Card>
        </Link>

        {/* Physiological Stress */}
        <Link href={insightsHref} className="group block">
          <Card className="h-full min-w-0 border border-[#27272A] bg-[#111114] p-4 ring-0 transition-colors group-hover:border-zinc-700">
            <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Zap className="size-3.5 shrink-0 text-amber-400" />
                Stress Index
              </span>
              <Badge variant="outline" className={`max-w-full truncate text-[10px] ${toneClass(triad.stressTone)}`}>
                {triad.stressLabel}
              </Badge>
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
              {triad.stress}
              <span className="text-sm font-normal text-zinc-500">%</span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-amber-500"
                style={{ width: `${triad.stress}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500">
              {triad.autonomicBalance}
              {triad.rhrDeltaBpm !== null ? ` · RHR ${triad.rhrDeltaBpm > 0 ? "+" : ""}${triad.rhrDeltaBpm} bpm` : ""}
            </p>
          </Card>
        </Link>

        {/* Daily Strain & ACWR */}
        <Link href={insightsHref} className="group block">
          <Card className="h-full min-w-0 border border-[#27272A] bg-[#111114] p-4 ring-0 transition-colors group-hover:border-zinc-700">
            <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Flame className="size-3.5 shrink-0 text-rose-400" />
                Day Strain
              </span>
              <Badge variant="outline" className={`max-w-full truncate text-[10px] ${toneClass(strain.strainTone)}`}>
                {strain.targetZoneStatus}
              </Badge>
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
              {strain.dailyStrain.toFixed(1)}{" "}
              <span className="text-xs font-normal text-zinc-500">/ 21</span>
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-rose-400"
                style={{ width: `${Math.min(100, Math.round((strain.dailyStrain / 21) * 100))}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-500 tabular-nums">
              Target {strain.targetStrainMin}–{strain.targetStrainMax}
              {strain.acwr !== null ? ` · ACWR ${strain.acwr}` : ""}
            </p>
          </Card>
        </Link>

        {/* Sleep Need & 7d Debt */}
        <Link href={insightsHref} className="group block">
          <Card className="h-full min-w-0 border border-[#27272A] bg-[#111114] p-4 ring-0 transition-colors group-hover:border-zinc-700">
            <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <MoonStar className="size-3.5 shrink-0 text-sky-400" />
                Sleep Debt (7d)
              </span>
              <Badge variant="outline" className={`max-w-full truncate text-[10px] ${toneClass(sleepDebt.sleepDebtTone)}`}>
                {sleepDebt.sleepDebtStatus}
              </Badge>
            </div>
            <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
              {sleepDebt.cumulativeDebt7dMinutes === 0
                ? "0m"
                : formatMins(sleepDebt.cumulativeDebt7dMinutes)}
            </p>
            <p className="mt-2 text-[11px] text-zinc-400 tabular-nums">
              Tonight&apos;s need: {formatMins(sleepDebt.sleepNeedMinutes)}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-500 tabular-nums">
              <Brain className="size-3 text-zinc-500" />
              {sleepDebt.consistencyScore !== null
                ? `Consistency ${sleepDebt.consistencyScore}%`
                : "Log 3+ nights for consistency"}
            </p>
          </Card>
        </Link>
      </div>
    </section>
  );
}
