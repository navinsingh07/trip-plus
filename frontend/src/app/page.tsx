"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  QrCode,
  Receipt,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from "lucide-react";
import {
  HeroWorkspaceMockup,
  PlanReviewShowcase,
  YouTubeChatShowcase,
} from "@/components/landing/LandingShowcases";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";
import { seedDemoMode } from "@/lib/api";

export default function OnboardingPage() {
  const router = useRouter();
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDemoMode() {
    setError(null);
    setLoadingDemo(true);
    try {
      await seedDemoMode();
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach backend API. Ensure FastAPI is running on port 8000."
      );
      setLoadingDemo(false);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-b from-violet-50/70 via-[#FAFAFF] to-white text-slate-900">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(circle_at_top,_rgba(124,58,237,0.12),_transparent_60%)]" />

      {/* Top Navigation */}
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-6">
        <TripPlusLogo size={38} />
        <div className="flex items-center gap-3">
          <a
            href="#features"
            className="hidden text-xs font-medium text-slate-600 transition hover:text-violet-700 sm:inline"
          >
            Features
          </a>
          <button
            type="button"
            disabled={loadingDemo}
            onClick={handleDemoMode}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700 disabled:opacity-50"
          >
            {loadingDemo ? "Launching..." : "+ Start Planning Now"}
          </button>
        </div>
      </header>

      {/* Section 1: Hero */}
      <section className="relative z-10 mx-auto grid max-w-6xl items-center gap-10 px-4 pb-20 pt-6 sm:px-6 lg:grid-cols-[1.05fr_1fr]">
        <div className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-xs">
            <WifiOff className="h-3.5 w-3.5 text-violet-600" />
            Offline Gate Pass · AI Group Workspace
          </div>

          <h1 className="text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
            Every ticket, schedule, and split bill.{" "}
            <span className="text-violet-600">In one workspace.</span>
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-slate-600">
            Turn scattered confirmations into offline Gate Passes, plan trips
            with <code className="font-semibold text-violet-700">@trip+</code>{" "}
            in group chat, extract places from YouTube Shorts, and split
            receipts in seconds.
          </p>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={loadingDemo}
              onClick={handleDemoMode}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {loadingDemo
                ? "Launching Demo Workspace..."
                : "+ Start Planning Now"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <p className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-violet-600" />
            <span>
              Syncs with <strong>Gmail</strong>, <strong>FlixBus</strong>,{" "}
              <strong>IRCTC</strong>, and your group&apos;s shared travel
              folders.
            </span>
          </p>
        </div>

        <HeroWorkspaceMockup />
      </section>

      {/* Section 2: Core Feature Blocks */}
      <section
        id="features"
        className="relative z-10 mx-auto max-w-6xl space-y-20 border-t border-slate-200/80 px-4 py-20 sm:px-6"
      >
        {/* Feature 1: Left Copy, Right Visual */}
        <div className="grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 font-mono text-[11px] font-semibold text-violet-700">
              01 · BUDGET-SMART PLANNING
            </span>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              Describe &amp; Review — Budget-Smart Trip Planning
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Just type where you&apos;re going, how long, and select your style
              (<code className="font-semibold text-slate-800">Value</code>,{" "}
              <code className="font-semibold text-slate-800">Balanced</code>,{" "}
              <code className="font-semibold text-slate-800">Luxury</code>).{" "}
              <strong>Trip+</strong> customizes your day-by-day plan instantly.
            </p>
            <div className="rounded-2xl border border-violet-200/80 bg-white p-4 text-xs leading-relaxed text-slate-700 shadow-xs">
              <strong className="text-violet-700">No forced itineraries:</strong>{" "}
              You get to review, check, and edit all places in a pre-plan drawer
              before adding them—avoiding bad spots.
            </div>
          </div>

          <PlanReviewShowcase />
        </div>

        {/* Feature 2: Left Visual, Right Copy */}
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="order-2 lg:order-1">
            <YouTubeChatShowcase />
          </div>

          <div className="order-1 space-y-4 lg:order-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 font-mono text-[11px] font-semibold text-violet-700">
              02 · LIVE DESTINATION RESEARCHER
            </span>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              The Group Chat Chatbot — Your Live Destination Researcher
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Instead of another 1-on-1 chatbot,{" "}
              <code className="font-semibold text-violet-700">@trip+</code> sits
              right inside your shared group conversation where everyone is
              planning.
            </p>
            <ul className="space-y-2.5 text-xs text-slate-600">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Paste any <strong>YouTube Video or Shorts</strong> URL to
                  extract spots with inline Day &amp; Time Slot pickers.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Relevance Guardrail:</strong> Paste a Singapore vlog
                  in a Germany trip and Trip+ flags it instantly before
                  cluttering your plan.
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom 3-Card Proof Strip */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <QrCode className="mb-3 h-5 w-5 text-violet-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              100% Offline Gate Passes
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              PNRs, boarding gates, and scannable QR codes cached locally for
              zero-signal airport &amp; station check-ins.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <ShieldCheck className="mb-3 h-5 w-5 text-violet-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Docs &amp; Group ID Vault
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Keep international e-Visas, Travel Insurance, and every
              member&apos;s Passport/ID card in one tidy tab.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
            <Receipt className="mb-3 h-5 w-5 text-violet-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Instant Split Ledger
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Tag <code className="font-semibold text-violet-700">@trip+</code>{" "}
              with any expense or receipt screenshot to auto-split across the
              group.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
