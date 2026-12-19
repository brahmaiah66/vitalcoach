export interface DailyMetricRow {
  date: string;
  steps: number | null;
  active_calories: number | null;
  sleep_minutes: number | null;
  resting_hr: number | null;
  avg_hr: number | null;
  hrv: number | null;
  weight_kg: number | null;
  raw_json: Record<string, unknown> | null;
  created_at?: string;
  updated_at?: string;
}

export interface WorkoutExercise {
  name: string;
  sets: number;
  reps: number;
  weight_kg: number;
  rpe?: number | null;
}

export interface WorkoutRow {
  id: string;
  date: string;
  type: string;
  duration_minutes: number;
  calories_burned: number | null;
  avg_hr: number | null;
  notes: string | null;
  exercises_json?: WorkoutExercise[];
  total_volume_kg?: number;
  created_at?: string;
}

export interface LabBiomarker {
  name: string;
  value: string;
  unit: string;
  referenceRange: string;
  status: "optimal" | "borderline" | "out_of_range";
  note?: string;
}

export interface LabActionPlan {
  headline: string;
  flaggedMarkers: Array<{
    name: string;
    value: string;
    status: "borderline" | "out_of_range";
    targetNote: string;
  }>;
  nutritionFocus: string[];
  exerciseFocus: string[];
  followupReminder: string;
}

export interface LabReportRow {
  id: string;
  report_date: string;
  lab_name: string;
  category: string;
  biomarkers_json: LabBiomarker[];
  action_plan_json?: LabActionPlan | null;
  summary: string | null;
  file_name: string | null;
  created_at?: string;
}

export interface CoachMessageRow {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
}

export type AthletePrimaryGoal =
  | "fat_loss"
  | "maintenance"
  | "recomposition"
  | "endurance";

export interface AthleteProfileRow {
  id: string;
  display_name: string;
  height_cm: number | null;
  weight_kg: number | null;
  goal_weight_kg: number | null;
  primary_goal: AthletePrimaryGoal;
  daily_calorie_target: number;
  daily_protein_g: number;
  daily_fiber_g: number;
  daily_water_target_ml: number;
  daily_step_target: number;
  dietary_notes: string | null;
  updated_at?: string;
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack" | "drink";
export type MealVerdict = "on_target" | "increase" | "reduce" | "rebalance";

export interface MealFoodItem {
  name: string;
  estimatedPortion: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
}

export interface MealLogRow {
  id: string;
  date: string;
  meal_type: MealType;
  description: string;
  items_json: MealFoodItem[];
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  water_ml?: number;
  verdict: MealVerdict | null;
  coach_recommendation: string | null;
  image_preview: string | null;
  created_at: string;
}

export interface DailyCheckinRow {
  date: string;
  energy_rating: number | null;
  stress_rating: number | null;
  soreness_rating: number | null;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  spo2_percent: number | null;
  tags_json: string[];
  notes: string | null;
  updated_at?: string;
}
