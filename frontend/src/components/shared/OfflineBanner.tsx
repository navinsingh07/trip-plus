"use client";

import { WifiOff } from "lucide-react";

interface OfflineBannerProps {
  cachedAt?: string;
}

export function OfflineBanner({ cachedAt }: OfflineBannerProps) {
  return (
    <div className="mb-6 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
      <div className="flex items-center gap-2.5">
        <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />
        <span>
          <strong>Offline Mode</strong> — Showing cached Gate Passes &amp; PNRs
          from this device.
        </span>
      </div>
      {cachedAt && (
        <span className="hidden font-mono text-[11px] text-amber-700 sm:inline">
          Cached{" "}
          {new Date(cachedAt).toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      )}
    </div>
  );
}
