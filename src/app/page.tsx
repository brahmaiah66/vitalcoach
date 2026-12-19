import { CheckCircle2, Database } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { DailyCoachBrief } from "@/components/dashboard/daily-coach-brief";
import { DailyContextStrip } from "@/components/dashboard/daily-context-strip";
import { DateNavigator } from "@/components/dashboard/date-navigator";
import { HeroBento } from "@/components/dashboard/hero-bento";
import { LabFocusTile } from "@/components/dashboard/lab-focus-tile";
import { SleepCaloriesChart } from "@/components/dashboard/sleep-calories-chart";
import { TelemetryTriadStrip } from "@/components/dashboard/telemetry-triad-strip";
import { loadPerformanceInsights } from "@/lib/analytics/insights-loader";
import { getDashboardData } from "@/lib/dashboard-data";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type { LabReportRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; range?: string }>;
}) {
  const params = await searchParams;
  const parsedRange = Number(params.range);
  const supabase = getSupabaseServerReadClient();
  const [dashboard, insightsData, latestLabRes] = await Promise.all([
    getDashboardData({
      date: params.date,
      range: Number.isFinite(parsedRange) ? parsedRange : 7,
    }),
    loadPerformanceInsights(42, params.date),
    supabase
      ? supabase
          .from("lab_reports")
          .select("*")
          .order("report_date", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const insights = insightsData.bundle;
  const latestLab = (latestLabRes.data ?? null) as LabReportRow | null;

  const {
    metrics,
    trend,
    brief,
    source,
    selectedDate,
    minDate,
    maxDate,
    prevDate,
    nextDate,
    rangeDays,
    dayWorkouts,
    dayNutrition,
  } = dashboard;

  const isLive = source === "supabase";

  return (
    <AppShell readinessScore={metrics.readiness.score}>
      <div className="space-y-5">
        {/* Page Header with Interactive Historical Date Picker */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
              Daily Telemetry · {metrics.dateLabel}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
              Overview
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <DateNavigator
              selectedDate={selectedDate}
              minDate={minDate}
              maxDate={maxDate}
              prevDate={prevDate}
              nextDate={nextDate}
              rangeDays={rangeDays}
            />
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#111114] px-3 py-1.5 text-zinc-400">
              {isLive ? (
                <>
                  <CheckCircle2 className="size-3.5 text-emerald-400" />
                  <span>Live · Supabase</span>
                </>
              ) : (
                <>
                  <Database className="size-3.5 text-zinc-400" />
                  <span>Sample Telemetry</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Top Hero Bento Grid */}
        <HeroBento metrics={metrics} />

        {/* Welltory / Whoop / Garmin / Oura Telemetry Strip */}
        <TelemetryTriadStrip insights={insights} />

        {/* Historical Trend & Daily Coach Brief */}
        <section
          aria-label="Trend and daily coach brief"
          className="grid grid-cols-1 gap-4 xl:grid-cols-12"
        >
          <div className="min-w-0 xl:col-span-7">
            <SleepCaloriesChart
              data={trend}
              selectedDate={selectedDate}
              rangeDays={rangeDays}
            />
          </div>
          <div className="min-w-0 xl:col-span-5">
            <DailyCoachBrief brief={brief} />
          </div>
        </section>

        {/* Selected Day Nutrition & Workouts Strip */}
        <DailyContextStrip
          selectedDate={selectedDate}
          nutrition={dayNutrition}
          workouts={dayWorkouts}
        />

        {/* Daily Lab Watch-Outs & Action Reminder Tile */}
        <LabFocusTile report={latestLab} />
      </div>
    </AppShell>
  );
}
