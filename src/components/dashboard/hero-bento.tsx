import {
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DailyMetricSummary, MetricTone } from "@/lib/mock-dashboard";
import { cn } from "@/lib/utils";

function toneBadgeClass(tone: MetricTone) {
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

function toneStrokeHex(tone: MetricTone): string {
  switch (tone) {
    case "optimal":
      return "#10B981";
    case "caution":
      return "#F59E0B";
    case "alert":
      return "#F43F5E";
    default:
      return "#A1A1AA";
  }
}

function toneBarClass(tone: MetricTone): string {
  switch (tone) {
    case "optimal":
      return "bg-emerald-500";
    case "caution":
      return "bg-amber-500";
    case "alert":
      return "bg-rose-500";
    default:
      return "bg-zinc-400";
  }
}

function ReadinessRing({ score, tone }: { score: number; tone: MetricTone }) {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (score / 100) * circumference;
  const strokeColor = toneStrokeHex(tone);

  return (
    <div className="relative flex size-32 shrink-0 items-center justify-center">
      <svg className="size-32 -rotate-90" viewBox="0 0 120 120" aria-hidden="true">
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="#27272A"
          strokeWidth="8"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-semibold tracking-tight text-zinc-50 tabular-nums">
          {score}
        </span>
        <span className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
          / 100
        </span>
      </div>
    </div>
  );
}

function RhrSparkline({ samples }: { samples: number[] }) {
  const safeSamples = samples.length >= 2 ? samples : [samples[0] ?? 52, samples[0] ?? 52];
  const min = Math.min(...safeSamples) - 1;
  const max = Math.max(...safeSamples) + 1;
  const width = 96;
  const height = 28;

  const points = safeSamples
    .map((val, idx) => {
      const x = (idx / (safeSamples.length - 1)) * width;
      const y = height - ((val - min) / (max - min)) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const lastPoint = points.split(" ").pop()?.split(",") ?? ["96", "14"];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      aria-label="7-day resting heart rate trend"
    >
      <polyline
        fill="none"
        stroke="#10B981"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
      <circle
        cx={lastPoint[0]}
        cy={lastPoint[1]}
        r="2.75"
        fill="#10B981"
      />
    </svg>
  );
}

export function HeroBento({ metrics }: { metrics: DailyMetricSummary }) {
  const { readiness, sleep, restingHeartRate, steps, activeCalories } = metrics;

  return (
    <section aria-label="Today's core biometrics">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-12">
        {/* Hero Readiness / Recovery Score Card */}
        <Card className="justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 transition-colors hover:border-zinc-700/80 sm:col-span-2 xl:col-span-4 xl:row-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-2 p-0">
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
                <ShieldCheck className="size-4" />
              </div>
              <div>
                <CardTitle className="text-sm font-medium text-zinc-200">
                  Readiness Score
                </CardTitle>
                <p className="text-xs text-zinc-500">Recovery &amp; Strain Index</p>
              </div>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                toneBadgeClass(readiness.tone)
              )}
            >
              {readiness.status}
            </Badge>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col justify-between gap-6 p-0 pt-5">
            <div className="flex items-center justify-between gap-4">
              <ReadinessRing score={readiness.score} tone={readiness.tone} />

              <div className="flex flex-1 flex-col gap-3">
                <div>
                  <p className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                    Overnight HRV
                  </p>
                  <p className="mt-0.5 text-xl font-semibold text-zinc-50 tabular-nums">
                    {readiness.hrvMs > 0 ? readiness.hrvMs : "—"}{" "}
                    <span className="text-xs font-normal text-zinc-400">
                      {readiness.hrvMs > 0 ? "ms" : ""}
                    </span>
                  </p>
                  <p className="text-xs text-emerald-400 tabular-nums">
                    {readiness.hrvBaselineLabel}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-zinc-400 tabular-nums">
                  <TrendingUp className="size-3.5 text-emerald-400" />
                  <span>{readiness.deltaLabel}</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-[#27272A] pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Recovery Balance</span>
                <span className="font-medium text-zinc-200 tabular-nums">
                  {readiness.recoveryBalance}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
                <div
                  className={cn("h-full rounded-full", toneBarClass(readiness.tone))}
                  style={{ width: `${readiness.recoveryBalance}%` }}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sleep Duration + Quality */}
        <Card className="justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 transition-colors hover:border-zinc-700/80 xl:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between gap-2 p-0">
            <div className="flex items-center gap-2">
              <Moon className="size-4 text-zinc-400" />
              <CardTitle className="text-xs font-medium tracking-wider text-zinc-400 uppercase">
                Sleep Duration
              </CardTitle>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums",
                toneBadgeClass(sleep.pending ? "neutral" : sleep.tone)
              )}
            >
              {sleep.pending ? "Pending Sync" : `${sleep.qualityPercent}% Quality`}
            </Badge>
          </CardHeader>

          <CardContent className="space-y-3 p-0 pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
                {sleep.durationLabel}
              </span>
              <span className="text-xs text-zinc-500 tabular-nums">
                Target 8h 00m
              </span>
            </div>

            <div className="space-y-1.5">
              {sleep.hoursDecimal > 0 ? (
                <div className="flex h-1.5 w-full gap-1 overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${sleep.stages.deepPercent ?? 22}%` }}
                  />
                  <div
                    className="h-full rounded-full bg-emerald-400/60"
                    style={{ width: `${sleep.stages.remPercent ?? 24}%` }}
                  />
                  <div
                    className="h-full rounded-full bg-zinc-700"
                    style={{ width: `${sleep.stages.lightPercent ?? 54}%` }}
                  />
                </div>
              ) : (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90" />
              )}
              <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
                {sleep.pending ? (
                  <span>Overnight sleep has not synced yet</span>
                ) : (
                  <>
                    <span>Deep {sleep.stages.deep}</span>
                    <span>REM {sleep.stages.rem}</span>
                    <span>Light {sleep.stages.light}</span>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Resting Heart Rate */}
        <Card className="justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 transition-colors hover:border-zinc-700/80 xl:col-span-4">
          <CardHeader className="flex min-h-5 flex-row items-center justify-between gap-2 p-0">
            <div className="flex items-center gap-2">
              <HeartPulse className="size-4 text-zinc-400" />
              <CardTitle className="text-xs font-medium tracking-wider text-zinc-400 uppercase">
                Resting Heart Rate
              </CardTitle>
            </div>
            <span className="inline-flex h-5 items-center gap-1 text-xs font-medium text-emerald-400 tabular-nums">
              <TrendingDown className="size-3.5" />
              {restingHeartRate.deltaLabel}
            </span>
          </CardHeader>

          <CardContent className="space-y-3 p-0 pt-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
                  {restingHeartRate.bpm}
                </span>
                <span className="text-xs font-medium text-zinc-400">bpm</span>
              </div>

              <RhrSparkline samples={restingHeartRate.samples7d} />
            </div>

            <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
              <span>7d range: {restingHeartRate.range7d}</span>
              <span>{restingHeartRate.lowestLabel}</span>
            </div>
          </CardContent>
        </Card>

        {/* Steps */}
        <Card className="justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 transition-colors hover:border-zinc-700/80 xl:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between gap-2 p-0">
            <div className="flex items-center gap-2">
              <Footprints className="size-4 text-zinc-400" />
              <CardTitle className="text-xs font-medium tracking-wider text-zinc-400 uppercase">
                Steps
              </CardTitle>
            </div>
            <span className="text-xs font-medium text-emerald-400 tabular-nums">
              {steps.percentOfTarget}% of goal
            </span>
          </CardHeader>

          <CardContent className="space-y-3 p-0 pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
                {steps.count.toLocaleString("en-US")}
              </span>
              <span className="text-xs text-zinc-500 tabular-nums">
                / {steps.target.toLocaleString("en-US")}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${Math.min(100, steps.percentOfTarget)}%` }}
                />
              </div>
              <p className="text-[11px] text-zinc-500 tabular-nums">
                {steps.count >= steps.target
                  ? `+${(steps.count - steps.target).toLocaleString("en-US")} steps above goal`
                  : `${(steps.target - steps.count).toLocaleString("en-US")} steps remaining today`}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Active Calories */}
        <Card className="justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 transition-colors hover:border-zinc-700/80 xl:col-span-4">
          <CardHeader className="flex flex-row items-center justify-between gap-2 p-0">
            <div className="flex items-center gap-2">
              <Flame className="size-4 text-amber-400" />
              <CardTitle className="text-xs font-medium tracking-wider text-zinc-400 uppercase">
                Active Calories
              </CardTitle>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                toneBadgeClass(activeCalories.tone)
              )}
            >
              {activeCalories.strainLabel}
            </Badge>
          </CardHeader>

          <CardContent className="space-y-3 p-0 pt-3">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
                  {activeCalories.kcal.toLocaleString("en-US")}
                </span>
                <span className="text-xs font-medium text-zinc-400">kcal</span>
              </div>
              <span className="text-xs font-medium text-amber-400 tabular-nums">
                {activeCalories.deltaLabel}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
                <div
                  className="h-full rounded-full bg-amber-500"
                  style={{
                    width: `${Math.min(100, Math.max(0, activeCalories.percentOfTarget ?? (activeCalories.kcal > 0 ? 76 : 0)))}%`,
                  }}
                />
              </div>
              <p className="text-[11px] text-zinc-500 tabular-nums">
                {activeCalories.averageLabel}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
