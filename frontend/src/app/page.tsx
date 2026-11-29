"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  MailCheck,
  MessageSquareCode,
  QrCode,
  Receipt,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { TripPlusLogo } from "@/components/shared/TripPlusLogo";
import { getGoogleLoginUrl, seedDemoMode } from "@/lib/api";

const FEATURES = [
  {
    step: "01",
    title: "Zero-Input Gmail & PDF Sync",
    description:
      "Extracts flight, bus, train, and hotel confirmations automatically—or upload any ticket PDF directly.",
    icon: MailCheck,
  },
  {
    step: "02",
    title: "@trip+ Chat & Vision Bill Split",
    description:
      "Tag @trip+ in group chat to schedule treks or log expenses & receipt screenshots split across friends.",
    icon: MessageSquareCode,
  },
  {
    step: "03",
    title: "100% Offline Gate Pass",
    description:
      "Every PNR, boarding point, and high-contrast QR pass is cached locally for instant zero-signal access.",
    icon: QrCode,
  },
];

export default function OnboardingPage() {
  const router = useRouter();
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleConnect() {
    setError(null);
    setLoadingAuth(true);
    try {
      const authUrl = await getGoogleLoginUrl();
      window.location.href = authUrl;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Google OAuth is not configured. Try Demo Mode below."
      );
      setLoadingAuth(false);
    }
  }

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
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-violet-50/70 via-[#FAFAFF] to-white px-4 py-16">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(124,58,237,0.10),_transparent_55%)]" />

      <div className="relative z-10 w-full max-w-4xl">
        <div className="mb-8 flex items-center justify-between">
          <TripPlusLogo size={38} />
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-xs">
            <WifiOff className="h-3.5 w-3.5 text-violet-600" />
            Offline Gate Pass · AI Group Workspace
          </div>
        </div>

        <div className="mb-10 space-y-4">
          <h1 className="text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
            Every ticket, schedule, and split bill.{" "}
            <span className="text-violet-600">In one workspace.</span>
          </h1>
          <p className="max-w-2xl text-base text-slate-600">
            Turn scattered confirmations into offline Gate Passes, plan trips
            with <code className="font-semibold text-violet-700">@trip+</code> in
            group chat, and split receipts in seconds with Vision AI.
          </p>
        </div>

        <div className="mb-10 grid gap-4 sm:grid-cols-3">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all hover:border-violet-300 hover:shadow-md"
              >
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-100 bg-violet-50 text-violet-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-medium text-slate-400">
                    {item.step}
                  </span>
                </div>
                <h2 className="mb-1.5 text-sm font-semibold text-slate-900">
                  {item.title}
                </h2>
                <p className="text-xs leading-relaxed text-slate-600">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            onClick={handleDemoMode}
            disabled={loadingDemo || loadingAuth}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {loadingDemo
              ? "Launching Demo Workspace..."
              : "Try Demo Mode (No Login)"}
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            onClick={handleGoogleConnect}
            disabled={loadingAuth || loadingDemo}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-800 shadow-xs transition hover:border-violet-300 hover:bg-violet-50/50 disabled:opacity-50"
          >
            {loadingAuth ? "Redirecting to Google..." : "Connect Gmail"}
          </button>
        </div>

        <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-violet-600" />
          Demo Mode seeds Aarav, Riya &amp; Kabir with Dehradun &amp; Goa trip
          plans, auto-split bookings, and live{" "}
          <Receipt className="inline h-3 w-3" /> Vision bill splitting.
        </p>
      </div>
    </main>
  );
}
