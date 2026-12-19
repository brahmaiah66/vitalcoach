"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SevenDayTrendPoint } from "@/lib/mock-dashboard";
import { cn } from "@/lib/utils";

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload: SevenDayTrendPoint;
  }>;
}

function TrendTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const point = payload[0].payload;

  return (
    <div className="min-w-[184px] rounded-lg border border-[#27272A] bg-[#09090B]/95 p-3 shadow-xl backdrop-blur-sm">
      <div className="mb-2 flex items-center justify-between gap-4 border-b border-[#27272A] pb-1.5">
        <span className="text-xs font-medium text-zinc-100">
          {point.fullDate} ({point.isoDate})
        </span>
        <span className="text-[11px] text-emerald-400 tabular-nums">
          {point.sleepQuality}% qual
        </span>
      </div>
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="size-2 rounded-xs bg-emerald-500" />
            Sleep
          </span>
          <span className="font-medium text-zinc-50 tabular-nums">
            {point.sleepFormatted}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <span className="size-2 rounded-full bg-amber-500" />
            Active Burn
          </span>
          <span className="font-medium text-zinc-50 tabular-nums">
            {point.activeCalories.toLocaleString("en-US")} kcal
          </span>
        </div>
      </div>
      <p className="mt-2 border-t border-[#27272A] pt-1.5 text-[10px] text-zinc-500">
        Click bar to inspect this day
      </p>
    </div>
  );
}

export function SleepCaloriesChart({
  data,
  selectedDate,
  rangeDays = 7,
}: {
  data: SevenDayTrendPoint[];
  selectedDate?: string;
  rangeDays?: 7 | 14 | 30;
}) {
  const router = useRouter();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const avgSleepHours =
    data.reduce((acc, d) => acc + d.sleepHours, 0) / Math.max(1, data.length);
  const avgCalories = Math.round(
    data.reduce((acc, d) => acc + d.activeCalories, 0) / Math.max(1, data.length)
  );

  const avgH = Math.floor(avgSleepHours);
  const avgM = Math.round((avgSleepHours - avgH) * 60);

  const maxSleep = Math.max(8, ...data.map((d) => d.sleepHours));
  const sleepDomainMax = Math.max(10, Math.ceil(maxSleep + 1));

  const maxCalories = Math.max(800, ...data.map((d) => d.activeCalories));
  const caloriesDomainMax = Math.max(
    1000,
    Math.ceil((maxCalories + 120) / 200) * 200
  );

  function handleRangeChange(nextRange: 7 | 14 | 30) {
    const dateParam = selectedDate ?? data[data.length - 1]?.isoDate ?? "";
    router.push(`/?date=${dateParam}&range=${nextRange}`);
  }

  function handleSelectDay(isoDate: string | undefined) {
    if (!isoDate) return;
    router.push(`/?date=${isoDate}&range=${rangeDays}`);
  }

  return (
    <Card className="flex h-full flex-col justify-between border border-[#27272A] bg-[#111114] p-5 ring-0 transition-colors hover:border-zinc-700/80">
      <CardHeader className="flex flex-col gap-3 p-0 pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="text-base font-medium text-zinc-100">
              Sleep Hours vs. Active Calories
            </CardTitle>
            <p className="mt-1 text-xs text-zinc-500">
              {rangeDays}-day recovery &amp; output · click any bar to load that day
            </p>
          </div>

          <div className="inline-flex w-fit items-center gap-0.5 rounded-lg border border-[#27272A] bg-[#09090B] p-0.5 text-xs">
            {([7, 14, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRangeChange(r)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors tabular-nums",
                  rangeDays === r
                    ? "bg-[#18181B] text-zinc-50"
                    : "text-zinc-500 hover:text-zinc-200"
                )}
              >
                {r}D
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="size-2.5 rounded-xs bg-emerald-500" />
            <span className="text-zinc-400">Sleep</span>
            <span className="font-medium text-zinc-100 tabular-nums">
              {avgH}h {avgM.toString().padStart(2, "0")}m avg
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="size-2.5 rounded-full bg-amber-500" />
            <span className="text-zinc-400">Active kcal</span>
            <span className="font-medium text-zinc-100 tabular-nums">
              {avgCalories.toLocaleString("en-US")} avg
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-end p-0">
        <div className="h-[260px] min-h-[260px] w-full min-w-0 xl:h-full xl:min-h-[300px]">
          {mounted ? (
            <ResponsiveContainer width="100%" height="100%" minHeight={260}>
              <ComposedChart
                data={data}
                margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
                onClick={(state) => {
                  const idx = state?.activeTooltipIndex;
                  if (typeof idx === "number" && data[idx]) {
                    handleSelectDay(data[idx].isoDate);
                  }
                }}
              >
                <CartesianGrid
                  stroke="#27272A"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="day"
                  interval={rangeDays === 7 ? 0 : "preserveStartEnd"}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#71717A", fontSize: 11 }}
                  dy={8}
                />
                <YAxis
                  yAxisId="sleep"
                  orientation="left"
                  width={34}
                  domain={[0, sleepDomainMax]}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v}h`}
                  tick={{ fill: "#71717A", fontSize: 11 }}
                />
                <YAxis
                  yAxisId="calories"
                  orientation="right"
                  width={38}
                  domain={[0, caloriesDomainMax]}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v}`}
                  tick={{ fill: "#71717A", fontSize: 11 }}
                />
                <Tooltip
                  content={<TrendTooltip />}
                  cursor={{ fill: "rgba(255, 255, 255, 0.04)" }}
                />
                <Bar
                  yAxisId="sleep"
                  dataKey="sleepHours"
                  name="Sleep Hours"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={rangeDays > 14 ? 14 : 28}
                  className="cursor-pointer"
                >
                  {data.map((entry) => {
                    const isSelected = selectedDate === entry.isoDate;
                    return (
                      <Cell
                        key={entry.isoDate}
                        fill={isSelected ? "#34D399" : "#10B981"}
                        fillOpacity={isSelected ? 0.95 : 0.65}
                      />
                    );
                  })}
                </Bar>
                <Line
                  yAxisId="calories"
                  type="monotone"
                  dataKey="activeCalories"
                  name="Active Calories"
                  stroke="#F59E0B"
                  strokeWidth={2.25}
                  dot={
                    rangeDays <= 14
                      ? {
                          r: 3.5,
                          fill: "#111114",
                          stroke: "#F59E0B",
                          strokeWidth: 2,
                        }
                      : false
                  }
                  activeDot={{
                    r: 5,
                    fill: "#F59E0B",
                    stroke: "#09090B",
                    strokeWidth: 2,
                  }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full w-full rounded-lg border border-[#27272A]/60 bg-[#09090B]/40" />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
