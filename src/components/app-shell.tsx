"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Dumbbell,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  RefreshCw,
  Settings,
  Utensils,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { NativeAppBridge } from "@/components/native/native-app-bridge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/", icon: LayoutDashboard },
  { label: "Insights Lab", href: "/insights", icon: HeartPulse },
  { label: "Workouts", href: "/workouts", icon: Dumbbell },
  { label: "Nutrition", href: "/nutrition", icon: Utensils },
  { label: "Lab Reports", href: "/labs", icon: FlaskConical },
  { label: "Ask Coach", href: "/coach", icon: MessageSquareText },
  { label: "Watch Sync", href: "/sync", icon: RefreshCw },
  { label: "Settings", href: "/settings", icon: Settings },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col bg-[#09090B] text-zinc-100">
      <div className="flex h-14 items-center gap-2.5 px-5">
        <div className="flex size-7 items-center justify-center rounded-lg border border-zinc-800 bg-[#111114] text-emerald-400">
          <Activity className="size-4" />
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-sm font-semibold tracking-tight text-zinc-50">
            VitalOS
          </span>
          <span className="font-mono text-[10px] tracking-wider text-zinc-500 uppercase">
            v1.0
          </span>
        </div>
      </div>

      <Separator className="bg-[#27272A]" />

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 px-3 py-4">
        <p className="px-2.5 pb-2 text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
          Performance
        </p>
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "border border-[#27272A] bg-[#111114] text-zinc-50"
                  : "border border-transparent text-zinc-400 hover:bg-[#111114]/70 hover:text-zinc-100"
              )}
            >
              <Icon
                className={cn(
                  "size-4 shrink-0 transition-colors",
                  isActive
                    ? "text-emerald-400"
                    : "text-zinc-500 group-hover:text-zinc-300"
                )}
              />
              <span>{item.label}</span>
              {isActive && (
                <span className="ml-auto size-1.5 rounded-full bg-emerald-400" />
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-3">
        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[#27272A] bg-zinc-900 text-xs font-semibold text-emerald-400">
              VO
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-zinc-100">
                VitalOS Coach
              </p>
              <p className="truncate text-[11px] text-zinc-500">
                Watch + Cloud Sync
              </p>
            </div>
            <span
              title="Wearable telemetry synced"
              className="size-2 shrink-0 rounded-full bg-emerald-400"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  children,
  readinessScore,
}: {
  children: React.ReactNode;
  readinessScore?: number;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen bg-[#09090B] text-zinc-50">
      <NativeAppBridge />
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[#27272A] lg:sticky lg:top-0 lg:block lg:h-screen">
        <SidebarContent />
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Collapsible Top Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#27272A] bg-[#09090B]/95 px-4 backdrop-blur-sm lg:hidden">
          <div className="flex items-center gap-2.5">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label="Open navigation menu"
                    className="border-[#27272A] bg-[#111114] text-zinc-200 hover:bg-zinc-900 hover:text-zinc-50"
                  />
                }
              >
                <Menu className="size-4" />
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-64 border-r border-[#27272A] bg-[#09090B] p-0"
              >
                <SheetHeader className="sr-only">
                  <SheetTitle>VitalOS Navigation</SheetTitle>
                  <SheetDescription>
                    Navigate between VitalOS performance sections.
                  </SheetDescription>
                </SheetHeader>
                <SidebarContent onNavigate={() => setMobileOpen(false)} />
              </SheetContent>
            </Sheet>

            <Link href="/" className="flex items-center gap-2">
              <div className="flex size-6 items-center justify-center rounded-md border border-[#27272A] bg-[#111114] text-emerald-400">
                <Activity className="size-3.5" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-zinc-50">
                VitalOS
              </span>
            </Link>
          </div>

          {readinessScore !== undefined ? (
            <div
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums",
                readinessScore >= 75
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                  : readinessScore >= 58
                    ? "border-amber-500/25 bg-amber-500/10 text-amber-400"
                    : "border-rose-500/25 bg-rose-500/10 text-rose-400"
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  readinessScore >= 75
                    ? "bg-emerald-400"
                    : readinessScore >= 58
                      ? "bg-amber-400"
                      : "bg-rose-400"
                )}
              />
              <span>{readinessScore}% Ready</span>
            </div>
          ) : (
            <span className="rounded-full border border-[#27272A] bg-[#111114] px-2.5 py-1 text-[11px] font-medium text-zinc-400">
              VitalOS
            </span>
          )}
        </header>

        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          <div className="mx-auto w-full max-w-[1320px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
