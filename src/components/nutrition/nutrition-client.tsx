"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import { QuickWaterBar } from "@/components/dashboard/quick-water-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ModelConfigStatus } from "@/lib/ai/provider";
import type {
  AthleteProfileRow,
  MealLogRow,
  MealType,
  MealVerdict,
} from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface MealAnalysisPayload {
  description: string;
  items: Array<{
    name: string;
    estimatedPortion: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fiber_g: number;
  }>;
  totals: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fiber_g: number;
    water_ml?: number;
  };
  verdict: MealVerdict;
  increaseGuidance: string;
  reduceGuidance: string;
  coachSummary: string;
  uncertaintyNote: string;
}

const MEAL_TYPES: Array<{ value: MealType; label: string }> = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "snack", label: "Snack" },
  { value: "drink", label: "Drink" },
];

function verdictBadgeClass(verdict: MealVerdict | null) {
  switch (verdict) {
    case "on_target":
      return "border-emerald-500/25 bg-emerald-500/10 text-emerald-400";
    case "increase":
      return "border-amber-500/25 bg-amber-500/10 text-amber-400";
    case "reduce":
      return "border-rose-500/25 bg-rose-500/10 text-rose-400";
    case "rebalance":
      return "border-amber-500/25 bg-amber-500/10 text-amber-300";
    default:
      return "border-zinc-700 bg-zinc-800/70 text-zinc-300";
  }
}

function verdictLabel(verdict: MealVerdict | null) {
  switch (verdict) {
    case "on_target":
      return "On Target";
    case "increase":
      return "Increase Intake";
    case "reduce":
      return "Reduce Portion";
    case "rebalance":
      return "Rebalance Macros";
    default:
      return "Logged";
  }
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 720;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.72);
}

export function NutritionClient({
  selectedDate,
  initialMeals,
  profile,
  activeBurnKcal,
  aiStatus,
  loggedDates = [],
}: {
  selectedDate: string;
  initialMeals: MealLogRow[];
  profile: AthleteProfileRow;
  activeBurnKcal: number | null;
  aiStatus: ModelConfigStatus;
  loggedDates?: string[];
}) {
  const router = useRouter();
  const [date, setDate] = React.useState(selectedDate);
  const [meals, setMeals] = React.useState<MealLogRow[]>(initialMeals);
  const [burnKcal, setBurnKcal] = React.useState<number | null>(activeBurnKcal);
  const [mode, setMode] = React.useState<"ai" | "manual">("ai");

  React.useEffect(() => {
    setDate(selectedDate);
    setMeals(initialMeals);
    setBurnKcal(activeBurnKcal);
  }, [selectedDate, initialMeals, activeBurnKcal]);

  // AI photo analyzer state
  const [mealType, setMealType] = React.useState<MealType>("lunch");
  const [notes, setNotes] = React.useState("");
  const [imageDataUrl, setImageDataUrl] = React.useState<string>("");
  const [analyzing, setAnalyzing] = React.useState(false);
  const [latestAnalysis, setLatestAnalysis] =
    React.useState<MealAnalysisPayload | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Manual quick log state
  const [manualDesc, setManualDesc] = React.useState("");
  const [manualCal, setManualCal] = React.useState("");
  const [manualPro, setManualPro] = React.useState("");
  const [manualFib, setManualFib] = React.useState("");
  const [manualCarbs, setManualCarbs] = React.useState("");
  const [manualFat, setManualFat] = React.useState("");
  const [manualWater, setManualWater] = React.useState("");
  const [savingManual, setSavingManual] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const cameraInputRef = React.useRef<HTMLInputElement>(null);

  const totals = React.useMemo(() => {
    return meals.reduce(
      (acc, m) => ({
        calories: acc.calories + Number(m.calories || 0),
        protein: Number((acc.protein + Number(m.protein_g || 0)).toFixed(1)),
        fiber: Number((acc.fiber + Number(m.fiber_g || 0)).toFixed(1)),
        carbs: Number((acc.carbs + Number(m.carbs_g || 0)).toFixed(1)),
        fat: Number((acc.fat + Number(m.fat_g || 0)).toFixed(1)),
        water: Math.round(acc.water + Number(m.water_ml || 0)),
      }),
      { calories: 0, protein: 0, fiber: 0, carbs: 0, fat: 0, water: 0 }
    );
  }, [meals]);

  const waterTarget = profile.daily_water_target_ml ?? 3000;

  async function handleDateSwitch(nextDate: string) {
    setDate(nextDate);
    router.push(`/nutrition?date=${nextDate}`);
    const res = await fetch(`/api/nutrition?date=${encodeURIComponent(nextDate)}`);
    if (res.ok) {
      const json = (await res.json()) as {
        meals?: MealLogRow[];
        activeBurnKcal?: number | null;
      };
      setMeals(json.meals ?? []);
      setBurnKcal(json.activeBurnKcal ?? null);
    }
  }

  async function handleFileSelect(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageDataUrl(compressed);
    } catch {
      setErrorMsg("Could not read image file. Try a JPEG, PNG, or WEBP photo.");
    }
  }

  async function handleAnalyzeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (analyzing) return;

    setAnalyzing(true);
    setErrorMsg(null);
    setLatestAnalysis(null);

    try {
      const res = await fetch("/api/nutrition/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          meal_type: mealType,
          notes,
          imageDataUrl: imageDataUrl || undefined,
          save: true,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        analysis?: MealAnalysisPayload;
        meal?: MealLogRow;
        error?: string;
        hint?: string;
      };

      if (!res.ok || !json.analysis) {
        setErrorMsg(
          json.hint ? `${json.error} ${json.hint}` : json.error ?? "Analysis failed."
        );
        return;
      }

      setLatestAnalysis(json.analysis);
      if (json.meal) {
        setMeals((prev) => [...prev, json.meal!]);
      }
      setNotes("");
      setImageDataUrl("");
      router.refresh();
    } catch {
      setErrorMsg("Network error analyzing meal photo.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (savingManual) return;

    setSavingManual(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/nutrition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          meal_type: mealType,
          description: manualDesc.trim(),
          calories: Number(manualCal || 0),
          protein_g: Number(manualPro || 0),
          fiber_g: Number(manualFib || 0),
          carbs_g: Number(manualCarbs || 0),
          fat_g: Number(manualFat || 0),
          water_ml: Math.round(Number(manualWater || 0)),
        }),
      });
      const json = (await res.json()) as { meal?: MealLogRow; error?: string };
      if (!res.ok || !json.meal) {
        setErrorMsg(json.error ?? "Failed to log meal.");
        return;
      }
      setMeals((prev) => [...prev, json.meal!]);
      setManualDesc("");
      setManualCal("");
      setManualPro("");
      setManualFib("");
      setManualCarbs("");
      setManualFat("");
      setManualWater("");
      router.refresh();
    } catch {
      setErrorMsg("Network error saving meal.");
    } finally {
      setSavingManual(false);
    }
  }

  async function handleDeleteMeal(id: string) {
    const res = await fetch(`/api/nutrition?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setMeals((prev) => prev.filter((m) => m.id !== id));
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
            AI Nutritionist &amp; Portion Coach
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Nutrition
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          {loggedDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {loggedDates.slice(0, 4).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => void handleDateSwitch(d)}
                  className={cn(
                    "rounded-md border px-2 py-1 font-mono text-[11px] transition-colors",
                    d === date
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-[#27272A] bg-[#111114] text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  {d}
                </button>
              ))}
            </div>
          )}
          <input
            type="date"
            aria-label="Nutrition log date"
            value={date}
            onChange={(e) => {
              if (e.target.value) void handleDateSwitch(e.target.value);
            }}
            className="rounded-lg border border-[#27272A] bg-[#111114] px-3 py-1.5 font-mono text-xs text-zinc-100 [color-scheme:dark]"
          />
          <Badge
            variant="outline"
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px]",
              aiStatus.configured
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                : "border-amber-500/25 bg-amber-500/10 text-amber-400"
            )}
          >
            {aiStatus.configured
              ? `Vision Ready · ${aiStatus.provider}`
              : "AI Key Needed for Photos"}
          </Badge>
        </div>
      </div>

      {!aiStatus.configured && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-400" />
          <p>
            To enable AI meal/drink photo calorie, protein &amp; fiber recognition,
            add <code className="text-amber-100">GEMINI_API_KEY</code> (recommended)
            or <code className="text-amber-100">OPENROUTER_API_KEY</code> to{" "}
            <code className="text-amber-100">.env.local</code> and restart the
            server. You can still log meals manually anytime below.
          </p>
        </div>
      )}

      {/* Daily Targets Strip (Consumed vs Target vs Pending) */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
            <p className="text-xs text-zinc-400">Calories Intake</p>
            <p className="mt-1.5 text-xl font-semibold text-zinc-50 tabular-nums">
              {totals.calories.toLocaleString("en-US")}{" "}
              <span className="text-xs font-normal text-zinc-500">
                / {profile.daily_calorie_target.toLocaleString("en-US")} kcal
              </span>
            </p>
            <p className="mt-1 text-[11px] text-amber-400 tabular-nums">
              {profile.daily_calorie_target - totals.calories >= 0
                ? `${(profile.daily_calorie_target - totals.calories).toLocaleString("en-US")} kcal pending`
                : `Over by ${Math.abs(profile.daily_calorie_target - totals.calories).toLocaleString("en-US")} kcal`}
              {burnKcal !== null ? ` · Burn ${burnKcal}` : ""}
            </p>
          </Card>

          <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
            <p className="text-xs text-zinc-400">Protein</p>
            <p className="mt-1.5 text-xl font-semibold text-zinc-50 tabular-nums">
              {totals.protein}g{" "}
              <span className="text-xs font-normal text-zinc-500">
                / {profile.daily_protein_g}g
              </span>
            </p>
            <p className="mt-1 text-[11px] text-emerald-400 tabular-nums">
              {Math.max(0, Number((profile.daily_protein_g - totals.protein).toFixed(1)))}g pending
            </p>
          </Card>

          <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
            <p className="text-xs text-zinc-400">Fiber</p>
            <p className="mt-1.5 text-xl font-semibold text-zinc-50 tabular-nums">
              {totals.fiber}g{" "}
              <span className="text-xs font-normal text-zinc-500">
                / {profile.daily_fiber_g}g
              </span>
            </p>
            <p className="mt-1 text-[11px] text-emerald-400 tabular-nums">
              {Math.max(0, Number((profile.daily_fiber_g - totals.fiber).toFixed(1)))}g pending
            </p>
          </Card>

          <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
            <p className="text-xs text-zinc-400">Water Intake</p>
            <p className="mt-1.5 text-xl font-semibold text-zinc-50 tabular-nums">
              {totals.water.toLocaleString("en-US")}{" "}
              <span className="text-xs font-normal text-zinc-500">
                / {waterTarget.toLocaleString("en-US")} ml
              </span>
            </p>
            <p className="mt-1 text-[11px] text-sky-400 tabular-nums">
              {Math.max(0, waterTarget - totals.water).toLocaleString("en-US")} ml pending
            </p>
          </Card>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#27272A] bg-[#111114] px-4 py-2.5">
          <QuickWaterBar
            date={date}
            onLogged={async () => {
              const res = await fetch(`/api/nutrition?date=${encodeURIComponent(date)}`);
              if (res.ok) {
                const json = (await res.json()) as { meals?: MealLogRow[] };
                if (json.meals) setMeals(json.meals);
              }
            }}
          />
          <span className="text-[11px] text-zinc-500 tabular-nums">
            Carbs {totals.carbs}g · Fat {totals.fat}g · {meals.length} log{meals.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Main Two-Column Area */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Snap / Analyze Meal */}
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-6">
          <CardHeader className="flex flex-col gap-3 p-0 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
                <Camera className="size-4" />
              </div>
              <div>
                <CardTitle className="text-base font-medium text-zinc-100">
                  Analyze Meal or Drink
                </CardTitle>
                <p className="text-xs text-zinc-500">
                  Grounded in your Samsung burn, targets &amp; day intake
                </p>
              </div>
            </div>

            <div className="inline-flex w-fit rounded-lg border border-[#27272A] bg-[#09090B] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMode("ai")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  mode === "ai"
                    ? "bg-[#18181B] text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-200"
                )}
              >
                Photo / AI
              </button>
              <button
                type="button"
                onClick={() => setMode("manual")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  mode === "manual"
                    ? "bg-[#18181B] text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-200"
                )}
              >
                Manual
              </button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 p-0">
            {/* Meal Type Pills */}
            <div className="flex flex-wrap gap-1.5">
              {MEAL_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setMealType(t.value)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    mealType === t.value
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-[#27272A] bg-[#09090B] text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {mode === "ai" ? (
              <form onSubmit={handleAnalyzeSubmit} className="space-y-4">
                {imageDataUrl ? (
                  <div className="relative overflow-hidden rounded-xl border border-[#27272A] bg-[#09090B]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imageDataUrl}
                      alt="Selected meal preview"
                      className="max-h-60 w-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => setImageDataUrl("")}
                      className="absolute top-2.5 right-2.5 rounded-full bg-zinc-950/80 p-1.5 text-zinc-200 hover:bg-zinc-900"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#27272A] bg-[#09090B]/50 p-5 text-center">
                    <Utensils className="mx-auto size-5 text-zinc-500" />
                    <p className="mt-2 text-xs font-medium text-zinc-200">
                      Snap a photo or upload an image of your {mealType}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Supports plates, bowls, smoothies, coffee, or packaged drinks
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => cameraInputRef.current?.click()}
                        className="border-[#27272A] bg-[#111114] text-zinc-200 hover:bg-zinc-900"
                      >
                        <Camera className="size-3.5 text-emerald-400" />
                        Take Photo
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        className="border-[#27272A] bg-[#111114] text-zinc-200 hover:bg-zinc-900"
                      >
                        <Upload className="size-3.5" />
                        Upload Image
                      </Button>
                    </div>
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => void handleFileSelect(e.target.files)}
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleFileSelect(e.target.files)}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 uppercase">
                    Optional Description / Hidden Ingredients
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. 2 eggs, 2 multigrain rotis with 1 tsp ghee, 1 bowl dal, black coffee"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600"
                  />
                </div>

                {errorMsg && (
                  <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                    {errorMsg}
                  </p>
                )}

                <Button
                  type="submit"
                  disabled={analyzing || (!imageDataUrl && !notes.trim())}
                  className="w-full bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Analyzing Macros &amp; Portion Fit...
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" />
                      Analyze &amp; Get Portion Advice
                    </>
                  )}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleManualSubmit} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 uppercase">
                    Meal / Drink Description
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Grilled chicken bowl with quinoa & veggies"
                    value={manualDesc}
                    onChange={(e) => setManualDesc(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 uppercase">
                      Calories
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={manualCal}
                      onChange={(e) => setManualCal(e.target.value)}
                      className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 uppercase">
                      Protein (g)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      min={0}
                      value={manualPro}
                      onChange={(e) => setManualPro(e.target.value)}
                      className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 uppercase">
                      Fiber (g)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      min={0}
                      value={manualFib}
                      onChange={(e) => setManualFib(e.target.value)}
                      className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 uppercase">
                      Carbs (g)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={manualCarbs}
                      onChange={(e) => setManualCarbs(e.target.value)}
                      className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 uppercase">
                      Fat (g)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={manualFat}
                      onChange={(e) => setManualFat(e.target.value)}
                      className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 uppercase">
                      Water (ml)
                    </label>
                    <input
                      type="number"
                      step="10"
                      min={0}
                      placeholder="0"
                      value={manualWater}
                      onChange={(e) => setManualWater(e.target.value)}
                      className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs text-rose-400">{errorMsg}</p>
                )}

                <Button
                  type="submit"
                  disabled={savingManual}
                  className="w-full bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  <Plus className="size-4" />
                  {savingManual ? "Saving..." : "Save Meal Log"}
                </Button>
              </form>
            )}

            {/* Latest AI Analysis Breakdown */}
            {latestAnalysis && (
              <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-[#09090B] p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-zinc-100">
                    <CheckCircle2 className="size-4 text-emerald-400" />
                    {latestAnalysis.description}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px]",
                      verdictBadgeClass(latestAnalysis.verdict)
                    )}
                  >
                    {verdictLabel(latestAnalysis.verdict)}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#27272A] bg-[#111114] p-2.5 tabular-nums">
                  <div>
                    <span className="text-zinc-500">Calories</span>
                    <p className="font-semibold text-zinc-100">
                      {Math.round(latestAnalysis.totals.calories)} kcal
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-500">Protein</span>
                    <p className="font-semibold text-emerald-400">
                      {latestAnalysis.totals.protein_g}g
                    </p>
                  </div>
                  <div>
                    <span className="text-zinc-500">Fiber</span>
                    <p className="font-semibold text-emerald-300">
                      {latestAnalysis.totals.fiber_g}g
                    </p>
                  </div>
                </div>

                <p className="leading-relaxed text-zinc-300">
                  {latestAnalysis.coachSummary}
                </p>

                {latestAnalysis.increaseGuidance !== "None needed" && (
                  <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2.5 text-emerald-200">
                    <span className="font-semibold">Increase: </span>
                    {latestAnalysis.increaseGuidance}
                  </div>
                )}

                {latestAnalysis.reduceGuidance !== "None needed" && (
                  <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5 text-rose-200">
                    <span className="font-semibold">Reduce: </span>
                    {latestAnalysis.reduceGuidance}
                  </div>
                )}

                <p className="text-[11px] text-zinc-500">
                  {latestAnalysis.uncertaintyNote}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Logged Meals for Date */}
        <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0 xl:col-span-6">
          <CardHeader className="p-0 pb-4">
            <CardTitle className="text-base font-medium text-zinc-100">
              Logged Meals on {date}
            </CardTitle>
            <p className="text-xs text-zinc-500">
              Review your intake, macro estimates, and AI portion guidance
            </p>
          </CardHeader>

          <CardContent className="p-0">
            {meals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#27272A] bg-[#09090B]/40 p-8 text-center text-xs text-zinc-500">
                No meals logged for {date} yet. Snap a photo or log manually to
                track calories, protein, and fiber.
              </div>
            ) : (
              <div className="space-y-3">
                {meals.map((meal) => (
                  <div
                    key={meal.id}
                    className="space-y-2.5 rounded-xl border border-[#27272A] bg-[#09090B]/70 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        {meal.image_preview && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={meal.image_preview}
                            alt={meal.description}
                            className="size-12 shrink-0 rounded-lg border border-[#27272A] object-cover"
                          />
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-emerald-400 uppercase">
                              {meal.meal_type}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "rounded-full border px-2 py-0 text-[10px]",
                                verdictBadgeClass(meal.verdict)
                              )}
                            >
                              {verdictLabel(meal.verdict)}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-sm font-medium text-zinc-100">
                            {meal.description}
                          </p>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Delete meal"
                        onClick={() => void handleDeleteMeal(meal.id)}
                        className="shrink-0 text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                      <span className="rounded bg-[#111114] px-2 py-0.5 text-amber-400">
                        {meal.calories} kcal
                      </span>
                      <span className="rounded bg-[#111114] px-2 py-0.5 text-emerald-400">
                        {meal.protein_g}g protein
                      </span>
                      <span className="rounded bg-[#111114] px-2 py-0.5 text-emerald-300">
                        {meal.fiber_g}g fiber
                      </span>
                      <span className="rounded bg-[#111114] px-2 py-0.5 text-zinc-400">
                        C {meal.carbs_g}g · F {meal.fat_g}g
                      </span>
                      {(meal.water_ml ?? 0) > 0 && (
                        <span className="rounded bg-[#111114] px-2 py-0.5 text-sky-400">
                          {meal.water_ml} ml water
                        </span>
                      )}
                    </div>

                    {meal.coach_recommendation && (
                      <p className="whitespace-pre-line border-t border-[#27272A] pt-2 text-xs leading-relaxed text-zinc-400">
                        {meal.coach_recommendation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
