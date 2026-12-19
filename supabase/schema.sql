-- VitalOS Supabase PostgreSQL Schema
-- Run this in the Supabase SQL Editor to create the core tables.

-- Enable pgcrypto / uuid helpers (enabled by default in Supabase)
create extension if not exists pgcrypto;

-- 1. Daily biometric telemetry (one row per calendar date)
create table if not exists public.daily_metrics (
  date date primary key,
  steps integer check (steps is null or steps >= 0),
  active_calories integer check (active_calories is null or active_calories >= 0),
  sleep_minutes integer check (sleep_minutes is null or sleep_minutes >= 0),
  resting_hr integer check (resting_hr is null or resting_hr > 0),
  avg_hr integer check (avg_hr is null or avg_hr > 0),
  hrv numeric(6, 2) check (hrv is null or hrv >= 0),
  weight_kg numeric(5, 2) check (weight_kg is null or weight_kg > 0),
  raw_json jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Logged training sessions & workouts
create table if not exists public.workouts (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  type text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  calories_burned integer check (calories_burned is null or calories_burned >= 0),
  avg_hr integer check (avg_hr is null or avg_hr > 0),
  notes text,
  exercises_json jsonb not null default '[]'::jsonb,
  total_volume_kg numeric(10, 1) not null default 0 check (total_volume_kg >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_workouts_date_created_desc
  on public.workouts (date desc, created_at desc);

-- 3. Uploaded & parsed lab reports
create table if not exists public.lab_reports (
  id uuid primary key default gen_random_uuid(),
  report_date date not null,
  lab_name text not null,
  category text not null,
  biomarkers_json jsonb not null default '[]'::jsonb,
  action_plan_json jsonb not null default '{}'::jsonb,
  summary text,
  file_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_lab_reports_report_date_desc
  on public.lab_reports (report_date desc);

-- 4. AI Performance & Fitness Coach conversation history
create table if not exists public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_coach_messages_created_at_asc
  on public.coach_messages (created_at asc);

-- 5. Athlete profile & daily performance/nutrition targets
create table if not exists public.athlete_profile (
  id text primary key default 'default',
  display_name text not null default 'Athlete',
  height_cm numeric(5, 1) check (height_cm is null or height_cm > 0),
  weight_kg numeric(5, 2) check (weight_kg is null or weight_kg > 0),
  goal_weight_kg numeric(5, 2) check (goal_weight_kg is null or goal_weight_kg > 0),
  primary_goal text not null default 'recomposition'
    check (primary_goal in ('fat_loss', 'maintenance', 'recomposition', 'endurance')),
  daily_calorie_target integer not null default 2200 check (daily_calorie_target > 0),
  daily_protein_g integer not null default 150 check (daily_protein_g > 0),
  daily_fiber_g integer not null default 35 check (daily_fiber_g > 0),
  daily_water_target_ml integer not null default 3000 check (daily_water_target_ml > 0),
  daily_step_target integer not null default 10000 check (daily_step_target > 0),
  dietary_notes text,
  updated_at timestamptz not null default now()
);

-- 6. Meal & drink photo nutrition logs
create table if not exists public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack', 'drink')),
  description text not null,
  items_json jsonb not null default '[]'::jsonb,
  calories integer not null default 0 check (calories >= 0),
  protein_g numeric(6, 1) not null default 0 check (protein_g >= 0),
  carbs_g numeric(6, 1) not null default 0 check (carbs_g >= 0),
  fat_g numeric(6, 1) not null default 0 check (fat_g >= 0),
  fiber_g numeric(6, 1) not null default 0 check (fiber_g >= 0),
  water_ml integer not null default 0 check (water_ml >= 0),
  verdict text check (verdict is null or verdict in ('on_target', 'increase', 'reduce', 'rebalance')),
  coach_recommendation text,
  image_preview text,
  created_at timestamptz not null default now()
);

create index if not exists idx_meal_logs_date_desc
  on public.meal_logs (date desc, created_at desc);

-- 7. Daily subjective check-ins, lifestyle journal tags, blood pressure & SpO2
create table if not exists public.daily_checkins (
  date date primary key,
  energy_rating integer check (energy_rating is null or (energy_rating >= 1 and energy_rating <= 5)),
  stress_rating integer check (stress_rating is null or (stress_rating >= 1 and stress_rating <= 5)),
  soreness_rating integer check (soreness_rating is null or (soreness_rating >= 1 and soreness_rating <= 5)),
  bp_systolic integer check (bp_systolic is null or (bp_systolic >= 60 and bp_systolic <= 260)),
  bp_diastolic integer check (bp_diastolic is null or (bp_diastolic >= 40 and bp_diastolic <= 160)),
  spo2_percent numeric(4, 1) check (spo2_percent is null or (spo2_percent >= 70 and spo2_percent <= 100)),
  tags_json jsonb not null default '[]'::jsonb,
  notes text,
  updated_at timestamptz not null default now()
);

-- Row Level Security (server routes using SUPABASE_SERVICE_ROLE_KEY bypass RLS;
-- enable RLS by default so anon browser keys cannot mutate tables).
alter table public.daily_metrics enable row level security;
alter table public.workouts enable row level security;
alter table public.lab_reports enable row level security;
alter table public.coach_messages enable row level security;
alter table public.athlete_profile enable row level security;
alter table public.meal_logs enable row level security;
alter table public.daily_checkins enable row level security;

-- Read-only policies for single-user self-hosted setups.
-- Remove or tighten once multi-user Supabase Auth is enabled.
drop policy if exists "Allow read access to daily_metrics" on public.daily_metrics;
create policy "Allow read access to daily_metrics"
  on public.daily_metrics for select to anon, authenticated using (true);

drop policy if exists "Allow read access to workouts" on public.workouts;
create policy "Allow read access to workouts"
  on public.workouts for select to anon, authenticated using (true);

drop policy if exists "Allow read access to lab_reports" on public.lab_reports;
create policy "Allow read access to lab_reports"
  on public.lab_reports for select to anon, authenticated using (true);

drop policy if exists "Allow read access to coach_messages" on public.coach_messages;
create policy "Allow read access to coach_messages"
  on public.coach_messages for select to anon, authenticated using (true);

drop policy if exists "Allow read access to athlete_profile" on public.athlete_profile;
create policy "Allow read access to athlete_profile"
  on public.athlete_profile for select to anon, authenticated using (true);

drop policy if exists "Allow read access to meal_logs" on public.meal_logs;
create policy "Allow read access to meal_logs"
  on public.meal_logs for select to anon, authenticated using (true);

drop policy if exists "Allow read access to daily_checkins" on public.daily_checkins;
create policy "Allow read access to daily_checkins"
  on public.daily_checkins for select to anon, authenticated using (true);
