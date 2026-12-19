"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Sparkles, UserCheck } from "lucide-react";
import type { ProfileRecommendationPayload } from "@/app/api/profile/recommend/route";
import { ProfileRecommendationPanel } from "@/components/settings/profile-recommendation-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  AthletePrimaryGoal,
  AthleteProfileRow,
} from "@/lib/supabase/types";

export function AthleteProfileCard({
  initialProfile,
  customized,
}: {
  initialProfile: AthleteProfileRow;
  customized: boolean;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = React.useState(
    initialProfile.display_name
  );
  const [primaryGoal, setPrimaryGoal] = React.useState<AthletePrimaryGoal>(
    initialProfile.primary_goal
  );
  const [heightCm, setHeightCm] = React.useState(
    initialProfile.height_cm ? String(initialProfile.height_cm) : ""
  );
  const [weightKg, setWeightKg] = React.useState(
    initialProfile.weight_kg ? String(initialProfile.weight_kg) : ""
  );
  const [goalWeightKg, setGoalWeightKg] = React.useState(
    initialProfile.goal_weight_kg ? String(initialProfile.goal_weight_kg) : ""
  );
  const [calories, setCalories] = React.useState(
    String(initialProfile.daily_calorie_target)
  );
  const [protein, setProtein] = React.useState(
    String(initialProfile.daily_protein_g)
  );
  const [fiber, setFiber] = React.useState(
    String(initialProfile.daily_fiber_g)
  );
  const [waterTarget, setWaterTarget] = React.useState(
    String(initialProfile.daily_water_target_ml ?? 3000)
  );
  const [steps, setSteps] = React.useState(
    String(initialProfile.daily_step_target)
  );
  const [dietaryNotes, setDietaryNotes] = React.useState(
    initialProfile.dietary_notes ?? ""
  );

  const [saving, setSaving] = React.useState(false);
  const [savedBanner, setSavedBanner] = React.useState(false);
  const [recommending, setRecommending] = React.useState(false);
  const [recommendation, setRecommendation] =
    React.useState<ProfileRecommendationPayload | null>(null);
  const [applyingRec, setApplyingRec] = React.useState(false);
  const [appliedRecBanner, setAppliedRecBanner] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  async function handleRecommend() {
    if (recommending) return;
    setRecommending(true);
    setErrorMsg(null);
    setAppliedRecBanner(false);
    try {
      const res = await fetch("/api/profile/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          height_cm: heightCm ? Number(heightCm) : null,
          weight_kg: weightKg ? Number(weightKg) : null,
          goal_weight_kg: goalWeightKg ? Number(goalWeightKg) : null,
          primary_goal: primaryGoal,
          daily_calorie_target: calories ? Number(calories) : undefined,
          daily_protein_g: protein ? Number(protein) : undefined,
          daily_fiber_g: fiber ? Number(fiber) : undefined,
          daily_water_target_ml: waterTarget ? Number(waterTarget) : undefined,
          daily_step_target: steps ? Number(steps) : undefined,
          dietary_notes: dietaryNotes.trim() || null,
          triggerContext: "User requested AI coach profile target recommendation or dynamic tuning.",
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        recommendation?: ProfileRecommendationPayload;
        error?: string;
        details?: string;
      };
      if (!res.ok || !json.recommendation) {
        setErrorMsg(json.details ? `${json.error} (${json.details})` : json.error ?? "Could not generate recommendation.");
        return;
      }
      setRecommendation(json.recommendation);
    } catch {
      setErrorMsg("Network error generating profile recommendation.");
    } finally {
      setRecommending(false);
    }
  }

  async function handleApproveRecommendation() {
    if (!recommendation || applyingRec) return;
    setApplyingRec(true);
    setErrorMsg(null);
    try {
      const p = recommendation.proposed;
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayName.trim() || "Athlete",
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
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? "Failed to apply recommended targets.");
        return;
      }
      setPrimaryGoal(p.primary_goal);
      setHeightCm(p.height_cm ? String(p.height_cm) : "");
      setWeightKg(p.weight_kg ? String(p.weight_kg) : "");
      setGoalWeightKg(p.goal_weight_kg ? String(p.goal_weight_kg) : "");
      setCalories(String(p.daily_calorie_target));
      setProtein(String(p.daily_protein_g));
      setFiber(String(p.daily_fiber_g));
      setWaterTarget(String(p.daily_water_target_ml));
      setSteps(String(p.daily_step_target));
      if (p.dietary_notes !== null) setDietaryNotes(p.dietary_notes);
      setAppliedRecBanner(true);
      setSavedBanner(true);
      router.refresh();
    } catch {
      setErrorMsg("Network error saving approved profile targets.");
    } finally {
      setApplyingRec(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setSavedBanner(false);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayName.trim() || "Athlete",
          primary_goal: primaryGoal,
          height_cm: heightCm ? Number(heightCm) : null,
          weight_kg: weightKg ? Number(weightKg) : null,
          goal_weight_kg: goalWeightKg ? Number(goalWeightKg) : null,
          daily_calorie_target: Number(calories),
          daily_protein_g: Number(protein),
          daily_fiber_g: Number(fiber),
          daily_water_target_ml: Number(waterTarget || 3000),
          daily_step_target: Number(steps),
          dietary_notes: dietaryNotes.trim() || null,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error ?? "Failed to save profile.");
        return;
      }
      setSavedBanner(true);
      router.refresh();
    } catch {
      setErrorMsg("Network error saving athlete profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
      <CardHeader className="flex flex-col gap-2 p-0 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
            <UserCheck className="size-4" />
          </div>
          <div>
            <CardTitle className="text-base font-medium text-zinc-100">
              Athlete Profile &amp; Daily Targets
            </CardTitle>
            <p className="text-xs text-zinc-500">
              Grounds your AI Coach, meal portion recommendations, and readiness context
            </p>
          </div>
        </div>
        <Badge
          variant="outline"
          className="w-fit rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-400"
        >
          {customized ? "Customized" : "Using Default Targets"}
        </Badge>
      </CardHeader>

      <CardContent className="p-0">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Primary Goal
              </label>
              <select
                value={primaryGoal}
                onChange={(e) =>
                  setPrimaryGoal(e.target.value as AthletePrimaryGoal)
                }
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
              >
                <option value="fat_loss">Fat Loss</option>
                <option value="recomposition">Body Recomposition</option>
                <option value="maintenance">Maintenance</option>
                <option value="endurance">Endurance Performance</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Height (cm)
              </label>
              <input
                type="number"
                step="0.1"
                placeholder="e.g. 183"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Current Weight (kg)
              </label>
              <input
                type="number"
                step="0.1"
                placeholder="e.g. 83"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Goal Weight (kg)
              </label>
              <input
                type="number"
                step="0.1"
                placeholder="e.g. 78"
                value={goalWeightKg}
                onChange={(e) => setGoalWeightKg(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Daily Calories (kcal)
              </label>
              <input
                type="number"
                required
                value={calories}
                onChange={(e) => setCalories(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Protein Target (g)
              </label>
              <input
                type="number"
                required
                value={protein}
                onChange={(e) => setProtein(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Fiber Target (g)
              </label>
              <input
                type="number"
                required
                value={fiber}
                onChange={(e) => setFiber(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Water Target (ml)
              </label>
              <input
                type="number"
                required
                min={500}
                max={10000}
                value={waterTarget}
                onChange={(e) => setWaterTarget(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-zinc-400 uppercase">
                Step Target
              </label>
              <input
                type="number"
                required
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
                className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-zinc-400 uppercase">
              Dietary Preferences / Health Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Vegetarian / high-protein Indian meals, lactose-free, knee rehab"
              value={dietaryNotes}
              onChange={(e) => setDietaryNotes(e.target.value)}
              className="w-full rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2 text-xs text-zinc-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs">
              {savedBanner && (
                <span className="inline-flex items-center gap-1.5 text-emerald-400">
                  <CheckCircle2 className="size-3.5" />
                  Athlete profile saved to Supabase.
                </span>
              )}
              {errorMsg && <span className="text-rose-400">{errorMsg}</span>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={recommending}
                onClick={() => void handleRecommend()}
                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              >
                {recommending ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    Analyzing Labs &amp; Metrics...
                  </>
                ) : (
                  <>
                    <Sparkles className="size-3.5" />
                    Recommend / Tune Targets with AI
                  </>
                )}
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
              >
                {saving ? "Saving..." : "Save Athlete Profile"}
              </Button>
            </div>
          </div>

          {recommendation && (
            <ProfileRecommendationPanel
              recommendation={recommendation}
              applying={applyingRec}
              appliedBanner={appliedRecBanner}
              onApprove={() => void handleApproveRecommendation()}
              onDismiss={() => setRecommendation(null)}
            />
          )}
        </form>
      </CardContent>
    </Card>
  );
}
