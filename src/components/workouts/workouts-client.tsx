"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  Dumbbell,
  Flame,
  HeartPulse,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { WorkoutExercise, WorkoutRow } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";
import { resolveWorkoutDisplayCalories } from "@/lib/workout-calories";

const PRESET_TYPES = [
  "Walking",
  "Running",
  "Weight Training",
  "Cycling",
  "Swimming",
  "HIIT",
  "Yoga",
  "Rowing",
  "Other",
];

export function WorkoutsClient({
  initialWorkouts,
  totalCount,
  defaultDate,
}: {
  initialWorkouts: WorkoutRow[];
  totalCount: number;
  defaultDate: string;
}) {
  const router = useRouter();
  const [workouts, setWorkouts] = React.useState<WorkoutRow[]>(initialWorkouts);
  const [typeFilter, setTypeFilter] = React.useState<string>("all");
  const [daysWindow, setDaysWindow] = React.useState<7 | 30 | 90 | 0>(30);
  const [loadingWindow, setLoadingWindow] = React.useState(false);
  const [showForm, setShowForm] = React.useState(false);

  React.useEffect(() => {
    if (daysWindow <= 30) {
      setWorkouts(initialWorkouts);
    }
  }, [initialWorkouts, daysWindow]);

  async function handleWindowChange(nextWindow: 7 | 30 | 90 | 0) {
    setDaysWindow(nextWindow);
    if (nextWindow === 90 || nextWindow === 0) {
      setLoadingWindow(true);
      try {
        const res = await fetch(
          `/api/workouts?days=${nextWindow}&limit=${nextWindow === 0 ? 500 : 250}`
        );
        if (res.ok) {
          const json = (await res.json()) as { workouts?: WorkoutRow[] };
          if (json.workouts) setWorkouts(json.workouts);
        }
      } finally {
        setLoadingWindow(false);
      }
    }
  }

  const [date, setDate] = React.useState(defaultDate);
  const [type, setType] = React.useState("Weight Training");
  const [duration, setDuration] = React.useState("45");
  const [calories, setCalories] = React.useState("320");
  const [avgHr, setAvgHr] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [quickLiftText, setQuickLiftText] = React.useState("");
  const [exercises, setExercises] = React.useState<WorkoutExercise[]>([]);
  const [editingWorkoutId, setEditingWorkoutId] = React.useState<string | null>(null);
  const [editingExercises, setEditingExercises] = React.useState<WorkoutExercise[]>([]);
  const [editingQuickText, setEditingQuickText] = React.useState("");
  const [savingEdit, setSavingEdit] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  function parseQuickLiftInput(text: string): WorkoutExercise[] {
    return text
      .split(/[;\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((seg) => {
        const m = seg.match(
          /^(.+?)\s+(\d+)\s*[xX×]\s*(\d+)(?:\s*(?:@|at)?\s*(\d+(?:\.\d+)?)\s*(?:kg|kgs)?)?$/i
        );
        if (!m) {
          return { name: seg, sets: 3, reps: 10, weight_kg: 0 };
        }
        return {
          name: m[1].trim(),
          sets: Math.max(1, Number(m[2])),
          reps: Math.max(1, Number(m[3])),
          weight_kg: m[4] ? Number(m[4]) : 0,
        };
      });
  }

  const uniqueTypes = React.useMemo(() => {
    const set = new Set<string>(workouts.map((w) => w.type));
    return ["all", ...Array.from(set).sort()];
  }, [workouts]);

  const filtered = React.useMemo(() => {
    const now = new Date(`${defaultDate}T00:00:00Z`);
    return workouts.filter((w) => {
      if (typeFilter !== "all" && w.type !== typeFilter) return false;
      if (daysWindow > 0) {
        const wDate = new Date(`${w.date}T00:00:00Z`);
        const diffDays = (now.getTime() - wDate.getTime()) / (1000 * 60 * 60 * 24);
        if (diffDays > daysWindow) return false;
      }
      return true;
    });
  }, [workouts, typeFilter, daysWindow, defaultDate]);

  const stats = React.useMemo(() => {
    const totalMinutes = filtered.reduce((s, w) => s + w.duration_minutes, 0);
    const totalCalories = filtered.reduce(
      (s, w) => s + resolveWorkoutDisplayCalories(w).kcal,
      0
    );
    const hrs = filtered
      .map((w) => w.avg_hr)
      .filter((v): v is number => typeof v === "number" && v > 0);
    const meanHr =
      hrs.length > 0
        ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length)
        : null;

    const totalVolumeKg = Number(
      filtered
        .reduce((s, w) => s + Number(w.total_volume_kg || 0), 0)
        .toFixed(1)
    );

    return {
      sessions: filtered.length,
      hoursLabel: `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`,
      totalCalories,
      meanHr,
      totalVolumeKg,
    };
  }, [filtered]);

  async function handleCreateWorkout(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setErrorMsg(null);
    try {
      const validExercises = exercises.filter((ex) => ex.name.trim().length > 0);
      const res = await fetch("/api/workouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          type,
          duration_minutes: Number(duration),
          calories_burned: calories ? Number(calories) : null,
          avg_hr: avgHr ? Number(avgHr) : null,
          notes: notes.trim() || null,
          exercises_json: validExercises,
        }),
      });
      const json = (await res.json()) as { workout?: WorkoutRow; error?: string };
      if (!res.ok || !json.workout) {
        setErrorMsg(json.error ?? "Failed to log workout.");
        return;
      }
      setWorkouts((prev) => [json.workout!, ...prev]);
      setShowForm(false);
      setNotes("");
      setQuickLiftText("");
      setExercises([]);
      router.refresh();
    } catch {
      setErrorMsg("Network error saving workout.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveWorkoutExercises(workoutId: string) {
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      const valid = editingExercises.filter((ex) => ex.name.trim().length > 0);
      const res = await fetch("/api/workouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: workoutId,
          exercises_json: valid,
        }),
      });
      const json = (await res.json()) as { workout?: WorkoutRow };
      if (res.ok && json.workout) {
        setWorkouts((prev) =>
          prev.map((item) => (item.id === workoutId ? json.workout! : item))
        );
        setEditingWorkoutId(null);
        router.refresh();
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/workouts?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setWorkouts((prev) => prev.filter((w) => w.id !== id));
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Action Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
            Training Load · {totalCount.toLocaleString("en-US")} Total Recorded
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Workouts
          </h1>
        </div>

        <Button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="w-fit bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
        >
          {showForm ? <X className="size-4" /> : <Plus className="size-4" />}
          {showForm ? "Cancel" : "Log Workout"}
        </Button>
      </div>

      {/* Log Workout Form */}
      {showForm && (
        <Card className="border border-emerald-500/30 bg-[#111114] p-5 ring-0">
          <CardHeader className="p-0 pb-4">
            <CardTitle className="text-base font-medium text-zinc-100">
              Log Manual Training Session
            </CardTitle>
            <p className="text-xs text-zinc-500">
              Capture strength, gym, or mobility sessions not tracked on your Samsung watch.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <form onSubmit={handleCreateWorkout} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 uppercase">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 [color-scheme:dark]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 uppercase">
                    Activity Type
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
                  >
                    {PRESET_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 uppercase">
                    Duration (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    required
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 uppercase">
                    Calories (kcal)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={6000}
                    value={calories}
                    onChange={(e) => setCalories(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-zinc-400 uppercase">
                    Avg HR (optional)
                  </label>
                  <input
                    type="number"
                    min={40}
                    max={230}
                    placeholder="e.g. 138"
                    value={avgHr}
                    onChange={(e) => setAvgHr(e.target.value)}
                    className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-zinc-400 uppercase">
                  Session Notes (RPE, how you felt)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Upper body compound lifts, RPE 8"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
                />
              </div>

              {/* Exercises / Weightlifting Sets */}
              <div className="space-y-2 rounded-xl border border-[#27272A] bg-[#09090B]/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-zinc-300 uppercase">
                    Dumbbells / Exercises (optional)
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() =>
                      setExercises((prev) => [
                        ...prev,
                        { name: "", sets: 3, reps: 10, weight_kg: 15 },
                      ])
                    }
                    className="border-[#27272A] bg-[#111114] text-zinc-200"
                  >
                    <Plus className="size-3" />
                    Add Exercise
                  </Button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Quick add: DB Bench 3x10 @ 20kg, Goblet Squat 3x12 @ 24kg"
                    value={quickLiftText}
                    onChange={(e) => setQuickLiftText(e.target.value)}
                    className="flex-1 rounded-lg border border-[#27272A] bg-[#111114] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!quickLiftText.trim()) return;
                      setExercises((prev) => [
                        ...prev,
                        ...parseQuickLiftInput(quickLiftText),
                      ]);
                      setQuickLiftText("");
                    }}
                    className="border-[#27272A] bg-[#111114] text-emerald-400"
                  >
                    Parse
                  </Button>
                </div>

                {exercises.map((ex, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 text-xs"
                  >
                    <input
                      type="text"
                      placeholder="Exercise (e.g. DB Row)"
                      value={ex.name}
                      onChange={(e) =>
                        setExercises((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, name: e.target.value } : row
                          )
                        )
                      }
                      className="col-span-5 rounded border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-zinc-100"
                    />
                    <input
                      type="number"
                      min={1}
                      placeholder="Sets"
                      value={ex.sets}
                      onChange={(e) =>
                        setExercises((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, sets: Number(e.target.value || 1) } : row
                          )
                        )
                      }
                      className="col-span-2 rounded border border-[#27272A] bg-[#111114] px-2 py-1.5 text-zinc-100 tabular-nums"
                    />
                    <input
                      type="number"
                      min={1}
                      placeholder="Reps"
                      value={ex.reps}
                      onChange={(e) =>
                        setExercises((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, reps: Number(e.target.value || 1) } : row
                          )
                        )
                      }
                      className="col-span-2 rounded border border-[#27272A] bg-[#111114] px-2 py-1.5 text-zinc-100 tabular-nums"
                    />
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      placeholder="kg"
                      value={ex.weight_kg}
                      onChange={(e) =>
                        setExercises((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, weight_kg: Number(e.target.value || 0) }
                              : row
                          )
                        )
                      }
                      className="col-span-2 rounded border border-[#27272A] bg-[#111114] px-2 py-1.5 text-zinc-100 tabular-nums"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() =>
                        setExercises((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>

              {errorMsg && (
                <p className="text-xs text-rose-400">{errorMsg}</p>
              )}

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                >
                  {saving ? "Saving..." : "Save Workout"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Dumbbell className="size-3.5 text-emerald-400" />
            Sessions
          </p>
          <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
            {stats.sessions}
          </p>
        </Card>
        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Clock className="size-3.5 text-zinc-400" />
            Total Time
          </p>
          <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
            {stats.hoursLabel}
          </p>
        </Card>
        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Flame className="size-3.5 text-amber-400" />
            Workout Burn
          </p>
          <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
            {stats.totalCalories.toLocaleString("en-US")}{" "}
            <span className="text-xs font-normal text-zinc-400">kcal</span>
          </p>
        </Card>
        <Card className="border border-[#27272A] bg-[#111114] p-4 ring-0">
          <p className="flex items-center gap-1.5 text-xs text-zinc-400">
            <HeartPulse className="size-3.5 text-rose-400" />
            Avg HR / Volume
          </p>
          <p className="mt-2 text-2xl font-semibold text-zinc-50 tabular-nums">
            {stats.meanHr ? `${stats.meanHr} bpm` : "—"}
          </p>
          {stats.totalVolumeKg > 0 && (
            <p className="mt-1 text-[11px] text-emerald-400 tabular-nums">
              {stats.totalVolumeKg.toLocaleString("en-US")} kg total volume
            </p>
          )}
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {uniqueTypes.slice(0, 8).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                typeFilter === t
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-[#27272A] bg-[#111114] text-zinc-400 hover:text-zinc-200"
              )}
            >
              {t === "all" ? "All Types" : t}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-0.5 rounded-lg border border-[#27272A] bg-[#111114] p-0.5 text-xs">
          {([
            { label: "7D", value: 7 },
            { label: "30D", value: 30 },
            { label: "90D", value: 90 },
            { label: "All", value: 0 },
          ] as const).map((w) => (
            <button
              key={w.label}
              type="button"
              onClick={() => void handleWindowChange(w.value)}
              className={cn(
                "rounded-md px-2.5 py-1 font-medium transition-colors",
                daysWindow === w.value
                  ? "bg-[#18181B] text-zinc-50"
                  : "text-zinc-500 hover:text-zinc-200"
              )}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* Workout Feed */}
      <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
        {loadingWindow ? (
          <p className="py-6 text-center text-sm text-zinc-500">
            Loading workouts...
          </p>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">
            No workouts match the selected filters.
          </p>
        ) : (
          <div className="divide-y divide-[#27272A]">
            {filtered.map((w) => {
              const exRows = Array.isArray(w.exercises_json) ? w.exercises_json : [];
              const volKg = Number(w.total_volume_kg || 0);
              const isEditing = editingWorkoutId === w.id;
              return (
                <div key={w.id} className="space-y-2.5 py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-zinc-100">
                          {w.type}
                        </span>
                        <Link
                          href={`/?date=${w.date}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#27272A] bg-[#09090B] px-2 py-0.5 font-mono text-[11px] text-zinc-400 hover:text-emerald-400"
                        >
                          <Calendar className="size-3" />
                          {w.date}
                        </Link>
                        {volKg > 0 && (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/25 bg-emerald-500/10 text-[11px] text-emerald-400 tabular-nums"
                          >
                            {volKg.toLocaleString("en-US")} kg volume
                          </Badge>
                        )}
                      </div>
                      {w.notes && (
                        <p className="truncate text-xs text-zinc-500">{w.notes}</p>
                      )}
                      {exRows.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {exRows.map((ex, i) => (
                            <span
                              key={i}
                              className="rounded-md border border-[#27272A] bg-[#09090B] px-2 py-0.5 text-[11px] text-zinc-300 tabular-nums"
                            >
                              {ex.name}: {ex.sets}×{ex.reps}
                              {ex.weight_kg > 0 ? ` @ ${ex.weight_kg}kg` : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="border-[#27272A] bg-[#09090B] text-xs text-zinc-300 tabular-nums"
                      >
                        {w.duration_minutes} min
                      </Badge>
                      {(() => {
                        const resolvedCal = resolveWorkoutDisplayCalories(w);
                        return (
                          <Badge
                            variant="outline"
                            className="border-amber-500/25 bg-amber-500/10 text-xs text-amber-400 tabular-nums"
                          >
                            {resolvedCal.estimated ? `~${resolvedCal.kcal}` : resolvedCal.kcal} kcal
                          </Badge>
                        );
                      })()}
                      {w.avg_hr !== null && (
                        <Badge
                          variant="outline"
                          className="border-rose-500/25 bg-rose-500/10 text-xs text-rose-400 tabular-nums"
                        >
                          {w.avg_hr} bpm
                        </Badge>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => {
                          if (isEditing) {
                            setEditingWorkoutId(null);
                          } else {
                            setEditingWorkoutId(w.id);
                            setEditingExercises(
                              exRows.length > 0
                                ? exRows
                                : [{ name: "", sets: 3, reps: 10, weight_kg: 15 }]
                            );
                            setEditingQuickText("");
                          }
                        }}
                        className="border-[#27272A] bg-[#09090B] text-[11px] text-zinc-300 hover:text-emerald-400"
                      >
                        <Pencil className="size-3" />
                        {exRows.length > 0 ? "Edit Lifts" : "Attach Lifts"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Delete workout"
                        onClick={() => handleDelete(w.id)}
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="space-y-2 rounded-lg border border-emerald-500/25 bg-[#09090B] p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-emerald-400">
                          Attach Dumbbells / Exercises to this Watch Session
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            setEditingExercises((prev) => [
                              ...prev,
                              { name: "", sets: 3, reps: 10, weight_kg: 15 },
                            ])
                          }
                          className="border-[#27272A] bg-[#111114] text-zinc-200"
                        >
                          <Plus className="size-3" />
                          Row
                        </Button>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Quick add: DB Bench 3x10 @ 20kg, DB Row 3x12 @ 18kg"
                          value={editingQuickText}
                          onChange={(e) => setEditingQuickText(e.target.value)}
                          className="flex-1 rounded border border-[#27272A] bg-[#111114] px-2.5 py-1 text-zinc-100 placeholder:text-zinc-600"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            if (!editingQuickText.trim()) return;
                            setEditingExercises((prev) => [
                              ...prev.filter((r) => r.name.trim().length > 0),
                              ...parseQuickLiftInput(editingQuickText),
                            ]);
                            setEditingQuickText("");
                          }}
                          className="border-[#27272A] bg-[#111114] text-emerald-400"
                        >
                          Parse
                        </Button>
                      </div>
                      {editingExercises.map((ex, idx) => (
                        <div key={idx} className="grid grid-cols-12 items-center gap-2">
                          <input
                            type="text"
                            placeholder="Exercise"
                            value={ex.name}
                            onChange={(e) =>
                              setEditingExercises((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, name: e.target.value } : r
                                )
                              )
                            }
                            className="col-span-5 rounded border border-[#27272A] bg-[#111114] px-2 py-1 text-zinc-100"
                          />
                          <input
                            type="number"
                            min={1}
                            value={ex.sets}
                            onChange={(e) =>
                              setEditingExercises((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, sets: Number(e.target.value || 1) } : r
                                )
                              )
                            }
                            className="col-span-2 rounded border border-[#27272A] bg-[#111114] px-2 py-1 text-zinc-100 tabular-nums"
                          />
                          <input
                            type="number"
                            min={1}
                            value={ex.reps}
                            onChange={(e) =>
                              setEditingExercises((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, reps: Number(e.target.value || 1) } : r
                                )
                              )
                            }
                            className="col-span-2 rounded border border-[#27272A] bg-[#111114] px-2 py-1 text-zinc-100 tabular-nums"
                          />
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            value={ex.weight_kg}
                            onChange={(e) =>
                              setEditingExercises((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, weight_kg: Number(e.target.value || 0) }
                                    : r
                                )
                              )
                            }
                            className="col-span-2 rounded border border-[#27272A] bg-[#111114] px-2 py-1 text-zinc-100 tabular-nums"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() =>
                              setEditingExercises((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="col-span-1 text-zinc-500 hover:text-rose-400"
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                      ))}
                      <div className="flex justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setEditingWorkoutId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          disabled={savingEdit}
                          onClick={() => void handleSaveWorkoutExercises(w.id)}
                          className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                        >
                          {savingEdit ? "Saving..." : "Save Lifts"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
