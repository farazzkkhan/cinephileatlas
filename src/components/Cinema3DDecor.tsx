import { memo, useCallback, useState, type ReactNode } from 'react';

interface TiltCard3DProps {
  children: ReactNode;
  className?: string;
}

/**
 * Mouse-reactive 3D perspective card (max +/-6deg) with moving glass sheen.
 * Automatically stays flat when prefers-reduced-motion: reduce is active.
 */
export const TiltCard3D = memo(function TiltCard3D({
  children,
  className = '',
}: TiltCard3DProps) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    if (e.pointerType === 'touch') return;

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    const ry = (px - 0.5) * 12; // max +/-6 deg
    const rx = (0.5 - py) * 12; // max +/-6 deg

    setTilt({
      rx: Number(rx.toFixed(2)),
      ry: Number(ry.toFixed(2)),
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    });
  }, []);

  const handlePointerLeave = useCallback(() => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  }, []);

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        perspective: '1000px',
      }}
      className={className}
    >
      <div
        style={{
          transformStyle: 'preserve-3d',
          transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: tilt.active
            ? 'transform 90ms ease-out'
            : 'transform 350ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative w-full h-full"
      >
        {children}

        {/* Moving specular glass sheen */}
        <div
          aria-hidden="true"
          style={{
            opacity: tilt.active ? 0.22 : 0,
            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.65), transparent 55%)`,
          }}
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200"
        />
      </div>
    </div>
  );
});

/**
 * Four lightweight CSS 3D floating cinema props rendered around the Daily Challenge modal.
 * Hidden on narrow <640px mobile screens so they never crowd map or text.
 */
export const Cinema3DModalProps = memo(function Cinema3DModalProps() {
  return (
    <div
      aria-hidden="true"
      className="hidden sm:block fixed inset-0 pointer-events-none overflow-hidden z-0"
    >
      {/* 1. Top-Left: 3D Clapperboard */}
      <div className="animate-float-clapper absolute top-[9%] left-[4%] lg:left-[10%] w-24 h-24 drop-shadow-[0_20px_28px_rgba(0,0,0,0.65)]">
        <svg viewBox="0 0 96 96" className="w-full h-full">
          <defs>
            <linearGradient id="clap-body" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#27272a" />
              <stop offset="100%" stopColor="#09090b" />
            </linearGradient>
          </defs>
          {/* Clapper slate */}
          <rect
            x="12"
            y="34"
            width="72"
            height="48"
            rx="8"
            fill="url(#clap-body)"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="2"
          />
          {/* Hinged top bar */}
          <g transform="rotate(-14 14 34)">
            <rect
              x="12"
              y="18"
              width="72"
              height="16"
              rx="4"
              fill="#18181b"
              stroke="rgba(255,255,255,0.25)"
              strokeWidth="1.8"
            />
            <path d="M22 18l8 16h10l-8-16H22Z" fill="#E11D48" />
            <path d="M44 18l8 16h10l-8-16H44Z" fill="#F4F4F5" />
            <path d="M66 18l8 16h10l-8-16H66Z" fill="#E11D48" />
          </g>
          <path d="M22 49h52M22 61h36M22 71h22" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" strokeLinecap="round" />
          {/* Gloss highlight */}
          <path d="M16 38h64" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>

      {/* 2. Top-Right: 3D Golden Film Reel */}
      <div className="animate-float-reel absolute top-[10%] right-[4%] lg:right-[10%] w-24 h-24 drop-shadow-[0_20px_28px_rgba(245,158,11,0.3)]">
        <svg viewBox="0 0 96 96" className="w-full h-full">
          <defs>
            <linearGradient id="gold-reel" x1="0" y1="0" x2="96" y2="96" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="45%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <g className="animate-spin-reel">
            <circle cx="48" cy="48" r="36" fill="url(#gold-reel)" stroke="#FEF3C7" strokeWidth="2" />
            <circle cx="48" cy="24" r="7" fill="#18181B" />
            <circle cx="69" cy="36" r="7" fill="#18181B" />
            <circle cx="69" cy="60" r="7" fill="#18181B" />
            <circle cx="48" cy="72" r="7" fill="#18181B" />
            <circle cx="27" cy="60" r="7" fill="#18181B" />
            <circle cx="27" cy="36" r="7" fill="#18181B" />
            <circle cx="48" cy="48" r="8" fill="#FFFBEB" stroke="#92400E" strokeWidth="2" />
          </g>
        </svg>
      </div>

      {/* 3. Bottom-Left: 3D Perforated Cinema Ticket */}
      <div className="animate-float-ticket absolute bottom-[12%] left-[4%] lg:left-[11%] w-28 h-20 drop-shadow-[0_20px_28px_rgba(225,29,72,0.35)]">
        <svg viewBox="0 0 112 72" className="w-full h-full">
          <defs>
            <linearGradient id="ticket-grad" x1="0" y1="0" x2="112" y2="72" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
          </defs>
          <path
            d="M12 10h88a4 4 0 0 1 4 4v14a8 8 0 0 0 0 16v14a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V44a8 8 0 0 0 0-16V14a4 4 0 0 1 4-4Z"
            fill="url(#ticket-grad)"
            stroke="#FDE68A"
            strokeWidth="2"
          />
          <line x1="78" y1="14" x2="78" y2="58" stroke="#FDE68A" strokeDasharray="4 4" strokeWidth="1.5" />
          <rect x="18" y="20" width="50" height="32" rx="4" fill="rgba(9,9,11,0.35)" stroke="rgba(253,230,138,0.4)" />
          <text x="43" y="39" textAnchor="middle" fill="#FEF3C7" fontFamily="Outfit, sans-serif" fontSize="11" fontWeight="800">
            ADMIT
          </text>
          <circle cx="91" cy="36" r="5" fill="#FBBF24" />
        </svg>
      </div>

      {/* 4. Bottom-Right: 3D Glossy Crimson Map Pin */}
      <div className="animate-float-clapper absolute bottom-[11%] right-[5%] lg:right-[11%] w-22 h-24 drop-shadow-[0_22px_28px_rgba(225,29,72,0.45)]">
        <svg viewBox="0 0 88 96" className="w-full h-full">
          <defs>
            <linearGradient id="pin-3d" x1="18" y1="8" x2="70" y2="86" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="50%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#881337" />
            </linearGradient>
          </defs>
          <ellipse cx="44" cy="88" rx="18" ry="4" fill="rgba(0,0,0,0.45)" />
          <path
            d="M44 8C25.22 8 10 23.22 10 42c0 22.8 34 44 34 44s34-21.2 34-44C78 23.22 62.78 8 44 8Z"
            fill="url(#pin-3d)"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="2"
          />
          <circle cx="44" cy="40" r="14" fill="#FFFFFF" />
          <circle cx="44" cy="40" r="6" fill="#E11D48" />
          <path d="M22 28c4-9 12-14 21-15" stroke="rgba(255,255,255,0.55)" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
      </div>
    </div>
  );
});

export const CoinBurst3D = memo(function CoinBurst3D({ xpEarned }: { xpEarned: number }) {
  return (
    <div className="animate-coin-burst inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 text-zinc-950 font-mono text-xs font-extrabold shadow-[0_6px_22px_rgba(245,158,11,0.55)] border border-amber-100">
      <span className="w-4 h-4 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-[10px] font-black">
        ★
      </span>
      <span>+{xpEarned} XP</span>
    </div>
  );
});
