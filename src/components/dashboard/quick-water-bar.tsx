"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Droplets, Loader2 } from "lucide-react";

export function QuickWaterBar({
  date,
  compact = false,
  onLogged,
}: {
  date: string;
  compact?: boolean;
  onLogged?: (waterMl: number) => void;
}) {
  const router = useRouter();
  const [busyMl, setBusyMl] = React.useState<number | null>(null);

  async function addWater(ml: number) {
    if (busyMl !== null) return;
    setBusyMl(ml);
    try {
      const res = await fetch("/api/nutrition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          meal_type: "drink",
          description: `Water (${ml} ml)`,
          calories: 0,
          protein_g: 0,
          carbs_g: 0,
          fat_g: 0,
          fiber_g: 0,
          water_ml: ml,
          coach_recommendation: "Hydration logged via quick-tap.",
        }),
      });
      if (res.ok) {
        onLogged?.(ml);
        router.refresh();
      }
    } finally {
      setBusyMl(null);
    }
  }

  const presets = compact ? [250, 500] : [250, 500, 1000];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
        <Droplets className="size-3 text-sky-400" />
        Add Water:
      </span>
      {presets.map((ml) => (
        <button
          key={ml}
          type="button"
          disabled={busyMl !== null}
          onClick={() => void addWater(ml)}
          className="inline-flex items-center gap-1 rounded-md border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300 tabular-nums transition-colors hover:bg-sky-500/20 disabled:opacity-50"
        >
          {busyMl === ml && <Loader2 className="size-2.5 animate-spin" />}
          +{ml} ml
        </button>
      ))}
    </div>
  );
}
