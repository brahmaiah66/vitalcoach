import { AppShell } from "@/components/app-shell";
import { InsightsClient } from "@/components/insights/insights-client";
import { loadPerformanceInsights } from "@/lib/analytics/insights-loader";

export const dynamic = "force-dynamic";

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const params = await searchParams;
  const pageData = await loadPerformanceInsights(42, params.date);

  return (
    <AppShell readinessScore={pageData.bundle.triad.readiness}>
      <InsightsClient
        initialBundle={pageData.bundle}
        selectedDate={pageData.selectedDate}
        minDate={pageData.minDate}
        maxDate={pageData.maxDate}
        prevDate={pageData.prevDate}
        nextDate={pageData.nextDate}
      />
    </AppShell>
  );
}
