"use client";

import * as React from "react";
import { CheckCircle2, Pause, Play, RotateCcw, Wind } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type BreathingMode = {
  id: "resonance" | "box" | "relax478";
  label: string;
  desc: string;
  phases: Array<{ name: string; seconds: number }>;
};

const MODES: BreathingMode[] = [
  {
    id: "resonance",
    label: "HRV Resonance (5.5s)",
    desc: "6 breaths/min coherent breathing for vagal tone & stress recovery",
    phases: [
      { name: "Inhale", seconds: 5.5 },
      { name: "Exhale", seconds: 5.5 },
    ],
  },
  {
    id: "box",
    label: "Box Breathing (4-4-4-4)",
    desc: "Steady autonomic focus before demanding sessions",
    phases: [
      { name: "Inhale", seconds: 4 },
      { name: "Hold", seconds: 4 },
      { name: "Exhale", seconds: 4 },
      { name: "Hold", seconds: 4 },
    ],
  },
  {
    id: "relax478",
    label: "Evening Wind-Down (4-7-8)",
    desc: "Parasympathetic downshift before sleep",
    phases: [
      { name: "Inhale", seconds: 4 },
      { name: "Hold", seconds: 7 },
      { name: "Exhale", seconds: 8 },
    ],
  },
];

export function BreathingPacer({
  onCompleteLog,
}: {
  onCompleteLog?: () => Promise<void> | void;
}) {
  const [modeId, setModeId] = React.useState<BreathingMode["id"]>("resonance");
  const [running, setRunning] = React.useState(false);
  const [elapsedSec, setElapsedSec] = React.useState(0);
  const [loggedBanner, setLoggedBanner] = React.useState(false);

  const mode = MODES.find((m) => m.id === modeId) ?? MODES[0];
  const cycleSec = mode.phases.reduce((s, p) => s + p.seconds, 0);

  React.useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => Number((prev + 0.1).toFixed(1)));
    }, 100);
    return () => window.clearInterval(id);
  }, [running]);

  // Determine current phase & ring scale
  const pos = cycleSec > 0 ? elapsedSec % cycleSec : 0;
  let acc = 0;
  let currentPhase = mode.phases[0];
  let phaseProgress = 0;
  for (const ph of mode.phases) {
    if (pos <= acc + ph.seconds) {
      currentPhase = ph;
      phaseProgress = Math.min(1, Math.max(0, (pos - acc) / ph.seconds));
      break;
    }
    acc += ph.seconds;
  }

  const ringScale =
    currentPhase.name === "Inhale"
      ? 0.72 + phaseProgress * 0.34
      : currentPhase.name === "Exhale"
        ? 1.06 - phaseProgress * 0.34
        : pos < cycleSec / 2
          ? 1.06
          : 0.72;

  const remainingPhase = Math.max(
    0,
    Math.ceil(currentPhase.seconds - phaseProgress * currentPhase.seconds)
  );
  const minsDone = Math.floor(elapsedSec / 60);
  const secsDone = Math.floor(elapsedSec % 60);

  return (
    <Card className="border border-[#27272A] bg-[#111114] p-5 ring-0">
      <CardHeader className="p-0 pb-3">
        <div className="flex items-center gap-2">
          <Wind className="size-4 text-emerald-400" />
          <CardTitle className="text-base font-medium text-zinc-100">
            Guided HRV Breathwork Pacer
          </CardTitle>
        </div>
        <p className="text-xs text-zinc-500">{mode.desc}</p>
      </CardHeader>

      <CardContent className="space-y-4 p-0">
        <div className="flex flex-wrap gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setModeId(m.id);
                setRunning(false);
                setElapsedSec(0);
              }}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                modeId === m.id
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-[#27272A] bg-[#09090B] text-zinc-400 hover:text-zinc-200"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl border border-[#27272A] bg-[#09090B] py-6">
          <div className="relative flex size-36 items-center justify-center">
            <div
              className="absolute inset-0 rounded-full border-2 border-emerald-500/40 bg-emerald-500/10 transition-transform duration-150 ease-linear"
              style={{ transform: `scale(${running ? ringScale : 0.85})` }}
            />
            <div className="relative z-10 text-center">
              <p className="text-sm font-semibold text-zinc-100">
                {running ? currentPhase.name : "Ready"}
              </p>
              <p className="mt-0.5 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                {running ? `${remainingPhase}s` : "0:00"}
              </p>
              <p className="mt-1 font-mono text-[11px] text-zinc-500 tabular-nums">
                {minsDone}:{secsDone.toString().padStart(2, "0")} total
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setLoggedBanner(false);
                setRunning((r) => !r);
              }}
              className="bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
            >
              {running ? (
                <>
                  <Pause className="size-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="size-3.5" />
                  Start Session
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRunning(false);
                setElapsedSec(0);
              }}
              className="border-[#27272A] bg-[#111114] text-zinc-300"
            >
              <RotateCcw className="size-3.5" />
              Reset
            </Button>

            {onCompleteLog && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  setRunning(false);
                  await onCompleteLog();
                  setLoggedBanner(true);
                }}
                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              >
                <CheckCircle2 className="size-3.5" />
                Log Breathwork
              </Button>
            )}
          </div>

          {loggedBanner && (
            <p className="mt-2 text-[11px] text-emerald-400">
              Breathwork tag saved to today&apos;s check-in—stress &amp; battery updated.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
