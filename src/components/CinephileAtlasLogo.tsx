interface CinephileAtlasLogoProps {
  size?: number;
  showWordmark?: boolean;
  compactWordmark?: boolean;
}

export function CinephileAtlasLogo({
  size = 28,
  showWordmark = true,
  compactWordmark = false,
}: CinephileAtlasLogoProps) {
  return (
    <div className="inline-flex items-center gap-2 shrink-0 select-none">
      {/* Crimson map pin whose head doubles as a cinema film reel & globe aperture */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient
            id="cinephileatlas-pin-grad"
            x1="8"
            y1="2"
            x2="32"
            y2="40"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#EF4444" />
            <stop offset="100%" stopColor="#B91C1C" />
          </linearGradient>
        </defs>

        {/* Map pin silhouette */}
        <path
          d="M20 2C11.163 2 4 9.163 4 18c0 10.65 13.72 22.85 15.27 24.19a1.12 1.12 0 0 0 1.46 0C22.28 40.85 36 28.65 36 18 36 9.163 28.837 2 20 2Z"
          fill="url(#cinephileatlas-pin-grad)"
        />

        {/* Subtle globe meridian / film aperture ring */}
        <circle
          cx="20"
          cy="17.5"
          r="10.5"
          stroke="#FFFFFF"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />

        {/* Film reel sprocket holes around central aperture */}
        <circle cx="20" cy="10.2" r="1.75" fill="#FFFFFF" />
        <circle cx="26.3" cy="13.9" r="1.75" fill="#FFFFFF" />
        <circle cx="26.3" cy="21.1" r="1.75" fill="#FFFFFF" />
        <circle cx="20" cy="24.8" r="1.75" fill="#FFFFFF" />
        <circle cx="13.7" cy="21.1" r="1.75" fill="#FFFFFF" />
        <circle cx="13.7" cy="13.9" r="1.75" fill="#FFFFFF" />

        {/* Central cinema lens / globe hub */}
        <circle cx="20" cy="17.5" r="3.4" fill="#FFFFFF" />
        <circle cx="20" cy="17.5" r="1.4" fill="#B91C1C" />
      </svg>

      {showWordmark && (
        <span
          className={`font-extrabold tracking-[-0.03em] leading-none text-slate-900 whitespace-nowrap ${
            compactWordmark ? 'hidden sm:inline text-[13px] md:text-sm' : 'text-[15px]'
          }`}
        >
          <span>Cinephile</span>
          <span className="text-red-600">Atlas</span>
        </span>
      )}
    </div>
  );
}
