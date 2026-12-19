"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Calendar, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DateNavigator({
  selectedDate,
  minDate,
  maxDate,
  prevDate,
  nextDate,
  rangeDays,
  basePath = "/",
  includeRange = true,
}: {
  selectedDate: string;
  minDate: string;
  maxDate: string;
  prevDate: string | null;
  nextDate: string | null;
  rangeDays?: 7 | 14 | 30;
  basePath?: string;
  includeRange?: boolean;
}) {
  const router = useRouter();
  const isLatest = selectedDate === maxDate;

  function goToDate(date: string) {
    const query =
      includeRange && rangeDays
        ? `?date=${date}&range=${rangeDays}`
        : `?date=${date}`;
    router.push(`${basePath}${query}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center rounded-lg border border-[#27272A] bg-[#111114] p-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Previous recorded day"
          disabled={!prevDate}
          onClick={() => prevDate && goToDate(prevDate)}
          className="text-zinc-300 hover:bg-zinc-800 hover:text-zinc-50 disabled:opacity-30"
        >
          <ChevronLeft className="size-3.5" />
        </Button>

        <label className="relative flex cursor-pointer items-center gap-1.5 px-2.5 py-1 text-xs text-zinc-200">
          <Calendar className="size-3.5 text-emerald-400" />
          <input
            type="date"
            aria-label="Select historical date"
            value={selectedDate}
            min={minDate}
            max={maxDate}
            onChange={(e) => {
              if (e.target.value) goToDate(e.target.value);
            }}
            className="cursor-pointer bg-transparent font-mono text-xs text-zinc-100 focus:outline-none [color-scheme:dark]"
          />
        </label>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Next recorded day"
          disabled={!nextDate}
          onClick={() => nextDate && goToDate(nextDate)}
          className="text-zinc-300 hover:bg-zinc-800 hover:text-zinc-50 disabled:opacity-30"
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </div>

      {!isLatest && (
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => goToDate(maxDate)}
          className="border-[#27272A] bg-[#111114] text-xs text-emerald-400 hover:bg-zinc-900 hover:text-emerald-300"
        >
          <RotateCcw className="size-3" />
          Latest
        </Button>
      )}
    </div>
  );
}
