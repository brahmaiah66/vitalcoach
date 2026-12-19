export type MetricTone = "optimal" | "caution" | "alert" | "neutral";

export interface DailyMetricSummary {
  dateLabel: string;
  readiness: {
    score: number;
    status: string;
    tone: MetricTone;
    deltaLabel: string;
    hrvMs: number;
    hrvBaselineLabel: string;
    recoveryBalance: number;
  };
  sleep: {
    durationLabel: string;
    hoursDecimal: number;
    qualityPercent: number;
    pending?: boolean;
    tone: MetricTone;
    stages: {
      deep: string;
      rem: string;
      light: string;
      deepPercent?: number;
      remPercent?: number;
      lightPercent?: number;
    };
  };
  restingHeartRate: {
    bpm: number;
    deltaLabel: string;
    tone: MetricTone;
    range7d: string;
    lowestLabel: string;
    samples7d: number[];
  };
  steps: {
    count: number;
    target: number;
    percentOfTarget: number;
    tone: MetricTone;
  };
  activeCalories: {
    kcal: number;
    percentOfTarget?: number;
    deltaLabel: string;
    strainLabel: string;
    averageLabel: string;
    tone: MetricTone;
  };
}

export interface SevenDayTrendPoint {
  isoDate: string;
  day: string;
  fullDate: string;
  sleepHours: number;
  sleepFormatted: string;
  sleepQuality: number;
  activeCalories: number;
}

export interface DailyCoachBriefData {
  headline: string;
  intensityLabel: string;
  intensityTone: MetricTone;
  summary: string;
  prescription: {
    label: string;
    detail: string;
  }[];
  coachNote: string;
  disclaimer: string;
}

export const TODAY_METRICS: DailyMetricSummary = {
  dateLabel: "Fri, Dec 18",
  readiness: {
    score: 84,
    status: "Optimal",
    tone: "optimal",
    deltaLabel: "+6 pts vs yesterday",
    hrvMs: 74,
    hrvBaselineLabel: "+9% vs 30d baseline",
    recoveryBalance: 86,
  },
  sleep: {
    durationLabel: "7h 42m",
    hoursDecimal: 7.7,
    qualityPercent: 88,
    tone: "optimal",
    stages: {
      deep: "1h 48m",
      rem: "1h 54m",
      light: "4h 00m",
    },
  },
  restingHeartRate: {
    bpm: 49,
    deltaLabel: "-2 bpm vs 7d avg",
    tone: "optimal",
    range7d: "47–54 bpm",
    lowestLabel: "Lowest: 47 bpm",
    samples7d: [51, 50, 53, 52, 54, 51, 49],
  },
  steps: {
    count: 9420,
    target: 10000,
    percentOfTarget: 94,
    tone: "optimal",
  },
  activeCalories: {
    kcal: 640,
    percentOfTarget: 76,
    deltaLabel: "+5% vs 7d avg",
    strainLabel: "Moderate Strain",
    averageLabel: "7d daily average: 610 kcal",
    tone: "caution",
  },
};

export const SEVEN_DAY_TREND: SevenDayTrendPoint[] = [
  {
    isoDate: "2026-12-12",
    day: "Sat",
    fullDate: "Dec 12",
    sleepHours: 8.2,
    sleepFormatted: "8h 12m",
    sleepQuality: 91,
    activeCalories: 710,
  },
  {
    isoDate: "2026-12-13",
    day: "Sun",
    fullDate: "Dec 13",
    sleepHours: 7.9,
    sleepFormatted: "7h 54m",
    sleepQuality: 86,
    activeCalories: 490,
  },
  {
    isoDate: "2026-12-14",
    day: "Mon",
    fullDate: "Dec 14",
    sleepHours: 6.8,
    sleepFormatted: "6h 48m",
    sleepQuality: 76,
    activeCalories: 620,
  },
  {
    isoDate: "2026-12-15",
    day: "Tue",
    fullDate: "Dec 15",
    sleepHours: 7.1,
    sleepFormatted: "7h 06m",
    sleepQuality: 79,
    activeCalories: 680,
  },
  {
    isoDate: "2026-12-16",
    day: "Wed",
    fullDate: "Dec 16",
    sleepHours: 6.5,
    sleepFormatted: "6h 30m",
    sleepQuality: 71,
    activeCalories: 540,
  },
  {
    isoDate: "2026-12-17",
    day: "Thu",
    fullDate: "Dec 17",
    sleepHours: 7.4,
    sleepFormatted: "7h 24m",
    sleepQuality: 84,
    activeCalories: 590,
  },
  {
    isoDate: "2026-12-18",
    day: "Fri",
    fullDate: "Dec 18",
    sleepHours: 7.7,
    sleepFormatted: "7h 42m",
    sleepQuality: 88,
    activeCalories: 640,
  },
];

export const DAILY_COACH_BRIEF: DailyCoachBriefData = {
  headline: "Primed for Productive Threshold Work",
  intensityLabel: "Zone 2–3 · Moderate-High",
  intensityTone: "optimal",
  summary:
    "Your autonomic recovery rebounded cleanly overnight—readiness is up to 84% with HRV climbing 9% above baseline and resting heart rate settling at 49 bpm after 7h 42m of quality sleep.",
  prescription: [
    {
      label: "Primary Session",
      detail: "45 min progressive aerobic run or tempo intervals (Zone 2 warm-up into 3×8 min Zone 3).",
    },
    {
      label: "Strain Ceiling",
      detail: "Cap peak heart rate near 85% max HR to bank fitness gains without compromising weekend volume.",
    },
    {
      label: "Recovery Anchor",
      detail: "Target 500 ml electrolytes post-session and wind down 30 min earlier to sustain your 7.5h+ streak.",
    },
  ],
  coachNote: "Readiness trend: +11 pts since Wednesday's mid-week dip.",
  disclaimer:
    "Performance & Fitness Coach guidance only — not medical advice. Consult a qualified clinician for medical concerns or abnormal lab markers.",
};
