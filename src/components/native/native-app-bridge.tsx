"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { App as CapacitorApp } from "@capacitor/app";
import {
  isNativeAndroidApp,
  NATIVE_INGEST_TOKEN_KEY,
  syncHealthConnectToBackend,
} from "@/lib/native-health-sync";

const LAST_AUTO_SYNC_KEY = "vitalos_last_auto_sync_ms";
const AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000;

export function NativeAppBridge() {
  const router = useRouter();

  React.useEffect(() => {
    if (!isNativeAndroidApp()) return;

    const backListener = CapacitorApp.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack) {
        router.back();
      } else {
        CapacitorApp.exitApp();
      }
    });

    async function maybeAutoSync() {
      const token = window.localStorage.getItem(NATIVE_INGEST_TOKEN_KEY);
      if (!token) return;

      const lastRaw = window.localStorage.getItem(LAST_AUTO_SYNC_KEY);
      const lastMs = lastRaw ? Number(lastRaw) : 0;
      if (Date.now() - lastMs < AUTO_SYNC_INTERVAL_MS) return;

      window.localStorage.setItem(LAST_AUTO_SYNC_KEY, String(Date.now()));
      const result = await syncHealthConnectToBackend(token, 7);
      if (result.ok && (result.daysSynced > 0 || result.workoutsSynced > 0)) {
        router.refresh();
      }
    }

    void maybeAutoSync();

    return () => {
      void backListener.then((sub) => sub.remove());
    };
  }, [router]);

  return null;
}
