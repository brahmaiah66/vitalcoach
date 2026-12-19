import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function PrivacyPage() {
  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
            Health Connect Compliance
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-50">
            Health Data Privacy Policy
          </h1>
        </div>

        <Card className="border border-[#27272A] bg-[#111114] p-6 ring-0">
          <CardHeader className="flex flex-row items-center gap-2.5 p-0">
            <div className="flex size-8 items-center justify-center rounded-lg border border-[#27272A] bg-[#09090B] text-emerald-400">
              <Shield className="size-4" />
            </div>
            <CardTitle className="text-base font-medium text-zinc-100">
              How VitalOS Handles Your Biometric Telemetry
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-0 pt-4 text-sm leading-relaxed text-zinc-300">
            <p>
              VitalOS reads Steps, Active Calories, Sleep, Heart Rate, Resting Heart
              Rate, HRV, Weight, and Workout sessions from Android Health Connect
              solely to display your performance dashboard and generate Performance
              &amp; Fitness Coach guidance.
            </p>
            <p className="text-zinc-400">
              Your telemetry is transmitted directly to your own VitalOS backend and
              stored in your private Supabase PostgreSQL database. VitalOS never
              sells or shares health data with third parties, and provides general
              fitness coaching only—not medical advice.
            </p>
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 transition-colors hover:text-emerald-300"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to Settings</span>
            </Link>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
