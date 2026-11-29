interface TripPlusLogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}

export function TripPlusLogo({
  size = 36,
  showWordmark = true,
  subtitle,
}: TripPlusLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_6px_14px_rgba(124,58,237,0.28)]"
        aria-label="Trip+ Logo"
      >
        <defs>
          <linearGradient
            id="tripPlusBgGrad"
            x1="4"
            y1="4"
            x2="60"
            y2="60"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="52%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#4F46E5" />
          </linearGradient>
          <linearGradient
            id="tripPlusPlusGrad"
            x1="18"
            y1="18"
            x2="46"
            y2="46"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#EDE9FE" />
          </linearGradient>
        </defs>

        {/* Squircle container */}
        <rect width="64" height="64" rx="18" fill="url(#tripPlusBgGrad)" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="16.5"
          stroke="rgba(255,255,255,0.24)"
          strokeWidth="1.5"
        />

        {/* Subtle orbital travel arc */}
        <circle
          cx="32"
          cy="32"
          r="21"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="2"
          strokeDasharray="6 6"
        />

        {/* Distinctive 4-point compass-sparkle "+" emblem */}
        <path
          d="M32 13L36.2 27.8L51 32L36.2 36.2L32 51L27.8 36.2L13 32L27.8 27.8L32 13Z"
          fill="url(#tripPlusPlusGrad)"
        />

        {/* Center waypoint dot */}
        <circle cx="32" cy="32" r="3.6" fill="#7C3AED" />
        <circle cx="32" cy="32" r="1.6" fill="#FFFFFF" />
      </svg>

      {showWordmark && (
        <div>
          <span className="inline-flex items-center text-lg font-semibold tracking-tight text-slate-900">
            Trip
            <span className="ml-0.5 inline-flex h-[19px] w-[19px] items-center justify-center rounded-md bg-gradient-to-br from-violet-500 to-indigo-600 text-[13px] font-bold leading-none text-white shadow-xs">
              +
            </span>
          </span>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
      )}
    </div>
  );
}
