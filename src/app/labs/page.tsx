import { AppShell } from "@/components/app-shell";
import { LabsClient } from "@/components/labs/labs-client";
import { getModelConfigStatus } from "@/lib/ai/provider";
import { getSupabaseServerReadClient } from "@/lib/supabase/server";
import type { LabReportRow } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function LabsPage() {
  const aiStatus = getModelConfigStatus();
  const supabase = getSupabaseServerReadClient();
  let reports: LabReportRow[] = [];

  if (supabase) {
    const { data } = await supabase
      .from("lab_reports")
      .select("*")
      .order("report_date", { ascending: false })
      .limit(30);
    reports = (data ?? []) as LabReportRow[];
  }

  return (
    <AppShell>
      <LabsClient
        initialReports={reports}
        aiStatus={aiStatus}
        defaultDate={new Date().toISOString().slice(0, 10)}
      />
    </AppShell>
  );
}
