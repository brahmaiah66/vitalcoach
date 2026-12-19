"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Brain,
  CheckCircle2,
  Download,
  Flame,
  HeartPulse,
  MoonStar,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DateNavigator } from "@/components/dashboard/date-navigator";
import { BreathingPacer } from "@/components/insights/breathing-pacer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PerformanceInsightsBundle } from "@/lib/analytics/performance-engine";
import type { MetricTone } from "@/lib/mock-dashboard";
import { cn } from "@/lib/utils";

const JOURNAL_TAGS = [
  "Caffeine Late",
  "Late Meal",
  "Alcohol",
  "High Work Stress",
  "Breathwork",
  "Meditation",
  "Cold Shower",
  "Sauna",
  "Magnesium",
  "Travel",
];

function toneBadge(tone: MetricTone) {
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

function formatMinutes(mins: number) {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m.toString().padStart(2, "0")}m`;
}

export function InsightsClient({
  initialBundle,
  selectedDate,
  minDate,
  maxDate,
  prevDate,
  nextDate,
}: {
  initialBundle: PerformanceInsightsBundle;
  selectedDate: string;
  minDate: string;
  maxDate: string;
  prevDate: string | null;
  nextDate: string | null;
}) {
  const router = useRouter();
  const { triad, strain, sleepDebt, intradayCurve, history, correlations, latestCheckin } =
    initialBundle;

  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    setMounted(true);
  }, []);

  const [chartTab, setChartTab] = React.useState<"autonomic" | "strain" | "sleep">(
    "autonomic"
  );

  // Daily Check-In & Blood Pressure diary state
  const [energyRating, setEnergyRating] = React.useState<number>(
    latestCheckin?.energy_rating ?? 4
  );
  const [stressRating, setStressRating] = React.useState<number>(
    latestCheckin?.stress_rating ?? 2
  );
  const [sorenessRating, setSorenessRating] = React.useState<number>(
    latestCheckin?.soreness_rating ?? 2
  );
  const [bpSys, setBpSys] = React.useState<string>(
    latestCheckin?.bp_systolic ? String(latestCheckin.bp_systolic) : ""
  );
  const [bpDia, setBpDia] = React.useState<string>(
    latestCheckin?.bp_diastolic ? String(latestCheckin.bp_diastolic) : ""
  );
  const [spo2, setSpo2] = React.useState<string>(
    latestCheckin?.spo2_percent ? String(latestCheckin.spo2_percent) : ""
  );
  const [tags, setTags] = React.useState<string[]>(
    Array.isArray(latestCheckin?.tags_json) ? latestCheckin!.tags_json : []
  );
  const [notes, setNotes] = React.useState<string>(latestCheckin?.notes ?? "");
  const [savingCheckin, setSavingCheckin] = React.useState(false);
  const [savedCheckinBanner, setSavedCheckinBanner] = React.useState(false);
  const [checkinError, setCheckinError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setEnergyRating(latestCheckin?.energy_rating ?? 4);
    setStressRating(latestCheckin?.stress_rating ?? 2);
    setSorenessRating(latestCheckin?.soreness_rating ?? 2);
    setBpSys(latestCheckin?.bp_systolic ? String(latestCheckin.bp_systolic) : "");
    setBpDia(latestCheckin?.bp_diastolic ? String(latestCheckin.bp_diastolic) : "");
    setSpo2(latestCheckin?.spo2_percent ? String(latestCheckin.spo2_percent) : "");
    setTags(Array.isArray(latestCheckin?.tags_json) ? latestCheckin!.tags_json : []);
    setNotes(latestCheckin?.notes ?? "");
    setSavedCheckinBanner(false);
    setCheckinError(null);
  }, [initialBundle.referenceDate, latestCheckin]);

  function toggleTag(tag: string) {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  async function saveCheckin(extraTags?: string[]) {
    setSavingCheckin(true);
    setSavedCheckinBanner(false);
    setCheckinError(null);
    const mergedTags = extraTags
      ? Array.from(new Set([...tags, ...extraTags]))
      : tags;
    if (extraTags) setTags(mergedTags);

    try {
      const res = await fetch("/api/checkins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: initialBundle.referenceDate,
          energy_rating: energyRating,
          stress_rating: stressRating,
          soreness_rating: sorenessRating,
          bp_systolic: bpSys ? Number(bpSys) : null,
          bp_diastolic: bpDia ? Number(bpDia) : null,
          spo2_percent: spo2 ? Number(spo2) : null,
          tags_json: mergedTags,
          notes: notes.trim() || null,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setCheckinError(json.error ?? "Failed to save check-in.");
        return;
      }
      setSavedCheckinBanner(true);
      router.refresh();
    } catch {
      setCheckinError("Network error saving check-in.");
    } finally {
      setSavingCheckin(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
            Open-Source Physiological Engine · Viewing {selectedDate} ({initialBundle.daysAnalyzed}d window)
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Recovery &amp; Stress Lab
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DateNavigator
            selectedDate={selectedDate}
            minDate={minDate}
            maxDate={maxDate}
            prevDate={prevDate}
            nextDate={nextDate}
            basePath="/insights"
            includeRange={false}
          />
          <a
            href="/api/export/health"
            download
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-[#27272A] bg-[#111114] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-600 hover:bg-zinc-900"
          >
            <Download className="size-3.5 text-emerald-400" />
            Export CSV
          </a>
        </div>
      </div>

      {/* 1. Welltory Autonomic Triad (Body Battery, Stress Index, Cognitive Focus) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-medium text-zinc-400">
              <BatteryCharging className="size-4 text-emerald-400" />
              Body Battery / Energy
            </span>
            <Badge variant="outline" className={`text-[11px] ${toneBadge(triad.batteryTone)}`}>
              {triad.batteryLabel}
            </Badge>
          </div>
          <p className="mt-3 text-4xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {triad.battery}
            <span className="text-lg font-normal text-zinc-500">%</span>
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${triad.battery}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-zinc-400 tabular-nums">
            Morning Readiness: <strong className="text-zinc-200">{triad.readiness}%</strong>
            {triad.hrvZScore !== null && (
              <> · HRV z-score {triad.hrvZScore >= 0 ? "+" : ""}{triad.hrvZScore}</>
            )}
          </p>
        </Card>

        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-medium text-zinc-400">
              <Zap className="size-4 text-amber-400" />
              Physiological Stress
            </span>
            <Badge variant="outline" className={`text-[11px] ${toneBadge(triad.stressTone)}`}>
              {triad.stressLabel}
            </Badge>
          </div>
          <p className="mt-3 text-4xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {triad.stress}
            <span className="text-lg font-normal text-zinc-500">%</span>
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-amber-500 transition-all"
              style={{ width: `${triad.stress}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-zinc-400">
            Balance: <strong className="text-zinc-200">{triad.autonomicBalance}</strong>
            {triad.rhrDeltaBpm !== null && (
              <> · RHR {triad.rhrDeltaBpm > 0 ? "+" : ""}{triad.rhrDeltaBpm} bpm vs base</>
            )}
          </p>
        </Card>

        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs font-medium text-zinc-400">
              <Brain className="size-4 text-sky-400" />
              Cognitive Focus &amp; Output
            </span>
            <Badge variant="outline" className={`text-[11px] ${toneBadge(triad.focusTone)}`}>
              {triad.focusLabel}
            </Badge>
          </div>
          <p className="mt-3 text-4xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {triad.focus}
            <span className="text-lg font-normal text-zinc-500">%</span>
          </p>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-sky-400 transition-all"
              style={{ width: `${triad.focus}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs text-zinc-400 tabular-nums">
            HRV Base: {triad.hrvBaselineMs ? `${triad.hrvBaselineMs} ms` : "Pending"} · RHR Base:{" "}
            {triad.rhrBaselineBpm ? `${triad.rhrBaselineBpm} bpm` : "Pending"}
          </p>
        </Card>
      </div>

      {/* 2. Intraday Battery Curve + Strain Target & ACWR + Sleep Debt */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-6">
          <CardHeader className="p-0 pb-4">
            <CardTitle className="text-sm font-medium text-zinc-100">
              Estimated Intraday Battery &amp; Stress Curve
            </CardTitle>
            <p className="text-xs text-zinc-500">
              Modeled from morning readiness recharge minus recorded daily strain &amp; journal tags
            </p>
          </CardHeader>
          <CardContent className="h-56 p-0">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={intradayCurve} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="time" stroke="#71717A" fontSize={11} tickLine={false} />
                  <YAxis domain={[0, 100]} stroke="#71717A" fontSize={11} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090B",
                      borderColor: "#27272A",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="battery"
                    name="Battery %"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="stress"
                    name="Stress %"
                    stroke="#F59E0B"
                    fill="#F59E0B"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full w-full rounded-lg border border-[#27272A]/60 bg-[#09090B]/40" />
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-6">
          {/* Whoop Strain & ACWR */}
          <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-100">
                <Flame className="size-4 text-rose-400" />
                Strain &amp; ACWR Load
              </span>
              <Badge variant="outline" className={`text-[10px] ${toneBadge(strain.strainTone)}`}>
                {strain.targetZoneStatus}
              </Badge>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <div className="flex items-baseline justify-between">
                  <span className="text-zinc-400">Daily Strain (0–21)</span>
                  <span className="text-lg font-semibold text-zinc-50 tabular-nums">
                    {strain.dailyStrain.toFixed(1)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-rose-400"
                    style={{ width: `${Math.min(100, Math.round((strain.dailyStrain / 21) * 100))}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                  Recovery-gated optimal zone: {strain.targetStrainMin} – {strain.targetStrainMax}
                </p>
              </div>

              <div className="border-t border-[#27272A] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Banister ACWR (7d / 28d)</span>
                  <Badge variant="outline" className={`text-[10px] ${toneBadge(strain.acwrTone)}`}>
                    {strain.acwrStatus}
                  </Badge>
                </div>
                <p className="mt-1.5 text-xl font-semibold text-zinc-100 tabular-nums">
                  {strain.acwr !== null ? strain.acwr.toFixed(2) : "—"}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                  Acute 7d avg: {strain.acuteLoad7d} · Chronic avg: {strain.chronicLoad28d} (sweet spot 0.80–1.30)
                </p>
              </div>
            </div>
          </Card>

          {/* Oura / Whoop Sleep Debt */}
          <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-100">
                <MoonStar className="size-4 text-sky-400" />
                Sleep Need &amp; Debt
              </span>
              <Badge variant="outline" className={`text-[10px] ${toneBadge(sleepDebt.sleepDebtTone)}`}>
                {sleepDebt.sleepDebtStatus}
              </Badge>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-baseline justify-between">
                <span className="text-zinc-400">7-Day Cumulative Debt</span>
                <span className="text-lg font-semibold text-zinc-50 tabular-nums">
                  {sleepDebt.cumulativeDebt7dMinutes === 0
                    ? "0m"
                    : formatMinutes(sleepDebt.cumulativeDebt7dMinutes)}
                </span>
              </div>

              <div className="rounded-lg border border-[#27272A] bg-[#09090B] p-3 space-y-1.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Last Night</span>
                  <span className="font-medium text-zinc-100">
                    {sleepDebt.sleepPending
                      ? "Pending sync"
                      : formatMinutes(sleepDebt.actualSleepMinutes)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Tonight&apos;s Sleep Need</span>
                  <span className="font-medium text-sky-400">
                    {formatMinutes(sleepDebt.sleepNeedMinutes)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Today&apos;s Deficit</span>
                  <span className="font-medium text-zinc-200">
                    {sleepDebt.sleepPending
                      ? "Pending sync"
                      : formatMinutes(sleepDebt.debtTodayMinutes)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Sleep Consistency</span>
                  <span className="font-medium text-emerald-400">
                    {sleepDebt.consistencyScore !== null ? `${sleepDebt.consistencyScore}%` : "Need 3+ nights"}
                  </span>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* 3. Multi-Day History Chart */}
      <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
        <CardHeader className="flex flex-col gap-3 p-0 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-sm font-medium text-zinc-100">
              Multi-Day Performance &amp; Nervous System Trends
            </CardTitle>
            <p className="text-xs text-zinc-500">
              Full local history across all synced wearable days (no 30-day paywall limit)
            </p>
          </div>
          <div className="inline-flex w-fit rounded-lg border border-[#27272A] bg-[#09090B] p-0.5 text-xs">
            {(
              [
                { id: "autonomic", label: "Battery vs Stress" },
                { id: "strain", label: "Strain vs Readiness" },
                { id: "sleep", label: "Sleep vs Need" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setChartTab(t.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  chartTab === t.id
                    ? "bg-[#18181B] text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-200"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="h-64 p-0">
          {history.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Sync Samsung Health data to unlock multi-day trends.
            </div>
          ) : mounted ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={history} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" stroke="#71717A" fontSize={11} tickLine={false} />
                <YAxis stroke="#71717A" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#09090B",
                    borderColor: "#27272A",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                {chartTab === "autonomic" && (
                  <>
                    <Line
                      type="monotone"
                      dataKey="battery"
                      name="Body Battery %"
                      stroke="#10B981"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="stress"
                      name="Stress %"
                      stroke="#F59E0B"
                      strokeWidth={2}
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="focus"
                      name="Focus %"
                      stroke="#38BDF8"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </>
                )}
                {chartTab === "strain" && (
                  <>
                    <Bar dataKey="strain" name="Strain (0-21)" fill="#FB7185" radius={[4, 4, 0, 0]} />
                    <Line
                      type="monotone"
                      dataKey="readiness"
                      name="Readiness %"
                      stroke="#10B981"
                      strokeWidth={2}
                      dot={false}
                    />
                  </>
                )}
                {chartTab === "sleep" && (
                  <>
                    <Bar dataKey="sleepHours" name="Sleep (hrs)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                    <Line
                      type="monotone"
                      dataKey="sleepNeedHours"
                      name="Sleep Need (hrs)"
                      stroke="#F59E0B"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </>
                )}
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full w-full rounded-lg border border-[#27272A]/60 bg-[#09090B]/40" />
          )}
        </CardContent>
      </Card>

      {/* 4. Welltory Lifestyle & Habit Correlations */}
      <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
        <CardHeader className="p-0 pb-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="size-4 text-emerald-400" />
            <CardTitle className="text-sm font-medium text-zinc-100">
              Data-Driven Lifestyle Correlations (Pearson r)
            </CardTitle>
          </div>
          <p className="text-xs text-zinc-500">
            Automatically discovered from your actual recorded watch days, workouts &amp; hydration logs (requires 5+ paired days)
          </p>
        </CardHeader>

        <CardContent className="p-0">
          {correlations.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#27272A] bg-[#09090B]/50 p-6 text-center text-xs text-zinc-500">
              Keep syncing daily telemetry and logging meals/water—correlations appear automatically once 5+ paired days show measurable signal.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {correlations.map((c) => (
                <div
                  key={c.id}
                  className="space-y-2 rounded-xl border border-[#27272A] bg-[#09090B]/70 p-4 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-zinc-100">{c.title}</p>
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 font-mono text-[10px] tabular-nums",
                        c.direction === "positive"
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                          : "border-amber-500/25 bg-amber-500/10 text-amber-400"
                      )}
                    >
                      r = {c.r > 0 ? "+" : ""}{c.r} (n={c.sampleCount})
                    </Badge>
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-400">{c.takeaway}</p>
                  <p className="text-[10px] text-zinc-500 uppercase">
                    {c.strength} link · {c.driver} → {c.outcome}
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 5. Daily Journal, Blood Pressure & Guided Breathwork */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-7">
          <CardHeader className="p-0 pb-4">
            <div className="flex items-center gap-2">
              <HeartPulse className="size-4 text-rose-400" />
              <CardTitle className="text-base font-medium text-zinc-100">
                Daily Journal, Symptoms &amp; Blood Pressure ({initialBundle.referenceDate})
              </CardTitle>
            </div>
            <p className="text-xs text-zinc-500">
              Factors lifestyle stressors, caffeine/late meals, and blood pressure directly into Stress, Body Battery &amp; CSV exports
            </p>
          </CardHeader>

          <CardContent className="space-y-4 p-0 text-xs">
            {/* 1-5 Ratings */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { label: "Energy (1-5)", value: energyRating, setter: setEnergyRating },
                { label: "Perceived Stress (1-5)", value: stressRating, setter: setStressRating },
                { label: "Muscle Soreness (1-5)", value: sorenessRating, setter: setSorenessRating },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-[#27272A] bg-[#09090B] p-3"
                >
                  <p className="text-[11px] text-zinc-400">{item.label}</p>
                  <div className="mt-2 flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => item.setter(n)}
                        className={cn(
                          "flex-1 rounded py-1 font-mono text-xs font-medium transition-colors",
                          item.value === n
                            ? "bg-emerald-500 text-zinc-950"
                            : "border border-[#27272A] bg-[#111114] text-zinc-400 hover:text-zinc-200"
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Optional Blood Pressure & SpO2 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400 uppercase">
                  BP Systolic (mmHg)
                </label>
                <input
                  type="number"
                  min={60}
                  max={260}
                  placeholder="e.g. 118"
                  value={bpSys}
                  onChange={(e) => setBpSys(e.target.value)}
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400 uppercase">
                  BP Diastolic (mmHg)
                </label>
                <input
                  type="number"
                  min={40}
                  max={160}
                  placeholder="e.g. 76"
                  value={bpDia}
                  onChange={(e) => setBpDia(e.target.value)}
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400 uppercase">
                  SpO2 % (optional)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={70}
                  max={100}
                  placeholder="e.g. 98"
                  value={spo2}
                  onChange={(e) => setSpo2(e.target.value)}
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                />
              </div>
            </div>

            {/* Lifestyle Tags */}
            <div className="space-y-1.5">
              <p className="text-[11px] text-zinc-400 uppercase">Lifestyle Context Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {JOURNAL_TAGS.map((tag) => {
                  const active = tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                        active
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-[#27272A] bg-[#09090B] text-zinc-400 hover:text-zinc-200"
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400 uppercase">Journal Notes</label>
              <input
                type="text"
                placeholder="How you felt waking up, fatigue triggers, focus quality..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-xs">
                {savedCheckinBanner && (
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <CheckCircle2 className="size-3.5" />
                    Check-in saved—Battery &amp; Stress recalculated.
                  </span>
                )}
                {checkinError && <span className="text-rose-400">{checkinError}</span>}
              </div>
              <Button
                type="button"
                disabled={savingCheckin}
                onClick={() => void saveCheckin()}
                className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
              >
                <Activity className="size-3.5" />
                {savingCheckin ? "Saving..." : "Save Daily Check-In"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="xl:col-span-5">
          <BreathingPacer onCompleteLog={() => saveCheckin(["Breathwork"])} />
        </div>
      </div>

      {/* Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#27272A] bg-[#111114] p-3.5 text-xs text-zinc-400">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" />
        <p>{initialBundle.disclaimer}</p>
      </div>
    </div>
  );
}
