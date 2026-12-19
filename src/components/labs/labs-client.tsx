"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  FlaskConical,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ProfileRecommendationPayload } from "@/app/api/profile/recommend/route";
import { ProfileRecommendationPanel } from "@/components/settings/profile-recommendation-panel";
import { deriveLabActionPlan } from "@/lib/analytics/lab-action-plan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ModelConfigStatus } from "@/lib/ai/provider";
import type { LabBiomarker, LabReportRow } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

function statusClass(status: LabBiomarker["status"]) {
  switch (status) {
    case "optimal":
      return "border-emerald-500/25 bg-emerald-500/10 text-emerald-400";
    case "borderline":
      return "border-amber-500/25 bg-amber-500/10 text-amber-400";
    case "out_of_range":
      return "border-rose-500/25 bg-rose-500/10 text-rose-400";
  }
}

function statusText(status: LabBiomarker["status"]) {
  switch (status) {
    case "optimal":
      return "Optimal";
    case "borderline":
      return "Borderline";
    case "out_of_range":
      return "Out of Range";
  }
}

export function LabsClient({
  initialReports,
  aiStatus,
  defaultDate,
}: {
  initialReports: LabReportRow[];
  aiStatus: ModelConfigStatus;
  defaultDate: string;
}) {
  const router = useRouter();
  const [reports, setReports] = React.useState<LabReportRow[]>(initialReports);
  const [tab, setTab] = React.useState<"upload" | "manual">("upload");

  React.useEffect(() => {
    setReports(initialReports);
  }, [initialReports]);

  // Upload / AI extraction
  const [file, setFile] = React.useState<File | null>(null);
  const [rawText, setRawText] = React.useState("");
  const [reportDate, setReportDate] = React.useState(defaultDate);
  const [labName, setLabName] = React.useState("");
  const [category, setCategory] = React.useState("Comprehensive Metabolic & Lipids");
  const [analyzing, setAnalyzing] = React.useState(false);
  const [latestUploadedReport, setLatestUploadedReport] =
    React.useState<LabReportRow | null>(null);
  const [latestAwareness, setLatestAwareness] = React.useState<string[]>([]);
  const [tuningProposal, setTuningProposal] =
    React.useState<ProfileRecommendationPayload | null>(null);
  const [loadingTuning, setLoadingTuning] = React.useState(false);
  const [tuningError, setTuningError] = React.useState<string | null>(null);
  const [applyingTuning, setApplyingTuning] = React.useState(false);
  const [appliedTuningBanner, setAppliedTuningBanner] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Manual single-panel builder
  const [mName, setMName] = React.useState("");
  const [mVal, setMVal] = React.useState("");
  const [mUnit, setMUnit] = React.useState("");
  const [mRange, setMRange] = React.useState("");
  const [mStatus, setMStatus] = React.useState<LabBiomarker["status"]>("optimal");
  const [manualMarkers, setManualMarkers] = React.useState<LabBiomarker[]>([]);
  const [savingManual, setSavingManual] = React.useState(false);

  const fileRef = React.useRef<HTMLInputElement>(null);

  async function handleAiExtract(e: React.FormEvent) {
    e.preventDefault();
    if (analyzing) return;

    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const form = new FormData();
      if (file) form.append("file", file);
      if (rawText.trim()) form.append("raw_text", rawText.trim());
      if (reportDate) form.append("report_date", reportDate);
      if (labName.trim()) form.append("lab_name", labName.trim());
      if (category.trim()) form.append("category", category.trim());

      const res = await fetch("/api/labs/analyze", {
        method: "POST",
        body: form,
      });
      const json = (await res.json()) as {
        report?: LabReportRow;
        awarenessHighlights?: string[];
        error?: string;
        details?: string;
        hint?: string;
      };
      if (!res.ok || !json.report) {
        const msg = json.hint
          ? `${json.error} ${json.hint}`
          : json.details
            ? `${json.error ?? "Extraction failed."} (${json.details})`
            : json.error ?? "Extraction failed.";
        setErrorMsg(msg);
        return;
      }

      setReports((prev) => [json.report!, ...prev]);
      setLatestUploadedReport(json.report);
      setLatestAwareness(json.awarenessHighlights ?? []);
      setFile(null);
      setRawText("");
      router.refresh();

      // Automatically evaluate whether Athlete Profile targets should be tuned based on this new report
      void requestProfileTuning(json.report);
    } catch {
      setErrorMsg("Network error extracting lab report.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function requestProfileTuning(report: LabReportRow) {
    setLoadingTuning(true);
    setTuningProposal(null);
    setTuningError(null);
    setAppliedTuningBanner(false);
    try {
      const res = await fetch("/api/profile/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          triggerContext: `Newly uploaded ${report.lab_name} (${report.category}) dated ${report.report_date}. Evaluate if body metrics or daily nutrition/hydration/step targets should be dynamically tuned.`,
        }),
      });
      const json = (await res.json()) as {
        recommendation?: ProfileRecommendationPayload;
        error?: string;
        details?: string;
      };
      if (res.ok && json.recommendation) {
        setTuningProposal(json.recommendation);
      } else {
        setTuningError(json.details ? `${json.error} (${json.details})` : json.error ?? "Could not evaluate profile tuning.");
      }
    } catch {
      setTuningError("Network error checking profile target recommendations.");
    } finally {
      setLoadingTuning(false);
    }
  }

  async function handleApproveTuning() {
    if (!tuningProposal || applyingTuning) return;
    setApplyingTuning(true);
    try {
      const p = tuningProposal.proposed;
      let currentDisplayName = "Athlete";
      try {
        const curRes = await fetch("/api/profile");
        if (curRes.ok) {
          const curJson = (await curRes.json()) as { profile?: { display_name?: string } };
          if (curJson.profile?.display_name) currentDisplayName = curJson.profile.display_name;
        }
      } catch {
        // fallback to Athlete
      }
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: currentDisplayName,
          primary_goal: p.primary_goal,
          height_cm: p.height_cm,
          weight_kg: p.weight_kg,
          goal_weight_kg: p.goal_weight_kg,
          daily_calorie_target: p.daily_calorie_target,
          daily_protein_g: p.daily_protein_g,
          daily_fiber_g: p.daily_fiber_g,
          daily_water_target_ml: p.daily_water_target_ml,
          daily_step_target: p.daily_step_target,
          dietary_notes: p.dietary_notes,
        }),
      });
      if (res.ok) {
        setAppliedTuningBanner(true);
        router.refresh();
      }
    } finally {
      setApplyingTuning(false);
    }
  }

  function addManualMarker() {
    if (!mName.trim() || !mVal.trim()) return;
    setManualMarkers((prev) => [
      ...prev,
      {
        name: mName.trim(),
        value: mVal.trim(),
        unit: mUnit.trim(),
        referenceRange: mRange.trim(),
        status: mStatus,
      },
    ]);
    setMName("");
    setMVal("");
    setMUnit("");
    setMRange("");
    setMStatus("optimal");
  }

  async function handleManualSave(e: React.FormEvent) {
    e.preventDefault();
    if (savingManual || manualMarkers.length === 0) return;

    setSavingManual(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/labs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report_date: reportDate,
          lab_name: labName.trim() || "Self-Logged Panel",
          category: category.trim() || "Bloodwork",
          biomarkers_json: manualMarkers,
          summary:
            "Manually logged biomarkers. Review flagged ranges with a qualified healthcare clinician.",
        }),
      });
      const json = (await res.json()) as { report?: LabReportRow; error?: string };
      if (!res.ok || !json.report) {
        setErrorMsg(json.error ?? "Failed to save lab report.");
        return;
      }
      setReports((prev) => [json.report!, ...prev]);
      setManualMarkers([]);
      router.refresh();
    } catch {
      setErrorMsg("Network error saving lab report.");
    } finally {
      setSavingManual(false);
    }
  }

  async function handleDeleteReport(id: string) {
    const res = await fetch(`/api/labs?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setReports((prev) => prev.filter((r) => r.id !== id));
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
          Biomarkers &amp; Bloodwork
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
          Lab Reports
        </h1>
      </div>

      {/* Mandatory Non-Medical Disclaimer Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#27272A] bg-[#111114] p-3.5 text-xs text-zinc-400">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" />
        <p>
          VitalOS provides <strong className="text-zinc-200">Performance &amp; Fitness Coach</strong>{" "}
          context only—never medical diagnosis or treatment. Always consult a
          licensed physician or healthcare professional regarding abnormal or
          borderline lab markers.
        </p>
      </div>

      {/* Immediate Post-Upload Summary & Awareness Highlight Card */}
      {latestUploadedReport && (
        <Card className="border border-emerald-500/35 bg-[#111114] p-5 ring-0">
          <CardHeader className="flex flex-row items-start justify-between gap-3 p-0 pb-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="size-5 shrink-0 text-emerald-400" />
              <div>
                <CardTitle className="text-base font-medium text-zinc-100">
                  Report Uploaded: {latestUploadedReport.lab_name} ({latestUploadedReport.report_date})
                </CardTitle>
                <p className="text-xs text-zinc-400">
                  {latestUploadedReport.category} ·{" "}
                  {(latestUploadedReport.biomarkers_json ?? []).length} metrics extracted
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(() => {
                const markers = latestUploadedReport.biomarkers_json ?? [];
                const flagged = markers.filter((m) => m.status !== "optimal").length;
                return (
                  <Badge
                    variant="outline"
                    className={cn(
                      "rounded-full px-2.5 py-0.5",
                      flagged > 0
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    )}
                  >
                    {flagged > 0 ? `${flagged} metric(s) to watch` : "All optimal"}
                  </Badge>
                );
              })()}
            </div>
          </CardHeader>

          <CardContent className="space-y-3 p-0 text-xs">
            {latestUploadedReport.summary && (
              <div className="rounded-lg border border-[#27272A] bg-[#09090B] p-3.5 leading-relaxed whitespace-pre-line text-zinc-200">
                {latestAwareness.length > 0
                  ? latestUploadedReport.summary.split("\n\nKey Things to Be Aware Of:")[0]
                  : latestUploadedReport.summary}
              </div>
            )}

            {latestAwareness.length > 0 && (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3.5">
                <p className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <Sparkles className="size-3.5" />
                  Key Things to Be Aware Of
                </p>
                <ul className="mt-2 space-y-1.5 text-zinc-200">
                  {latestAwareness.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {loadingTuning && (
              <div className="flex items-center gap-2 text-zinc-400">
                <Loader2 className="size-3.5 animate-spin text-emerald-400" />
                Evaluating whether your Athlete Profile &amp; daily targets should be tuned based on this report...
              </div>
            )}

            {tuningError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-amber-200">
                <span>Profile tuning check paused: {tuningError}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void requestProfileTuning(latestUploadedReport)}
                  className="border-amber-500/30 bg-[#09090B] text-amber-300"
                >
                  Retry Tuning Check
                </Button>
              </div>
            )}

            {tuningProposal && (
              <ProfileRecommendationPanel
                recommendation={tuningProposal}
                applying={applyingTuning}
                appliedBanner={appliedTuningBanner}
                onApprove={() => void handleApproveTuning()}
                onDismiss={() => setTuningProposal(null)}
              />
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Upload / Entry Card */}
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between gap-2 p-0 pb-4">
            <div className="flex items-center gap-2">
              <FlaskConical className="size-4 text-emerald-400" />
              <CardTitle className="text-base font-medium text-zinc-100">
                Add Lab Panel
              </CardTitle>
            </div>
            <div className="inline-flex rounded-lg border border-[#27272A] bg-[#09090B] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTab("upload")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium",
                  tab === "upload" ? "bg-[#18181B] text-zinc-50" : "text-zinc-500"
                )}
              >
                PDF / AI
              </button>
              <button
                type="button"
                onClick={() => setTab("manual")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium",
                  tab === "manual" ? "bg-[#18181B] text-zinc-50" : "text-zinc-500"
                )}
              >
                Manual
              </button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-0">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400 uppercase">
                  Report Date
                </label>
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 [color-scheme:dark]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400 uppercase">
                  Lab Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Quest / Lal PathLabs"
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] text-zinc-400 uppercase">
                Panel Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
              />
            </div>

            {tab === "upload" ? (
              <form onSubmit={handleAiExtract} className="space-y-3">
                {!aiStatus.configured && (
                  <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                    Requires <code>GEMINI_API_KEY</code> or{" "}
                    <code>OPENROUTER_API_KEY</code> in <code>.env.local</code> for
                    PDF/image extraction. Use Manual tab anytime.
                  </p>
                )}

                <div
                  onClick={() => fileRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileRef.current?.click();
                    }
                  }}
                  className="cursor-pointer rounded-xl border border-dashed border-[#27272A] bg-[#09090B]/50 p-5 text-center hover:border-zinc-600"
                >
                  <FileUp className="mx-auto size-5 text-zinc-400" />
                  <p className="mt-2 text-xs font-medium text-zinc-200">
                    {file ? file.name : "Upload Lab Report PDF or Photo"}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    PDF, PNG, or JPG (up to 10 MB)
                  </p>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="application/pdf,image/*"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                </div>

                <textarea
                  rows={3}
                  placeholder="Or paste raw lab results text here (e.g. Vitamin D: 24 ng/mL, HbA1c: 5.4%, Ferritin: 48 ng/mL)..."
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
                />

                {errorMsg && (
                  <p className="text-xs text-rose-400">{errorMsg}</p>
                )}

                <Button
                  type="submit"
                  disabled={analyzing || (!file && !rawText.trim())}
                  className="w-full bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Extracting Biomarkers...
                    </>
                  ) : (
                    "Extract & Save Lab Report"
                  )}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleManualSave} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Marker (e.g. Vitamin D)"
                    value={mName}
                    onChange={(e) => setMName(e.target.value)}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100"
                  />
                  <input
                    type="text"
                    placeholder="Value (e.g. 28)"
                    value={mVal}
                    onChange={(e) => setMVal(e.target.value)}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100"
                  />
                  <input
                    type="text"
                    placeholder="Unit (e.g. ng/mL)"
                    value={mUnit}
                    onChange={(e) => setMUnit(e.target.value)}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100"
                  />
                  <input
                    type="text"
                    placeholder="Ref Range (e.g. 30–100)"
                    value={mRange}
                    onChange={(e) => setMRange(e.target.value)}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={mStatus}
                    onChange={(e) =>
                      setMStatus(e.target.value as LabBiomarker["status"])
                    }
                    className="flex-1 rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100"
                  >
                    <option value="optimal">Optimal</option>
                    <option value="borderline">Borderline</option>
                    <option value="out_of_range">Out of Range</option>
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addManualMarker}
                    className="border-[#27272A] bg-[#09090B] text-zinc-200"
                  >
                    <Plus className="size-3.5" />
                    Add Marker
                  </Button>
                </div>

                {manualMarkers.length > 0 && (
                  <ul className="space-y-1 rounded-lg border border-[#27272A] bg-[#09090B] p-2.5 text-xs">
                    {manualMarkers.map((m, idx) => (
                      <li
                        key={`${m.name}-${idx}`}
                        className="flex items-center justify-between"
                      >
                        <span className="text-zinc-200">
                          {m.name}: {m.value} {m.unit}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn("text-[10px]", statusClass(m.status))}
                        >
                          {statusText(m.status)}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}

                {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

                <Button
                  type="submit"
                  disabled={savingManual || manualMarkers.length === 0}
                  className="w-full bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  {savingManual ? "Saving..." : "Save Manual Panel"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {/* Saved Reports List */}
        <div className="space-y-4 xl:col-span-7">
          {reports.length === 0 ? (
            <Card className="border border-dashed border-[#27272A] bg-[#111114] p-8 text-center ring-0">
              <p className="text-sm text-zinc-400">
                No lab reports logged yet. Upload a blood panel PDF/image or add
                markers manually so your AI Coach can factor them into recovery and
                nutrition guidance.
              </p>
            </Card>
          ) : (
            reports.map((report) => (
              <Card
                key={report.id}
                className="border border-[#27272A] bg-[#111114] p-5 ring-0"
              >
                <CardHeader className="flex flex-row items-start justify-between gap-2 p-0 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base font-medium text-zinc-100">
                        {report.lab_name}
                      </CardTitle>
                      <Badge
                        variant="outline"
                        className="border-[#27272A] bg-[#09090B] text-[11px] text-zinc-400"
                      >
                        {report.category}
                      </Badge>
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-zinc-500">
                      {report.report_date}
                      {report.file_name ? ` · ${report.file_name}` : ""}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Delete lab report"
                    onClick={() => void handleDeleteReport(report.id)}
                    className="text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </CardHeader>

                <CardContent className="space-y-3 p-0">
                  <div className="overflow-x-auto rounded-lg border border-[#27272A]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#27272A] bg-[#09090B] text-[11px] text-zinc-500 uppercase">
                        <tr>
                          <th className="px-3 py-2 font-medium">Biomarker</th>
                          <th className="px-3 py-2 font-medium">Result</th>
                          <th className="px-3 py-2 font-medium">Ref Range</th>
                          <th className="px-3 py-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#27272A]">
                        {(report.biomarkers_json ?? []).map((b, idx) => (
                          <tr key={`${b.name}-${idx}`}>
                            <td className="px-3 py-2 font-medium text-zinc-200">
                              {b.name}
                            </td>
                            <td className="px-3 py-2 text-zinc-100 tabular-nums">
                              {b.value} {b.unit}
                            </td>
                            <td className="px-3 py-2 text-zinc-500 tabular-nums">
                              {b.referenceRange || "—"}
                            </td>
                            <td className="px-3 py-2">
                              <Badge
                                variant="outline"
                                className={cn("text-[10px]", statusClass(b.status))}
                              >
                                {statusText(b.status)}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {report.summary && (
                    <p className="whitespace-pre-line text-xs leading-relaxed text-zinc-400">
                      {report.summary}
                    </p>
                  )}

                  {(() => {
                    const plan = deriveLabActionPlan(report);
                    if (!plan) return null;
                    return (
                      <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3 text-[11px] sm:grid-cols-2">
                        <div>
                          <p className="font-semibold text-emerald-400">
                            Foods &amp; Nutrition Focus
                          </p>
                          <ul className="mt-1 space-y-1 text-zinc-300">
                            {plan.nutritionFocus.map((tip, i) => (
                              <li key={i}>• {tip}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold text-amber-400">
                            Exercises &amp; Workouts Focus
                          </p>
                          <ul className="mt-1 space-y-1 text-zinc-300">
                            {plan.exerciseFocus.map((tip, i) => (
                              <li key={i}>• {tip}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
