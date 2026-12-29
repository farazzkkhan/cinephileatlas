import { memo } from 'react';

interface AtlasScoutLogoProps {
  size?: number;
  active?: boolean;
  className?: string;
}

export const AtlasScoutLogo = memo(function AtlasScoutLogo({
  size = 18,
  active = false,
  className = '',
}: AtlasScoutLogoProps) {
  const accentEye = active ? '#09090B' : '#FBBF24';
  const bodyFill = active ? '#FDE68A' : '#18181B';
  const strokeColor = active ? '#09090B' : '#E4E4E7';
  const antennaGlow = active ? '#E11D48' : '#F59E0B';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Antenna + Glowing Cinema Beacon */}
      <line
        x1="12"
        y1="2.8"
        x2="12"
        y2="6"
        stroke={strokeColor}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="12" cy="2.5" r="1.5" fill={antennaGlow} />

      {/* Side Ear Sensors */}
      <rect x="2.2" y="10.2" width="2" height="4.8" rx="1" fill={antennaGlow} />
      <rect x="19.8" y="10.2" width="2" height="4.8" rx="1" fill={antennaGlow} />

      {/* Robot Head Shell */}
      <rect
        x="4.2"
        y="6.2"
        width="15.6"
        height="13.2"
        rx="4"
        fill={bodyFill}
        stroke={strokeColor}
        strokeWidth="1.75"
      />

      {/* Visor Display */}
      <rect
        x="6.4"
        y="8.6"
        width="11.2"
        height="5.4"
        rx="2"
        fill={active ? '#FEF3C7' : '#09090B'}
        stroke={active ? '#09090B' : '#3F3F46'}
        strokeWidth="1"
      />

      {/* Robot Eyes */}
      <circle cx="9.6" cy="11.3" r="1.35" fill={accentEye} />
      <circle cx="14.4" cy="11.3" r="1.35" fill={accentEye} />

      {/* Friendly Speaker / Smile Bar */}
      <path
        d="M9 16.4h6"
        stroke={active ? '#09090B' : '#38BDF8'}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
});
