"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Database,
  ExternalLink,
  FileSpreadsheet,
  HeartPulse,
  KeyRound,
  Moon,
  RefreshCw,
  Save,
  Settings2,
  Shield,
  Smartphone,
  Upload,
  Watch,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getHealthConnectStatus,
  getNativeVitalSyncConfig,
  NATIVE_INGEST_TOKEN_KEY,
  type NativeSyncSummary,
  type NativeVitalSyncConfig,
  openNativeHealthConnectSettings,
  requestNativeHealthPermissions,
  saveNativeVitalSyncConfig,
  syncHealthConnectToBackend,
} from "@/lib/native-health-sync";
import { cn } from "@/lib/utils";

export interface SyncPageInitialState {
  supabaseConnected: boolean;
  ingestKeyConfigured: boolean;
  totalDaysCount: number;
  totalWorkoutsCount: number;
  latestDate: string | null;
  latestUpdatedAt: string | null;
  cloudEdgeBase: string | null;
  todayMetrics: {
    date: string;
    steps: number | null;
    active_calories: number | null;
    sleep_minutes: number | null;
    resting_hr: number | null;
    hrv: number | null;
  } | null;
}

const WEB_SYNC_PREFS_KEY = "vitalos_web_sync_prefs";

function formatMins(mins: number | null | undefined): string {
  if (mins === null || mins === undefined) return "Pending";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m.toString().padStart(2, "0")}m`;
}

export function SyncClient({ initial }: { initial: SyncPageInitialState }) {
  const router = useRouter();
  const [liveState, setLiveState] = React.useState(initial);
  const [isNative, setIsNative] = React.useState(false);
  const [hcAvailable, setHcAvailable] = React.useState(false);
  const [grantedCount, setGrantedCount] = React.useState(0);
  const [totalScopes, setTotalScopes] = React.useState(8);
  const [nativeConfig, setNativeConfig] =
    React.useState<NativeVitalSyncConfig | null>(null);

  // Sync configuration form
  const [cloudEdgeBase, setCloudEdgeBase] = React.useState(
    initial.cloudEdgeBase ?? "https://uagnyaecczyzrdztlvin.supabase.co/functions/v1"
  );
  const [webPortalUrl, setWebPortalUrl] = React.useState("");
  const [ingestKey, setIngestKey] = React.useState("");
  const [daysBack, setDaysBack] = React.useState<number>(7);
  const [autoSyncEnabled, setAutoSyncEnabled] = React.useState<boolean>(true);
  const [intervalMinutes, setIntervalMinutes] = React.useState<number>(30);

  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [isSyncingWatch, setIsSyncingWatch] = React.useState(false);
  const [isSavingConfig, setIsSavingConfig] = React.useState(false);
  const [configBanner, setConfigBanner] = React.useState<string | null>(null);
  const [syncResult, setSyncResult] = React.useState<NativeSyncSummary | null>(
    null
  );

  // Quick manual telemetry update (for desktop / direct entry without CSVs)
  const [manualDate, setManualDate] = React.useState(
    initial.latestDate ?? new Date().toISOString().slice(0, 10)
  );
  const [mSteps, setMSteps] = React.useState("");
  const [mCalories, setMCalories] = React.useState("");
  const [mSleepMins, setMSleepMins] = React.useState("");
  const [mRhr, setMRhr] = React.useState("");
  const [mHrv, setMHrv] = React.useState("");
  const [savingManual, setSavingManual] = React.useState(false);
  const [manualStatus, setManualStatus] = React.useState<string | null>(null);

  // Optional Samsung CSV backfill (collapsed by default)
  const [showCsvBackfill, setShowCsvBackfill] = React.useState(false);
  const [csvFiles, setCsvFiles] = React.useState<File[]>([]);
  const [isUploadingCsv, setIsUploadingCsv] = React.useState(false);
  const [csvResult, setCsvResult] = React.useState<{
    ok?: boolean;
    message?: string;
  } | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const csvInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setLiveState(initial);
  }, [initial]);

  React.useEffect(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

    const storedToken = window.localStorage.getItem(NATIVE_INGEST_TOKEN_KEY) ?? "";
    if (storedToken) setIngestKey(storedToken);

    try {
      const savedPrefs = JSON.parse(
        window.localStorage.getItem(WEB_SYNC_PREFS_KEY) ?? "{}"
      ) as {
        cloudEdgeBase?: string;
        webPortalUrl?: string;
        daysBack?: number;
        autoSyncEnabled?: boolean;
        intervalMinutes?: number;
      };
      if (savedPrefs.cloudEdgeBase) setCloudEdgeBase(savedPrefs.cloudEdgeBase);
      if (savedPrefs.webPortalUrl) setWebPortalUrl(savedPrefs.webPortalUrl);
      else setWebPortalUrl(origin);
      if (savedPrefs.daysBack) setDaysBack(savedPrefs.daysBack);
      if (typeof savedPrefs.autoSyncEnabled === "boolean") {
        setAutoSyncEnabled(savedPrefs.autoSyncEnabled);
      }
      if (savedPrefs.intervalMinutes) setIntervalMinutes(savedPrefs.intervalMinutes);
    } catch {
      setWebPortalUrl(origin);
    }

    void (async () => {
      const nativeCfg = await getNativeVitalSyncConfig();
      if (nativeCfg) {
        setIsNative(true);
        setNativeConfig(nativeCfg);
        setHcAvailable(nativeCfg.healthConnectAvailable);
        setGrantedCount(nativeCfg.grantedCount);
        setTotalScopes(nativeCfg.totalScopes);
        if (nativeCfg.cloudEdgeBase) setCloudEdgeBase(nativeCfg.cloudEdgeBase);
        if (nativeCfg.webPortalUrl) setWebPortalUrl(nativeCfg.webPortalUrl);
        setDaysBack(nativeCfg.daysBack || 7);
        setAutoSyncEnabled(nativeCfg.autoSyncEnabled);
        setIntervalMinutes(nativeCfg.intervalMinutes || 30);
        return;
      }

      const hc = await getHealthConnectStatus();
      setIsNative(hc.isNative);
      setHcAvailable(hc.available);
      setGrantedCount(hc.authorizedScopes.length);
    })();
  }, []);

  async function refreshCloudStatus() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/sync", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as {
          supabaseConnected: boolean;
          ingestKeyConfigured: boolean;
          totalDaysCount: number;
          totalWorkoutsCount: number;
          latestDate: string | null;
          latestUpdatedAt: string | null;
          cloudEdgeBase: string | null;
          latestRow: SyncPageInitialState["todayMetrics"];
        };
        setLiveState((prev) => ({
          ...prev,
          supabaseConnected: json.supabaseConnected,
          ingestKeyConfigured: json.ingestKeyConfigured,
          totalDaysCount: json.totalDaysCount,
          totalWorkoutsCount: json.totalWorkoutsCount,
          latestDate: json.latestDate,
          latestUpdatedAt: json.latestUpdatedAt,
          cloudEdgeBase: json.cloudEdgeBase ?? prev.cloudEdgeBase,
          todayMetrics: json.latestRow ?? prev.todayMetrics,
        }));
      }
      router.refresh();
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleSaveConfiguration(e: React.FormEvent) {
    e.preventDefault();
    if (isSavingConfig) return;
    setIsSavingConfig(true);
    setConfigBanner(null);

    try {
      if (ingestKey.trim()) {
        window.localStorage.setItem(NATIVE_INGEST_TOKEN_KEY, ingestKey.trim());
      }
      window.localStorage.setItem(
        WEB_SYNC_PREFS_KEY,
        JSON.stringify({
          cloudEdgeBase: cloudEdgeBase.trim(),
          webPortalUrl: webPortalUrl.trim(),
          daysBack,
          autoSyncEnabled,
          intervalMinutes,
        })
      );

      if (isNative) {
        await saveNativeVitalSyncConfig({
          cloudEdgeBase: cloudEdgeBase.trim(),
          webPortalUrl: webPortalUrl.trim(),
          ingestApiKey: ingestKey.trim() || undefined,
          daysBack,
          autoSyncEnabled,
          intervalMinutes,
        });
        const refreshed = await getNativeVitalSyncConfig();
        if (refreshed) setNativeConfig(refreshed);
        setConfigBanner(
          autoSyncEnabled
            ? `Saved! Auto-sync scheduled every ${intervalMinutes} min via Android WorkManager.`
            : "Saved native Watch Sync configuration."
        );
      } else {
        setConfigBanner(
          "Sync preferences saved. Use the Cloud Endpoint & Token below in the VitalOS Android APK."
        );
      }
    } finally {
      setIsSavingConfig(false);
    }
  }

  async function handleGrantPermissions() {
    const res = await requestNativeHealthPermissions();
    if (res) {
      setGrantedCount(res.grantedCount);
      setTotalScopes(res.totalScopes);
    }
  }

  async function handleNativeSyncNow() {
    if (isSyncingWatch) return;
    setIsSyncingWatch(true);
    setSyncResult(null);
    try {
      await saveNativeVitalSyncConfig({
        cloudEdgeBase: cloudEdgeBase.trim(),
        webPortalUrl: webPortalUrl.trim(),
        ingestApiKey: ingestKey.trim() || undefined,
        daysBack,
        autoSyncEnabled,
        intervalMinutes,
      });
      const res = await syncHealthConnectToBackend(ingestKey, daysBack);
      setSyncResult(res);
      const updatedCfg = await getNativeVitalSyncConfig();
      if (updatedCfg) setNativeConfig(updatedCfg);
      if (res.ok) {
        await refreshCloudStatus();
      }
    } finally {
      setIsSyncingWatch(false);
    }
  }

  async function handleManualQuickSync(e: React.FormEvent) {
    e.preventDefault();
    if (savingManual) return;
    setSavingManual(true);
    setManualStatus(null);
    try {
      const payload: Record<string, unknown> = { date: manualDate };
      if (mSteps.trim()) payload.steps = Number(mSteps);
      if (mCalories.trim()) payload.active_calories = Number(mCalories);
      if (mSleepMins.trim()) payload.sleep_minutes = Number(mSleepMins);
      if (mRhr.trim()) payload.resting_hr = Number(mRhr);
      if (mHrv.trim()) payload.hrv = Number(mHrv);

      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setManualStatus(json.error ?? "Failed to update telemetry.");
        return;
      }
      setMSteps("");
      setMCalories("");
      setMSleepMins("");
      setMRhr("");
      setMHrv("");
      setManualStatus(`Synced metrics for ${manualDate} directly into Supabase.`);
      await refreshCloudStatus();
    } catch {
      setManualStatus("Network error syncing metrics.");
    } finally {
      setSavingManual(false);
    }
  }

  async function handleCsvUpload() {
    if (csvFiles.length === 0 || isUploadingCsv) return;
    setIsUploadingCsv(true);
    setCsvResult(null);
    try {
      const formData = new FormData();
      for (const f of csvFiles) formData.append("files", f);
      const res = await fetch("/api/ingest/samsung", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        daysUpserted?: number;
        workoutsInserted?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setCsvResult({ ok: false, message: json.error ?? "Import failed." });
        return;
      }
      setCsvFiles([]);
      setCsvResult({
        ok: true,
        message: `Imported ${json.daysUpserted ?? 0} day(s) & ${json.workoutsInserted ?? 0} workout(s).`,
      });
      await refreshCloudStatus();
    } catch {
      setCsvResult({ ok: false, message: "Network error uploading CSV files." });
    } finally {
      setIsUploadingCsv(false);
    }
  }

  function handleCopy(id: string, value: string) {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1600);
  }

  const edgeIngestUrl = `${cloudEdgeBase.replace(/\/$/, "")}/ingest-health`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
            Samsung Galaxy Watch · Health Connect · Cloud Sync
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Watch Sync &amp; Config
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isNative ? (
            <Button
              type="button"
              disabled={isSyncingWatch}
              onClick={() => void handleNativeSyncNow()}
              className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
            >
              <RefreshCw
                className={cn("size-3.5", isSyncingWatch && "animate-spin")}
              />
              {isSyncingWatch ? "Syncing Watch..." : "Sync Watch Now"}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={isRefreshing}
              onClick={() => void refreshCloudStatus()}
              className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
            >
              <RefreshCw
                className={cn("size-3.5", isRefreshing && "animate-spin")}
              />
              {isRefreshing ? "Checking Cloud..." : "Sync / Refresh Cloud Data"}
            </Button>
          )}
        </div>
      </div>

      {/* Live Telemetry & Sync Status Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Database className="size-3.5 text-emerald-400" />
              Cloud Database
            </span>
            <Badge
              variant="outline"
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px]",
                liveState.supabaseConnected
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                  : "border-rose-500/25 bg-rose-500/10 text-rose-400"
              )}
            >
              {liveState.supabaseConnected ? "Connected" : "Offline"}
            </Badge>
          </div>
          <p className="mt-2.5 text-xl font-semibold text-zinc-50 tabular-nums">
            {liveState.totalDaysCount}{" "}
            <span className="text-xs font-normal text-zinc-400">
              days · {liveState.totalWorkoutsCount} workouts
            </span>
          </p>
        </Card>

        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Clock className="size-3.5 text-sky-400" />
              Latest Watch Sync
            </span>
            <span className="font-mono text-[11px] text-zinc-400">
              {liveState.latestDate ?? "None"}
            </span>
          </div>
          <p className="mt-2.5 text-sm font-medium text-zinc-100 tabular-nums">
            {liveState.latestUpdatedAt
              ? new Date(liveState.latestUpdatedAt).toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })
              : "Waiting for first sync"}
          </p>
        </Card>

        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Watch className="size-3.5 text-amber-400" />
              Latest Steps / Burn
            </span>
            <Activity className="size-3.5 text-zinc-500" />
          </div>
          <p className="mt-2.5 text-xl font-semibold text-zinc-50 tabular-nums">
            {(liveState.todayMetrics?.steps ?? 0).toLocaleString("en-US")}{" "}
            <span className="text-xs font-normal text-amber-400">
              · {liveState.todayMetrics?.active_calories ?? 0} kcal
            </span>
          </p>
        </Card>

        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Moon className="size-3.5 text-emerald-400" />
              Sleep / RHR
            </span>
            <HeartPulse className="size-3.5 text-rose-400" />
          </div>
          <p className="mt-2.5 text-xl font-semibold text-zinc-50 tabular-nums">
            {formatMins(liveState.todayMetrics?.sleep_minutes)}{" "}
            <span className="text-xs font-normal text-zinc-400">
              · {liveState.todayMetrics?.resting_hr ? `${liveState.todayMetrics.resting_hr} bpm` : "RHR pending"}
            </span>
          </p>
        </Card>
      </div>

      {/* Main Two-Column Grid: Sync Controls & Configuration */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Sync Now & Watch Bridge */}
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-6">
          <CardHeader className="flex flex-row items-start justify-between gap-2 p-0 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
                <Smartphone className="size-4" />
              </div>
              <div>
                <CardTitle className="text-base font-medium text-zinc-100">
                  Direct Watch &amp; Health Connect Sync
                </CardTitle>
                <p className="text-xs text-zinc-500">
                  Sync on demand or run automatically every {intervalMinutes} min via Android
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px]",
                isNative && hcAvailable
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                  : "border-[#27272A] bg-[#09090B] text-zinc-300"
              )}
            >
              {isNative
                ? `Android APK · ${grantedCount}/${totalScopes} scopes`
                : "Web Portal Mode"}
            </Badge>
          </CardHeader>

          <CardContent className="space-y-4 p-0">
            {isNative ? (
              <div className="space-y-3 rounded-xl border border-[#27272A] bg-[#09090B]/70 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-zinc-100">
                      Health Connect Status:{" "}
                      <span
                        className={
                          hcAvailable && grantedCount === totalScopes
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }
                      >
                        {hcAvailable
                          ? `${grantedCount} / ${totalScopes} scopes granted`
                          : "Health Connect unavailable"}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Last native sync: {nativeConfig?.lastSyncTime ?? "Not yet"} ·{" "}
                      {nativeConfig?.lastSyncStatus ?? "Tap Sync Watch Now"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={isSyncingWatch}
                    onClick={() => void handleNativeSyncNow()}
                    className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                  >
                    <RefreshCw
                      className={cn("size-3.5", isSyncingWatch && "animate-spin")}
                    />
                    {isSyncingWatch ? "Syncing..." : "Sync Samsung Watch Now"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleGrantPermissions()}
                    className="border-[#27272A] bg-[#111114] text-zinc-200"
                  >
                    Grant Access ({grantedCount}/{totalScopes})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void openNativeHealthConnectSettings()}
                    className="border-[#27272A] bg-[#111114] text-zinc-200"
                  >
                    <ExternalLink className="size-3.5" />
                    Health Connect
                  </Button>
                </div>

                {syncResult && (
                  <div
                    className={cn(
                      "rounded-lg border p-3 text-xs",
                      syncResult.ok
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                        : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                    )}
                  >
                    {syncResult.message}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-[#27272A] bg-[#09090B]/70 p-4 text-xs leading-relaxed text-zinc-400">
                <p className="font-medium text-zinc-200">
                  Automatic Watch Sync runs from the VitalOS Android App
                </p>
                <p>
                  Your phone reads Steps, Sleep Stages (Deep/REM/Light), Resting HR,
                  HRV, and Workouts directly from Samsung Health via Health Connect and
                  syncs them straight to Supabase every {intervalMinutes} minutes—even on LTE
                  when your PC is off.
                </p>
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-medium text-zinc-500 uppercase">
                    Cloud Edge Sync Endpoint (Mobile LTE)
                  </span>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#111114] px-3 py-2">
                    <code className="truncate font-mono text-[11px] text-emerald-400">
                      {edgeIngestUrl}
                    </code>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Copy Cloud Edge endpoint"
                      onClick={() => handleCopy("edge", edgeIngestUrl)}
                      className="text-zinc-400 hover:text-zinc-100"
                    >
                      {copiedId === "edge" ? (
                        <Check className="size-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Manual Watch / Metric Sync (no CSV conversion needed) */}
            <form
              onSubmit={handleManualQuickSync}
              className="space-y-3 rounded-xl border border-[#27272A] bg-[#09090B]/60 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-zinc-200">
                  Quick Sync / Update Day Telemetry (No CSV Required)
                </span>
                <input
                  type="date"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="rounded-md border border-[#27272A] bg-[#111114] px-2 py-1 font-mono text-[11px] text-zinc-100 [color-scheme:dark]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <input
                  type="number"
                  min={0}
                  placeholder="Steps"
                  value={mSteps}
                  onChange={(e) => setMSteps(e.target.value)}
                  className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Active kcal"
                  value={mCalories}
                  onChange={(e) => setMCalories(e.target.value)}
                  className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Sleep (min)"
                  value={mSleepMins}
                  onChange={(e) => setMSleepMins(e.target.value)}
                  className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 tabular-nums"
                />
                <input
                  type="number"
                  min={30}
                  placeholder="RHR (bpm)"
                  value={mRhr}
                  onChange={(e) => setMRhr(e.target.value)}
                  className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 tabular-nums"
                />
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  placeholder="HRV (ms)"
                  value={mHrv}
                  onChange={(e) => setMHrv(e.target.value)}
                  className="rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 tabular-nums"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-400">
                  {manualStatus ?? "Only filled fields are updated; existing fields are preserved."}
                </span>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    savingManual ||
                    (!mSteps && !mCalories && !mSleepMins && !mRhr && !mHrv)
                  }
                  className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  {savingManual ? "Saving..." : "Sync Entry Now"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Right: Sync Configuration */}
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-6">
          <CardHeader className="flex flex-row items-start justify-between gap-2 p-0 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
                <Settings2 className="size-4" />
              </div>
              <div>
                <CardTitle className="text-base font-medium text-zinc-100">
                  Sync Configuration &amp; Schedule
                </CardTitle>
                <p className="text-xs text-zinc-500">
                  Configure Cloud Edge endpoint, token, lookback window &amp; auto-sync
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px]",
                liveState.ingestKeyConfigured
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                  : "border-rose-500/25 bg-rose-500/10 text-rose-400"
              )}
            >
              <KeyRound className="mr-1 size-3" />
              {liveState.ingestKeyConfigured ? "Key Configured" : "Key Missing"}
            </Badge>
          </CardHeader>

          <CardContent className="p-0">
            <form onSubmit={handleSaveConfiguration} className="space-y-4">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 uppercase">
                  <Cloud className="size-3 text-emerald-400" />
                  Cloud Edge Base URL (Works Everywhere Over LTE)
                </label>
                <input
                  type="url"
                  value={cloudEdgeBase}
                  onChange={(e) => setCloudEdgeBase(e.target.value)}
                  placeholder="https://uagnyaecczyzrdztlvin.supabase.co/functions/v1"
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-zinc-400 uppercase">
                  Full VitalOS Web Portal URL (PC Wi-Fi or Vercel HTTPS)
                </label>
                <input
                  type="url"
                  value={webPortalUrl}
                  onChange={(e) => setWebPortalUrl(e.target.value)}
                  placeholder="https://your-vitalos.vercel.app or http://192.168.1.7:3000"
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-zinc-400 uppercase">
                  Sync Bearer Token (INGEST_API_KEY)
                </label>
                <input
                  type="password"
                  value={ingestKey}
                  onChange={(e) => setIngestKey(e.target.value)}
                  placeholder={
                    nativeConfig?.hasApiKey
                      ? "•••••••••••• (saved on device — paste to change)"
                      : "Paste INGEST_API_KEY from .env.local"
                  }
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400 uppercase">
                    Days to Sync
                  </label>
                  <select
                    value={daysBack}
                    onChange={(e) => setDaysBack(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value={1}>Last 1 day</option>
                    <option value={7}>Last 7 days</option>
                    <option value={14}>Last 14 days</option>
                    <option value={30}>Last 30 days</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400 uppercase">
                    Auto-Sync Cadence
                  </label>
                  <select
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
                  >
                    <option value={15}>Every 15 min</option>
                    <option value={30}>Every 30 min</option>
                    <option value={60}>Every 60 min</option>
                    <option value={120}>Every 120 min</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end">
                  <button
                    type="button"
                    onClick={() => setAutoSyncEnabled((v) => !v)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                      autoSyncEnabled
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-[#27272A] bg-[#09090B] text-zinc-400"
                    )}
                  >
                    {autoSyncEnabled ? "Auto-Sync: ON" : "Auto-Sync: OFF"}
                  </button>
                </div>
              </div>

              {configBanner && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                  <CheckCircle2 className="size-3.5 shrink-0" />
                  <span>{configBanner}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#27272A] pt-3">
                <Link
                  href="/privacy"
                  className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-emerald-400"
                >
                  <Shield className="size-3.5 text-emerald-400" />
                  Health Connect Privacy Policy
                </Link>
                <Button
                  type="submit"
                  disabled={isSavingConfig}
                  className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  <Save className="size-3.5" />
                  {isSavingConfig ? "Saving..." : "Save Sync Configuration"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Optional Historical CSV Backfill (Secondary / Collapsible) */}
      <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="size-4 text-zinc-400" />
            <div>
              <p className="text-sm font-medium text-zinc-100">
                Optional Historical Samsung Health CSV Import
              </p>
              <p className="text-xs text-zinc-500">
                Only needed if you want to import months of older exports—daily sync uses Watch + Health Connect automatically
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowCsvBackfill((v) => !v)}
            className="border-[#27272A] bg-[#09090B] text-zinc-200"
          >
            {showCsvBackfill ? "Hide CSV Importer" : "Open CSV Importer"}
          </Button>
        </div>

        {showCsvBackfill && (
          <div className="mt-4 space-y-3 border-t border-[#27272A] pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => csvInputRef.current?.click()}
                className="border-[#27272A] bg-[#09090B] text-zinc-200"
              >
                <Upload className="size-3.5" />
                Select Samsung CSV Files
              </Button>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                multiple
                className="hidden"
                onChange={(e) => {
                  const incoming = Array.from(e.target.files ?? []).filter((f) =>
                    f.name.toLowerCase().endsWith(".csv")
                  );
                  setCsvFiles(incoming.slice(0, 12));
                  setCsvResult(null);
                }}
              />
              {csvFiles.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  disabled={isUploadingCsv}
                  onClick={() => void handleCsvUpload()}
                  className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  {isUploadingCsv
                    ? "Importing..."
                    : `Import ${csvFiles.length} CSV File(s)`}
                </Button>
              )}
            </div>

            {csvFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {csvFiles.map((f) => (
                  <span
                    key={f.name}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#27272A] bg-[#09090B] px-2.5 py-1 text-zinc-300"
                  >
                    {f.name}
                    <button
                      type="button"
                      onClick={() =>
                        setCsvFiles((prev) => prev.filter((x) => x.name !== f.name))
                      }
                      className="text-zinc-500 hover:text-zinc-200"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {csvResult && (
              <p
                className={cn(
                  "text-xs",
                  csvResult.ok ? "text-emerald-400" : "text-rose-400"
                )}
              >
                {csvResult.message}
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
