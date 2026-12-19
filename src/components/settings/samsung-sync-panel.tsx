"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  FileSpreadsheet,
  KeyRound,
  Smartphone,
  Upload,
  Watch,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeHealthCard } from "@/components/settings/native-health-card";
import { cn } from "@/lib/utils";

interface SyncStats {
  supabaseConnected: boolean;
  ingestKeyConfigured: boolean;
  totalDaysCount: number;
  totalWorkoutsCount: number;
  latestDate: string | null;
}

interface ImportResponse {
  ok?: boolean;
  daysUpserted?: number;
  workoutsInserted?: number;
  filesProcessed?: string[];
  dateRange?: { from: string; to: string } | null;
  warnings?: string[];
  error?: string;
  details?: string;
}

const HC_SAMPLE_PAYLOAD = `{
  "records": [
    {
      "recordType": "StepsRecord",
      "startTime": "2026-12-18T00:00:00Z",
      "endTime": "2026-12-18T23:59:00Z",
      "count": 8420
    },
    {
      "recordType": "ActiveCaloriesBurnedRecord",
      "startTime": "2026-12-18T06:00:00Z",
      "endTime": "2026-12-18T20:00:00Z",
      "energy": { "inKilocalories": 540 }
    },
    {
      "recordType": "SleepSessionRecord",
      "startTime": "2026-12-17T23:00:00Z",
      "endTime": "2026-12-18T06:15:00Z"
    },
    {
      "recordType": "RestingHeartRateRecord",
      "time": "2026-12-18T06:15:00Z",
      "beatsPerMinute": 56
    }
  ]
}`;

const FLAT_SAMPLE_PAYLOAD = `{
  "date": "2026-12-18",
  "steps": 8420,
  "active_calories": 540,
  "sleep_minutes": 435,
  "resting_hr": 56
}`;

export function SamsungSyncPanel({ stats }: { stats: SyncStats }) {
  const router = useRouter();
  const [files, setFiles] = React.useState<File[]>([]);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [importResult, setImportResult] = React.useState<ImportResponse | null>(
    null
  );
  const [payloadTab, setPayloadTab] = React.useState<"hc" | "flat">("hc");
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [origin, setOrigin] = React.useState("http://localhost:3000");

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const webhookUrl = `${origin}/api/ingest/health`;

  function handleCopy(id: string, value: string) {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  }

  function addFiles(incoming: FileList | null) {
    if (!incoming) return;
    const csvs = Array.from(incoming).filter((f) =>
      f.name.toLowerCase().endsWith(".csv")
    );
    if (csvs.length === 0) return;

    setFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      const merged = [...prev];
      for (const f of csvs) {
        if (!existingNames.has(f.name)) {
          merged.push(f);
        }
      }
      return merged.slice(0, 12);
    });
    setImportResult(null);
  }

  function removeFile(name: string) {
    setFiles((prev) => prev.filter((f) => f.name !== name));
  }

  async function handleImport() {
    if (files.length === 0 || isUploading) return;

    setIsUploading(true);
    setImportResult(null);

    try {
      const formData = new FormData();
      for (const file of files) {
        formData.append("files", file);
      }

      const res = await fetch("/api/ingest/samsung", {
        method: "POST",
        body: formData,
      });

      const rawText = await res.text();
      let json: ImportResponse;
      try {
        json = JSON.parse(rawText) as ImportResponse;
      } catch {
        setImportResult({
          error: `Server returned HTTP ${res.status} (non-JSON response). Check terminal logs.`,
        });
        return;
      }

      setImportResult(json);

      if (res.ok && json.ok) {
        setFiles([]);
        router.refresh();
      }
    } catch {
      setImportResult({
        error:
          "Cannot reach the VitalOS server on this address. Make sure `npm run dev` is running in E:\\AI\\projects\\vital-coach.",
      });
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Connection Status Strip */}
      <section aria-label="Telemetry connection status">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium tracking-wider text-zinc-400 uppercase">
                <Database className="size-3.5 text-zinc-400" />
                Supabase Store
              </span>
              <Badge
                variant="outline"
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px]",
                  stats.supabaseConnected
                    ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                    : "border-amber-500/25 bg-amber-500/10 text-amber-400"
                )}
              >
                {stats.supabaseConnected ? "Connected" : "Unconfigured"}
              </Badge>
            </div>
            <p className="mt-3 text-xl font-semibold text-zinc-50 tabular-nums">
              {stats.totalDaysCount}{" "}
              <span className="text-xs font-normal text-zinc-400">
                days · {stats.totalWorkoutsCount} workouts
              </span>
            </p>
          </Card>

          <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium tracking-wider text-zinc-400 uppercase">
                <KeyRound className="size-3.5 text-zinc-400" />
                Webhook Auth
              </span>
              <Badge
                variant="outline"
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px]",
                  stats.ingestKeyConfigured
                    ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                    : "border-rose-500/25 bg-rose-500/10 text-rose-400"
                )}
              >
                {stats.ingestKeyConfigured ? "INGEST_API_KEY Set" : "Missing"}
              </Badge>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-zinc-400">
              Bearer token stored in <code className="text-zinc-200">.env.local</code>
            </p>
          </Card>

          <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-medium tracking-wider text-zinc-400 uppercase">
                <Watch className="size-3.5 text-zinc-400" />
                Latest Metric Date
              </span>
              <span className="text-[11px] text-zinc-500">daily_metrics</span>
            </div>
            <p className="mt-3 text-xl font-semibold text-zinc-50 tabular-nums">
              {stats.latestDate ?? "No data yet"}
            </p>
          </Card>
        </div>
      </section>

      {/* Native Android App Direct Sync */}
      <NativeHealthCard />

      {/* Main Two-Column Sync Setup */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Option A: Samsung Health CSV Importer */}
        <Card className="flex h-full flex-col justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-6">
          <div className="space-y-4">
            <CardHeader className="flex flex-row items-start justify-between gap-3 p-0">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
                  <FileSpreadsheet className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-medium text-zinc-100">
                    Import Samsung Health Export (.csv)
                  </CardTitle>
                  <p className="text-xs text-zinc-500">
                    Works immediately on localhost — no extra phone apps needed
                  </p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 p-0">
              <div className="rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3.5 text-xs leading-relaxed text-zinc-400">
                <p className="font-medium text-zinc-200">
                  How to export from your Android phone:
                </p>
                <ol className="mt-1.5 list-inside list-decimal space-y-1">
                  <li>
                    Open <span className="text-zinc-200">Samsung Health</span>{" "}
                    (after your LTE watch syncs) →{" "}
                    <span className="text-zinc-200">Settings</span> →{" "}
                    <span className="text-zinc-200">Download personal data</span>.
                  </li>
                  <li>
                    Upload the exported <code className="text-zinc-200">.csv</code>{" "}
                    files below (e.g.{" "}
                    <code className="text-zinc-300">pedometer_day_summary</code>,{" "}
                    <code className="text-zinc-300">sleep</code>,{" "}
                    <code className="text-zinc-300">heart_rate</code>,{" "}
                    <code className="text-zinc-300">exercise</code>).
                  </li>
                </ol>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  addFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-7 text-center transition-colors",
                  isDragging
                    ? "border-emerald-400 bg-emerald-500/5"
                    : "border-[#27272A] bg-[#09090B]/40 hover:border-zinc-600"
                )}
              >
                <Upload className="size-5 text-zinc-400" />
                <p className="mt-2 text-sm font-medium text-zinc-200">
                  Drop Samsung Health CSV files here
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  or click to browse (up to 12 .csv files, 50 MB total)
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  multiple
                  className="hidden"
                  onChange={(e) => addFiles(e.target.files)}
                />
              </div>

              {files.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Selected files ({files.length})</span>
                    <button
                      type="button"
                      onClick={() => setFiles([])}
                      className="text-zinc-500 hover:text-zinc-300"
                    >
                      Clear all
                    </button>
                  </div>
                  <ul className="max-h-36 space-y-1.5 overflow-y-auto">
                    {files.map((file) => (
                      <li
                        key={file.name}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-1.5 text-xs"
                      >
                        <span className="truncate text-zinc-200">
                          {file.name}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="text-zinc-500 tabular-nums">
                            {Math.max(1, Math.round(file.size / 1024))} KB
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${file.name}`}
                            onClick={() => removeFile(file.name)}
                            className="text-zinc-500 hover:text-zinc-200"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {importResult && (
                <div
                  className={cn(
                    "rounded-lg border p-3 text-xs",
                    importResult.ok
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                  )}
                >
                  {importResult.ok ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-medium text-emerald-300">
                          <CheckCircle2 className="size-3.5" />
                          Synced {importResult.daysUpserted} days &amp;{" "}
                          {importResult.workoutsInserted} workouts
                        </span>
                        <Link
                          href="/"
                          className="inline-flex items-center gap-1 font-medium text-emerald-300 underline-offset-2 hover:underline"
                        >
                          View Overview
                          <ArrowRight className="size-3" />
                        </Link>
                      </div>
                      {importResult.dateRange && (
                        <p className="text-emerald-200/80 tabular-nums">
                          Date range: {importResult.dateRange.from} →{" "}
                          {importResult.dateRange.to}
                        </p>
                      )}
                      {importResult.warnings &&
                        importResult.warnings.length > 0 && (
                          <p className="text-amber-300">
                            Note: {importResult.warnings.join(" ")}
                          </p>
                        )}
                    </div>
                  ) : (
                    <p>{importResult.error ?? "Import failed."}</p>
                  )}
                </div>
              )}
            </CardContent>
          </div>

          <div className="mt-5 border-t border-[#27272A] pt-4">
            <Button
              type="button"
              onClick={handleImport}
              disabled={files.length === 0 || isUploading}
              className="w-full bg-emerald-500 text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {isUploading ? "Importing to Supabase..." : "Import CSV to Supabase"}
            </Button>
          </div>
        </Card>

        {/* Option B: Android Health Connect Auto-Sync */}
        <Card className="flex h-full flex-col justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-6">
          <div className="space-y-4">
            <CardHeader className="flex flex-row items-start justify-between gap-3 p-0">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
                  <Smartphone className="size-4" />
                </div>
                <div>
                  <CardTitle className="text-base font-medium text-zinc-100">
                    Automatic Android Health Connect Sync
                  </CardTitle>
                  <p className="text-xs text-zinc-500">
                    Continuous Watch LTE → Samsung Health → Health Connect → Webhook
                  </p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 p-0">
              <div className="space-y-2.5 rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3.5 text-xs leading-relaxed text-zinc-400">
                <div className="flex gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-[#27272A] bg-[#111114] text-[11px] font-semibold text-zinc-200">
                    1
                  </span>
                  <p>
                    <span className="font-medium text-zinc-200">
                      Enable Health Connect:
                    </span>{" "}
                    On your Android phone, open{" "}
                    <span className="text-zinc-200">
                      Samsung Health → Settings → Health Connect
                    </span>{" "}
                    and allow Steps, Sleep, Heart Rate, Active Calories, and Exercise.
                  </p>
                </div>
                <div className="flex gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-[#27272A] bg-[#111114] text-[11px] font-semibold text-zinc-200">
                    2
                  </span>
                  <p>
                    <span className="font-medium text-zinc-200">
                      Connect a Phone Bridge:
                    </span>{" "}
                    Install an open-source Health Connect webhook app (e.g.{" "}
                    <span className="text-zinc-200">HC Webhook</span> or{" "}
                    <span className="text-zinc-200">HCGateway</span>) and point it
                    to the endpoint below.
                  </p>
                </div>
                <div className="flex gap-2.5">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-[#27272A] bg-[#111114] text-[11px] font-semibold text-zinc-200">
                    3
                  </span>
                  <p>
                    <span className="font-medium text-zinc-200">
                      Reachability over LTE:
                    </span>{" "}
                    On home Wi-Fi, replace <code className="text-zinc-200">localhost</code>{" "}
                    with your PC&apos;s LAN IP. For true LTE sync anywhere, deploy
                    VitalOS (e.g. Vercel) or use a Cloudflare Tunnel.
                  </p>
                </div>
              </div>

              {/* Endpoint & Auth Copy Fields */}
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <span className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                    Webhook Endpoint (POST)
                  </span>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2">
                    <code className="truncate font-mono text-xs text-emerald-400">
                      {webhookUrl}
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Copy webhook URL"
                      onClick={() => handleCopy("url", webhookUrl)}
                      className="shrink-0 text-zinc-400 hover:text-zinc-100"
                    >
                      {copiedId === "url" ? (
                        <Check className="size-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                    Required Authorization Header
                  </span>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2">
                    <code className="truncate font-mono text-xs text-zinc-300">
                      Authorization: Bearer &lt;INGEST_API_KEY from .env.local&gt;
                    </code>
                  </div>
                </div>
              </div>

              {/* Payload Format Switcher */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#09090B] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setPayloadTab("hc")}
                      className={cn(
                        "rounded-md px-2.5 py-1 transition-colors",
                        payloadTab === "hc"
                          ? "bg-[#18181B] font-medium text-zinc-100"
                          : "text-zinc-400 hover:text-zinc-200"
                      )}
                    >
                      Health Connect Batch
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayloadTab("flat")}
                      className={cn(
                        "rounded-md px-2.5 py-1 transition-colors",
                        payloadTab === "flat"
                          ? "bg-[#18181B] font-medium text-zinc-100"
                          : "text-zinc-400 hover:text-zinc-200"
                      )}
                    >
                      Flat JSON
                    </button>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      handleCopy(
                        "payload",
                        payloadTab === "hc"
                          ? HC_SAMPLE_PAYLOAD
                          : FLAT_SAMPLE_PAYLOAD
                      )
                    }
                    className="text-xs text-zinc-400 hover:text-zinc-100"
                  >
                    {copiedId === "payload" ? (
                      <>
                        <Check className="size-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3" />
                        Copy JSON
                      </>
                    )}
                  </Button>
                </div>

                <pre className="max-h-48 overflow-auto rounded-lg border border-[#27272A] bg-[#09090B] p-3 font-mono text-[11px] leading-relaxed text-zinc-300">
                  {payloadTab === "hc" ? HC_SAMPLE_PAYLOAD : FLAT_SAMPLE_PAYLOAD}
                </pre>
              </div>
            </CardContent>
          </div>
        </Card>
      </div>
    </div>
  );
}
