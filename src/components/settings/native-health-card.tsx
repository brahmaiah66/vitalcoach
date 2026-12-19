"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Shield,
  Smartphone,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getHealthConnectStatus,
  NATIVE_INGEST_TOKEN_KEY,
  type NativeSyncSummary,
  openNativeHealthConnectSettings,
  syncHealthConnectToBackend,
} from "@/lib/native-health-sync";
import { cn } from "@/lib/utils";

export function NativeHealthCard() {
  const router = useRouter();
  const [status, setStatus] = React.useState<{
    isNative: boolean;
    available: boolean;
    authorizedCount: number;
    reason?: string;
  }>({
    isNative: false,
    available: false,
    authorizedCount: 0,
  });
  const [token, setToken] = React.useState("");
  const [isSyncing, setIsSyncing] = React.useState(false);
  const [syncResult, setSyncResult] = React.useState<NativeSyncSummary | null>(
    null
  );

  React.useEffect(() => {
    const saved = window.localStorage.getItem(NATIVE_INGEST_TOKEN_KEY) ?? "";
    setToken(saved);

    void getHealthConnectStatus().then((res) => {
      setStatus({
        isNative: res.isNative,
        available: res.available,
        authorizedCount: res.authorizedScopes.length,
        reason: res.reason,
      });
    });
  }, []);

  function handleSaveToken(value: string) {
    setToken(value);
    if (value.trim()) {
      window.localStorage.setItem(NATIVE_INGEST_TOKEN_KEY, value.trim());
    } else {
      window.localStorage.removeItem(NATIVE_INGEST_TOKEN_KEY);
    }
  }

  async function handleSyncNow() {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncResult(null);
    try {
      const res = await syncHealthConnectToBackend(token, 7);
      setSyncResult(res);
      setStatus((prev) => ({
        ...prev,
        authorizedCount: res.authorizedScopes.length || prev.authorizedCount,
      }));
      if (res.ok && (res.daysSynced > 0 || res.workoutsSynced > 0)) {
        router.refresh();
      }
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
      <CardHeader className="flex flex-col gap-3 p-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
            <Smartphone className="size-4" />
          </div>
          <div>
            <CardTitle className="text-base font-medium text-zinc-100">
              VitalOS Android App — Direct Health Connect Sync
            </CardTitle>
            <p className="text-xs text-zinc-500">
              Native Capacitor shell reading Samsung Health via Android Health Connect
            </p>
          </div>
        </div>

        <Badge
          variant="outline"
          className={cn(
            "w-fit shrink-0 rounded-full border px-2.5 py-0.5 text-[11px]",
            status.isNative && status.available
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
              : "border-zinc-700 bg-zinc-800/70 text-zinc-300"
          )}
        >
          {status.isNative
            ? status.available
              ? `Native Android · ${status.authorizedCount} scopes`
              : "Native Android · Setup Required"
            : "Web Browser Mode · APK Ready"}
        </Badge>
      </CardHeader>

      <CardContent className="mt-4 space-y-4 p-0">
        {status.isNative ? (
          <div className="space-y-4">
            {!status.available && status.reason && (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
                {status.reason}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="native-ingest-token"
                className="block text-[11px] font-medium tracking-wider text-zinc-400 uppercase"
              >
                Device Sync Token (INGEST_API_KEY)
              </label>
              <input
                id="native-ingest-token"
                type="password"
                value={token}
                onChange={(e) => handleSaveToken(e.target.value)}
                placeholder="Paste INGEST_API_KEY from .env.local (saved on this phone)"
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500/50 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                onClick={handleSyncNow}
                disabled={isSyncing}
                className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
              >
                <RefreshCw
                  className={cn("size-3.5", isSyncing && "animate-spin")}
                />
                {isSyncing ? "Syncing Watch Data..." : "Sync Samsung Watch Now"}
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => void openNativeHealthConnectSettings()}
                className="border-[#27272A] bg-[#09090B] text-zinc-200 hover:bg-zinc-900"
              >
                <ExternalLink className="size-3.5" />
                Health Connect Permissions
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
                <div className="flex items-center gap-2">
                  {syncResult.ok && <CheckCircle2 className="size-3.5 shrink-0" />}
                  <span>{syncResult.message}</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3.5 text-xs leading-relaxed text-zinc-400">
              <p className="font-medium text-zinc-200">
                1. Deploy Hosted Backend
              </p>
              <p className="mt-1">
                Host VitalOS on Vercel (HTTPS) with your Supabase &amp;{" "}
                <code className="text-zinc-300">INGEST_API_KEY</code> env vars so
                your phone reaches your AI Coach &amp; database anywhere on LTE.
              </p>
            </div>

            <div className="rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3.5 text-xs leading-relaxed text-zinc-400">
              <p className="font-medium text-zinc-200">
                2. Build VitalOS Android APK
              </p>
              <p className="mt-1">
                Run the included GitHub Actions workflow{" "}
                <code className="text-zinc-300">Build VitalOS Android APK</code>{" "}
                (or <code className="text-zinc-300">npx cap open android</code>)
                with your deployed URL to install the native app.
              </p>
            </div>

            <div className="rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3.5 text-xs leading-relaxed text-zinc-400">
              <p className="font-medium text-zinc-200">
                3. Zero Middleman Apps
              </p>
              <p className="mt-1">
                Once opened on your phone, this panel turns into a native{" "}
                <span className="text-zinc-200">Sync Samsung Watch Now</span>{" "}
                bridge powered by <code className="text-zinc-300">@capgo/capacitor-health</code>.
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#27272A] pt-3 text-xs text-zinc-500">
          <span className="flex items-center gap-1.5">
            <Shield className="size-3.5 text-emerald-400" />
            Health Connect privacy policy registered in Android manifest &amp; assets
          </span>
          <Link
            href="/privacy"
            className="font-medium text-emerald-400 transition-colors hover:text-emerald-300"
          >
            View Privacy Policy →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
