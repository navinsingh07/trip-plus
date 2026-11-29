"use client";

import { useEffect, useRef, useState } from "react";
import { Globe, MapPin } from "lucide-react";
import { COUNTRIES } from "@/data/countries";

export interface LocationSelection {
  label: string;
  countryCode: string | null;
  isCountry: boolean;
}

interface LocationOption extends LocationSelection {
  id: string;
  badge: string;
  flag?: string;
}

interface LocationAutocompleteProps {
  label: string;
  value: string;
  placeholder?: string;
  allowCountries?: boolean;
  onChangeText: (text: string) => void;
  onSelect: (selection: LocationSelection) => void;
}

function fuzzyScore(haystack: string, needle: string): number {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (h === n) return 100;
  if (h.startsWith(n)) return 80;
  if (h.includes(n)) return 60;
  // Subsequence fuzzy check
  let idx = 0;
  for (const ch of h) {
    if (ch === n[idx]) idx++;
    if (idx === n.length) return 30;
  }
  return 0;
}

export function LocationAutocomplete({
  label,
  value,
  placeholder,
  allowCountries = true,
  onChangeText,
  onSelect,
}: LocationAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<LocationOption[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const q = value.trim();
    if (!q || q.length < 2) {
      setOptions([]);
      return;
    }

    const countryMatches: Array<LocationOption & { score: number }> = allowCountries
      ? COUNTRIES.map((c) => ({
          id: `country-${c.code}`,
          label: c.name,
          countryCode: c.code,
          isCountry: true,
          badge: "Country",
          flag: c.flag,
          score: fuzzyScore(c.name, q) + 5,
        }))
          .filter((c) => c.score > 5)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
      : [];

    setOptions(countryMatches);

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            q
          )}&count=8&language=en&format=json`
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          results?: Array<{
            id: number;
            name: string;
            admin1?: string;
            country?: string;
            country_code?: string;
          }>;
        };
        const cityMatches: Array<LocationOption & { score: number }> = (
          data.results || []
        ).map((r) => {
          const parts = [r.name, r.admin1, r.country].filter(Boolean);
          const display =
            r.country && r.name !== r.country
              ? `${r.name}, ${r.country}`
              : parts.join(", ");
          return {
            id: `city-${r.id}`,
            label: display,
            countryCode: r.country_code || null,
            isCountry: false,
            badge: r.country ? `City • ${r.country}` : "City",
            score: fuzzyScore(r.name, q),
          };
        });

        const merged = [...countryMatches, ...cityMatches]
          .sort((a, b) => b.score - a.score)
          .slice(0, 9);
        setOptions(merged);
        setActiveIndex(0);
      } catch {
        // Keep local country matches on network error
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [value, allowCountries]);

  function chooseOption(opt: LocationOption) {
    onChangeText(opt.label);
    onSelect({
      label: opt.label,
      countryCode: opt.countryCode,
      isCountry: opt.isCountry,
    });
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || options.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      chooseOption(options[activeIndex] || options[0]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1 block text-xs font-medium text-slate-600">
        {label}
      </label>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-violet-600" />
        <input
          type="text"
          required
          value={value}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChangeText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
        />
      </div>

      {open && (options.length > 0 || loading) && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          {options.map((opt, idx) => (
            <button
              key={opt.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                chooseOption(opt);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                idx === activeIndex
                  ? "bg-violet-50 text-violet-900"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="flex items-center gap-2 truncate">
                {opt.flag ? (
                  <span>{opt.flag}</span>
                ) : (
                  <Globe className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                )}
                <span className="truncate font-medium">{opt.label}</span>
              </span>
              <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                {opt.badge}
              </span>
            </button>
          ))}
          {loading && (
            <p className="px-2.5 py-1.5 text-[11px] text-slate-500">
              Searching global cities...
            </p>
          )}
        </div>
      )}
    </div>
  );
}
