import Link from "next/link";
import { ArrowRight, Camera, Dumbbell, Utensils } from "lucide-react";
import { QuickWaterBar } from "@/components/dashboard/quick-water-bar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { WorkoutRow } from "@/lib/supabase/types";
import { resolveWorkoutDisplayCalories } from "@/lib/workout-calories";

function formatPending(
  consumed: number,
  target: number,
  unit: string
): { label: string; isOver: boolean; isMet: boolean } {
  const diff = Number((target - consumed).toFixed(1));
  if (diff < 0) {
    return {
      label: `Over by ${Math.abs(diff).toLocaleString("en-US")}${unit}`,
      isOver: true,
      isMet: false,
    };
  }
  if (diff === 0) {
    return { label: "Target met", isOver: false, isMet: true };
  }
  return {
    label: `${diff.toLocaleString("en-US")}${unit} pending`,
    isOver: false,
    isMet: false,
  };
}

export function DailyContextStrip({
  selectedDate,
  nutrition,
  workouts,
}: {
  selectedDate: string;
  nutrition: {
    calories: number;
    protein_g: number;
    fiber_g: number;
    water_ml: number;
    mealsCount: number;
    calorieTarget: number;
    proteinTarget: number;
    fiberTarget: number;
    waterTarget: number;
  };
  workouts: WorkoutRow[];
}) {
  const tiles = [
    {
      label: "Calories",
      consumedText: nutrition.calories.toLocaleString("en-US"),
      targetText: nutrition.calorieTarget.toLocaleString("en-US"),
      pct: Math.min(
        100,
        Math.round((nutrition.calories / Math.max(1, nutrition.calorieTarget)) * 100)
      ),
      barClass: "bg-amber-500",
      pending: formatPending(nutrition.calories, nutrition.calorieTarget, " kcal"),
    },
    {
      label: "Protein",
      consumedText: `${nutrition.protein_g}g`,
      targetText: `${nutrition.proteinTarget}g`,
      pct: Math.min(
        100,
        Math.round((nutrition.protein_g / Math.max(1, nutrition.proteinTarget)) * 100)
      ),
      barClass: "bg-emerald-500",
      pending: formatPending(nutrition.protein_g, nutrition.proteinTarget, "g"),
    },
    {
      label: "Fiber",
      consumedText: `${nutrition.fiber_g}g`,
      targetText: `${nutrition.fiberTarget}g`,
      pct: Math.min(
        100,
        Math.round((nutrition.fiber_g / Math.max(1, nutrition.fiberTarget)) * 100)
      ),
      barClass: "bg-emerald-400",
      pending: formatPending(nutrition.fiber_g, nutrition.fiberTarget, "g"),
    },
    {
      label: "Water",
      consumedText: `${nutrition.water_ml.toLocaleString("en-US")}`,
      targetText: `${nutrition.waterTarget.toLocaleString("en-US")} ml`,
      pct: Math.min(
        100,
        Math.round((nutrition.water_ml / Math.max(1, nutrition.waterTarget)) * 100)
      ),
      barClass: "bg-sky-400",
      pending: formatPending(nutrition.water_ml, nutrition.waterTarget, " ml"),
    },
  ];

  return (
    <section
      aria-label="Selected day nutrition and workouts"
      className="grid grid-cols-1 gap-4 xl:grid-cols-12"
    >
      {/* Nutrition & Hydration Balance (Consumed vs Target vs Pending) */}
      <Card className="flex flex-col justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-7">
        <CardHeader className="flex flex-row items-center justify-between gap-2 p-0">
          <div className="flex items-center gap-2">
            <Utensils className="size-4 text-emerald-400" />
            <CardTitle className="text-sm font-medium text-zinc-100">
              Daily Intake &amp; Hydration (Consumed vs. Pending)
            </CardTitle>
          </div>
          <Link
            href={`/nutrition?date=${selectedDate}`}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400 transition-colors hover:bg-emerald-500/20"
          >
            <Camera className="size-3.5" />
            <span>Snap Meal</span>
          </Link>
        </CardHeader>

        <CardContent className="mt-4 space-y-3 p-0">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {tiles.map((tile) => (
              <div
                key={tile.label}
                className="rounded-lg border border-[#27272A] bg-[#09090B]/70 p-3"
              >
                <p className="text-[11px] text-zinc-500">{tile.label}</p>
                <p className="mt-1 text-sm font-semibold text-zinc-100 tabular-nums">
                  {tile.consumedText}{" "}
                  <span className="text-xs font-normal text-zinc-500">
                    / {tile.targetText}
                  </span>
                </p>
                <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full ${tile.barClass}`}
                    style={{ width: `${tile.pct}%` }}
                  />
                </div>
                <p
                  className={`mt-1.5 text-[11px] tabular-nums ${
                    tile.pending.isOver
                      ? "text-rose-400"
                      : tile.pending.isMet
                        ? "text-emerald-400"
                        : "text-zinc-400"
                  }`}
                >
                  {tile.pending.label}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
            <QuickWaterBar date={selectedDate} compact />
            <Link
              href={`/nutrition?date=${selectedDate}`}
              className="inline-flex items-center gap-1 font-medium text-emerald-400 hover:text-emerald-300"
            >
              {nutrition.mealsCount} log{nutrition.mealsCount === 1 ? "" : "s"} · Open Nutrition
              <ArrowRight className="size-3" />
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Day Workouts */}
      <Card className="flex flex-col justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-5">
        <CardHeader className="flex flex-row items-center justify-between gap-2 p-0">
          <div className="flex items-center gap-2">
            <Dumbbell className="size-4 text-amber-400" />
            <CardTitle className="text-sm font-medium text-zinc-100">
              Sessions on {selectedDate}
            </CardTitle>
          </div>
          <Link
            href="/workouts"
            className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            All Workouts
            <ArrowRight className="size-3" />
          </Link>
        </CardHeader>

        <CardContent className="mt-4 p-0">
          {workouts.length === 0 ? (
            <div className="flex items-center justify-between rounded-lg border border-dashed border-[#27272A] bg-[#09090B]/40 p-4 text-xs text-zinc-500">
              <span>No training sessions recorded on {selectedDate}.</span>
              <Link
                href="/workouts"
                className="font-medium text-zinc-200 hover:text-emerald-400"
              >
                + Log Workout
              </Link>
            </div>
          ) : (
            <ul className="space-y-2">
              {workouts.slice(0, 3).map((w) => {
                const vol = Number(w.total_volume_kg || 0);
                const resolvedCal = resolveWorkoutDisplayCalories(w);
                return (
                  <li
                    key={w.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#27272A] bg-[#09090B]/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-zinc-100">{w.type}</p>
                      <p className="truncate text-[11px] text-zinc-500 tabular-nums">
                        {w.duration_minutes} min
                        {w.avg_hr ? ` · Avg ${w.avg_hr} bpm` : ""}
                        {vol > 0 ? ` · ${vol.toLocaleString("en-US")} kg vol` : ""}
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className="shrink-0 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-400 tabular-nums"
                    >
                      {resolvedCal.estimated ? `~${resolvedCal.kcal}` : resolvedCal.kcal} kcal
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
