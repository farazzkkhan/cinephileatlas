import { memo, useState } from 'react';
import {
  CINEMA_AVATARS,
  parseCinemaAvatarId,
  toCinemaAvatarValue,
  type AvatarAlignment,
} from '../data/cinemaAvatars';
import { Check, Sparkles } from 'lucide-react';

interface CinemaAvatarProps {
  avatarUrl?: string | null;
  username?: string | null;
  size?: number;
  className?: string;
}

function AvatarPortraitSvg({ id }: { id: string }) {
  const spec = CINEMA_AVATARS.find((a) => a.id === id) ?? CINEMA_AVATARS[0];
  const gradId = `av-grad-${spec.id}`;

  return (
    <svg viewBox="0 0 64 64" className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={spec.bgGradient[0]} />
          <stop offset="100%" stopColor={spec.bgGradient[1]} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="32" fill={`url(#${gradId})`} />

      {id === 'web-slinger' && (
        <>
          <path d="M32 10c11 0 18 9 18 22 0 11-8 20-18 20S14 43 14 32c0-13 7-22 18-22Z" fill="#EF4444" stroke="#7F1D1D" strokeWidth="1.5" />
          <path d="M32 10v42M14 32h36M19 19l26 26M45 19L19 45" stroke="#450A0A" strokeOpacity="0.45" strokeWidth="1" />
          <path d="M18 26c4 1 10 4 11 9-5 1-10-2-11-9Z" fill="#FFFFFF" stroke="#09090B" strokeWidth="1.8" />
          <path d="M46 26c-4 1-10 4-11 9 5 1 10-2 11-9Z" fill="#FFFFFF" stroke="#09090B" strokeWidth="1.8" />
        </>
      )}

      {id === 'dark-knight' && (
        <>
          <path d="M17 12l4 10h22l4-10 2 22c0 11-8 19-17 19s-17-8-17-19l2-22Z" fill="#18181B" stroke="#52525B" strokeWidth="1.4" />
          <path d="M22 39h20l-2 10c-4 3-12 3-16 0l-2-10Z" fill="#E4E4E7" />
          <path d="M20 31l8 2-8 2v-4ZM44 31l-8 2 8 2v-4Z" fill="#FFFFFF" />
        </>
      )}

      {id === 'chosen-wizard' && (
        <>
          <circle cx="32" cy="34" r="15" fill="#FDE68A" />
          <path d="M16 29c1-12 10-17 17-17 9 0 15 6 15 17-4-4-11-6-17-6s-10 2-15 6Z" fill="#27272A" />
          <path d="M34 19l-3 5 3 1-2 4" stroke="#F59E0B" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <circle cx="25" cy="34" r="5" fill="none" stroke="#18181B" strokeWidth="2" />
          <circle cx="39" cy="34" r="5" fill="none" stroke="#18181B" strokeWidth="2" />
          <path d="M30 34h4" stroke="#18181B" strokeWidth="2" />
          <path d="M18 49l14-4 14 4v9H18v-9Z" fill="#B91C1C" />
          <path d="M26 47l4 11M34 47l4 11" stroke="#F59E0B" strokeWidth="2.5" />
        </>
      )}

      {id === 'space-smuggler' && (
        <>
          <path d="M18 50l4-6h20l4 6v10H18V50Z" fill="#18181B" />
          <path d="M26 44h12v14H26V44Z" fill="#E4E4E7" />
          <circle cx="32" cy="30" r="13" fill="#FED7AA" />
          <path d="M19 27c1-10 8-15 15-15 7 0 12 6 12 14-5-3-10-4-16-4-4 0-8 2-11 5Z" fill="#78350F" />
          <circle cx="27" cy="30" r="1.6" fill="#18181B" />
          <circle cx="37" cy="30" r="1.6" fill="#18181B" />
          <path d="M28 36c3 2 6 1 9-1" stroke="#7C2D12" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </>
      )}

      {id === 'time-traveler' && (
        <>
          <path d="M16 49c3-4 9-6 16-6s13 2 16 6v11H16V49Z" fill="#DC2626" />
          <circle cx="32" cy="30" r="13" fill="#FDBA74" />
          <path d="M19 25c2-9 9-14 15-13 6 1 11 5 11 13-5-3-16-4-26 0Z" fill="#451A03" />
          <rect x="20" y="26" width="24" height="7" rx="3" fill="#0EA5E9" stroke="#E0F2FE" strokeWidth="1.4" />
          <path d="M22 29h20" stroke="#BAE6FD" strokeWidth="1.2" />
        </>
      )}

      {id === 'mecha-pilot' && (
        <>
          <path d="M16 48l16-5 16 5v12H16V48Z" fill="#E4E4E7" />
          <path d="M24 46l8 12 8-12" fill="none" stroke="#EF4444" strokeWidth="2.5" />
          <circle cx="32" cy="30" r="13" fill="#FFEDD5" />
          <path d="M19 28c1-10 7-15 13-15s12 5 13 15c-4-5-9-7-13-7s-9 2-13 7Z" fill="#1E293B" />
          <circle cx="20" cy="24" r="3.5" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="1.2" />
          <circle cx="44" cy="24" r="3.5" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="1.2" />
          <circle cx="27" cy="31" r="1.7" fill="#0F172A" />
          <circle cx="37" cy="31" r="1.7" fill="#0F172A" />
        </>
      )}

      {id === 'relic-hunter' && (
        <>
          <path d="M18 48l14-4 14 4v12H18V48Z" fill="#78350F" />
          <circle cx="32" cy="32" r="12.5" fill="#FDBA74" />
          <ellipse cx="32" cy="23" rx="20" ry="4" fill="#451A03" />
          <path d="M21 22l3-10h16l3 10H21Z" fill="#78350F" stroke="#451A03" strokeWidth="1.4" />
          <path d="M22 21h20" stroke="#1C1917" strokeWidth="2.5" />
          <circle cx="27" cy="31" r="1.6" fill="#1C1917" />
          <circle cx="37" cy="31" r="1.6" fill="#1C1917" />
          <path d="M27 38c3 1.5 7 1.5 10 0" stroke="#7C2D12" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </>
      )}

      {id === 'cyber-awakened' && (
        <>
          <path d="M16 46l8-4h16l8 4v14H16V46Z" fill="#09090B" />
          <circle cx="32" cy="30" r="12.5" fill="#FED7AA" />
          <path d="M20 26c1-8 7-13 12-13 6 0 11 5 12 13-5-4-19-4-24 0Z" fill="#18181B" />
          <rect x="20" y="27" width="10" height="5" rx="2" fill="#09090B" stroke="#22C55E" strokeWidth="1" />
          <rect x="34" y="27" width="10" height="5" rx="2" fill="#09090B" stroke="#22C55E" strokeWidth="1" />
          <path d="M30 29h4" stroke="#09090B" strokeWidth="2" />
        </>
      )}

      {id === 'sith-lord' && (
        <>
          <path d="M14 54l6-14h24l6 14H14Z" fill="#09090B" />
          <path d="M32 10c10 0 16 7 17 18l4 13H11l4-13c1-11 7-18 17-18Z" fill="#18181B" stroke="#3F3F46" strokeWidth="1.4" />
          <path d="M21 28l9 2-7 3-2-5ZM43 28l-9 2 7 3 2-5Z" fill="#EF4444" />
          <path d="M26 37l6-4 6 4v7H26v-7Z" fill="#27272A" stroke="#52525B" strokeWidth="1" />
          <path d="M28 40h8M29 43h6" stroke="#71717A" strokeWidth="1.4" />
          <path d="M51 14v36" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}

      {id === 'chaos-clown' && (
        <>
          <path d="M17 48l15-4 15 4v12H17V48Z" fill="#991B1B" />
          <circle cx="32" cy="31" r="13" fill="#F4F4F5" />
          <path d="M17 26c0-10 8-15 15-15s15 5 15 15c-4-4-9-5-15-5s-11 1-15 5Z" fill="#16A34A" />
          <path d="M23 26l3-3 3 3-3 3-3-3ZM35 26l3-3 3 3-3 3-3-3Z" fill="#2563EB" />
          <circle cx="26" cy="27" r="1.5" fill="#09090B" />
          <circle cx="38" cy="27" r="1.5" fill="#09090B" />
          <circle cx="32" cy="32" r="2.2" fill="#DC2626" />
          <path d="M23 36c3 5 15 5 18 0" stroke="#DC2626" strokeWidth="2.8" fill="none" strokeLinecap="round" />
        </>
      )}

      {id === 'infinity-titan' && (
        <>
          <path d="M15 50l17-5 17 5v10H15V50Z" fill="#D97706" />
          <path d="M19 20c0-6 6-9 13-9s13 3 13 9v18c0 8-6 12-13 12s-13-4-13-12V20Z" fill="#9333EA" />
          <path d="M18 19l5-7h18l5 7-4 5H22l-4-5Z" fill="#F59E0B" />
          <circle cx="32" cy="17" r="2.4" fill="#38BDF8" />
          <path d="M23 28h6M35 28h6" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M28 41v6M32 41v7M36 41v6" stroke="#581C87" strokeWidth="1.4" />
        </>
      )}

      {id === 'synth-hunter' && (
        <>
          <path d="M16 49l16-4 16 4v11H16V49Z" fill="#18181B" />
          <circle cx="32" cy="30" r="13" fill="#FDBA74" />
          <path d="M32 17c7 0 13 6 13 13s-6 13-13 13V17Z" fill="#A1A1AA" />
          <path d="M19 23c2-7 8-10 13-10s11 3 13 10H19Z" fill="#27272A" />
          <circle cx="26" cy="30" r="1.7" fill="#09090B" />
          <circle cx="38" cy="30" r="3" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1" />
        </>
      )}

      {id === 'noir-mastermind' && (
        <>
          <path d="M16 48l16-5 16 5v12H16V48Z" fill="#09090B" />
          <circle cx="32" cy="31" r="12" fill="#E2E8F0" />
          <ellipse cx="32" cy="23" rx="20" ry="3.8" fill="#09090B" />
          <path d="M21 22l3-9h16l3 9H21Z" fill="#18181B" />
          <path d="M20 26h24v7H20v-7Z" fill="#09090B" fillOpacity="0.65" />
          <circle cx="38" cy="29" r="3.2" fill="none" stroke="#F59E0B" strokeWidth="1.6" />
        </>
      )}

      {id === 'crimson-vampire' && (
        <>
          <path d="M12 42l20 16 20-16v18H12V42Z" fill="#9F1239" stroke="#4C0519" strokeWidth="1.5" />
          <circle cx="32" cy="30" r="12" fill="#F4F4F5" />
          <path d="M20 26c0-9 6-14 12-14s12 5 12 14c-4-4-8-5-12-2-4-3-8-2-12 2Z" fill="#09090B" />
          <circle cx="27" cy="29" r="2" fill="#E11D48" />
          <circle cx="37" cy="29" r="2" fill="#E11D48" />
          <path d="M27 36h10l-1.5 4-1.5-4h-4l-1.5 4L27 36Z" fill="#FFFFFF" stroke="#09090B" strokeWidth="1" />
        </>
      )}

      {id === 'bio-xenomorph' && (
        <>
          <path d="M19 48l13-5 13 5v12H19V48Z" fill="#09090B" />
          <path d="M21 28c0-11 5-18 11-18s11 7 11 18c0 10-5 17-11 17s-11-7-11-17Z" fill="#18181B" stroke="#84CC16" strokeWidth="1.4" />
          <path d="M24 20c5-3 11-3 16 0M23 26c6-2 12-2 18 0" stroke="#3F3F46" strokeWidth="1.5" fill="none" />
          <path d="M26 37h12l-2 5h-8l-2-5Z" fill="#D4D4D8" />
        </>
      )}

      {id === 'mad-alchemist' && (
        <>
          <path d="M16 49l16-4 16 4v11H16V49Z" fill="#1E293B" />
          <circle cx="32" cy="31" r="12.5" fill="#FDE68A" />
          <path d="M19 25c2-8 8-12 13-12s11 4 13 12H19Z" fill="#78350F" />
          <circle cx="26" cy="29" r="5" fill="#2DD4BF" stroke="#B45309" strokeWidth="2" />
          <circle cx="38" cy="29" r="5" fill="#2DD4BF" stroke="#B45309" strokeWidth="2" />
          <path d="M31 29h2" stroke="#B45309" strokeWidth="2" />
          <path d="M27 38c3 2 7 2 10 0" stroke="#0F172A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export const CinemaAvatar = memo(function CinemaAvatar({
  avatarUrl,
  username,
  size = 36,
  className = '',
}: CinemaAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const cinemaId = parseCinemaAvatarId(avatarUrl);
  const initials = (username ?? 'CA').slice(0, 2).toUpperCase();

  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 border border-white/20 bg-zinc-800 ${className}`}
    >
      {cinemaId ? (
        <AvatarPortraitSvg id={cinemaId} />
      ) : avatarUrl && !imgFailed ? (
        <img
          src={avatarUrl}
          alt={username ?? 'Avatar'}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="text-[11px] font-bold text-zinc-100">{initials}</span>
      )}
    </span>
  );
});

interface AvatarPickerProps {
  selectedAvatarUrl: string | null;
  googlePhotoUrl?: string | null;
  onSelect: (avatarValue: string | null) => void;
  isSaving?: boolean;
}

export const AvatarPicker = memo(function AvatarPicker({
  selectedAvatarUrl,
  googlePhotoUrl,
  onSelect,
  isSaving = false,
}: AvatarPickerProps) {
  const [tab, setTab] = useState<AvatarAlignment>('hero');
  const activeCinemaId = parseCinemaAvatarId(selectedAvatarUrl);
  const filtered = CINEMA_AVATARS.filter((a) => a.alignment === tab);

  return (
    <div className="rounded-2xl border border-white/10 bg-zinc-900/90 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>Choose Your Cinema Avatar</span>
        </span>
        {googlePhotoUrl && (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => onSelect(googlePhotoUrl)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
              selectedAvatarUrl === googlePhotoUrl
                ? 'bg-amber-500 text-zinc-950 border-amber-400'
                : 'bg-zinc-800 text-zinc-300 border-white/10 hover:bg-zinc-700'
            }`}
          >
            Use Google Photo
          </button>
        )}
      </div>

      {/* Heroes / Villains Tabs */}
      <div className="grid grid-cols-2 rounded-xl bg-zinc-950 p-1 border border-white/10">
        <button
          type="button"
          onClick={() => setTab('hero')}
          className={`min-h-[34px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            tab === 'hero' ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Heroes (8)
        </button>
        <button
          type="button"
          onClick={() => setTab('villain')}
          className={`min-h-[34px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            tab === 'villain' ? 'bg-purple-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Villains (8)
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {filtered.map((avatar) => {
          const isSelected = activeCinemaId === avatar.id;
          return (
            <button
              key={avatar.id}
              type="button"
              disabled={isSaving}
              onClick={() => onSelect(toCinemaAvatarValue(avatar.id))}
              title={avatar.name}
              className={`relative p-1.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center gap-1 ${
                isSelected
                  ? 'bg-amber-500/20 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                  : 'bg-zinc-950/60 border-white/10 hover:border-white/25'
              }`}
            >
              <CinemaAvatar avatarUrl={toCinemaAvatarValue(avatar.id)} size={42} />
              <span className="text-[9px] font-semibold text-zinc-200 leading-tight line-clamp-1 w-full">
                {avatar.name.replace(/^The\s+/i, '')}
              </span>
              {isSelected && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
});
