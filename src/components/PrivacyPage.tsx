import { memo, useEffect } from 'react';
import { ArrowLeft, Database, Eye, Lock, Mail, ShieldCheck, Trash2 } from 'lucide-react';
import { CinephileAtlasLogo } from './CinephileAtlasLogo';

interface PrivacyPageProps {
  isOpen: boolean;
  onClose: () => void;
}

const SUPPORT_EMAIL =
  import.meta.env.VITE_SUPPORT_EMAIL?.trim() || 'farazzcodes@gmail.com';

export const PrivacyPage = memo(function PrivacyPage({ isOpen, onClose }: PrivacyPageProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const hasConfiguredEmail = SUPPORT_EMAIL.includes('@');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="CinephileAtlas Privacy Policy"
      className="fixed inset-0 z-50 bg-zinc-950/94 backdrop-blur-2xl text-zinc-100 overflow-y-auto overflow-x-hidden atlas-scroll pointer-events-auto"
    >
      {/* Sticky Minimal Top Navigation */}
      <header
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
        className="sticky top-0 z-10 bg-zinc-950/85 backdrop-blur-xl border-b border-white/10"
      >
        <div className="max-w-2xl mx-auto px-5 h-14 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3.5 rounded-full bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Map</span>
          </button>

          <CinephileAtlasLogo size={22} showWordmark={true} compactWordmark={true} />

          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-zinc-400">
            /privacy
          </span>
        </div>
      </header>

      {/* Editorial Privacy Content */}
      <main
        style={{ paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))' }}
        className="max-w-2xl mx-auto px-5 py-10 space-y-6"
      >
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-400/30 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Privacy Policy</span>
          </div>
          <h1 className="font-[family-name:var(--font-editorial)] text-2xl sm:text-3xl font-bold text-white tracking-tight">
            CinephileAtlas Privacy Policy
          </h1>
          <p className="text-xs font-mono text-zinc-400">Last updated: December 23, 2026</p>
          <p className="text-sm text-zinc-300 leading-relaxed pt-1">
            CinephileAtlas (<span className="text-white font-medium">cinephileatlas.com</span>) is a
            free, interactive global map for exploring real-life movie, TV show, anime, and video
            game filming and inspiration locations. You can browse the globe, search titles, and use
            the map without creating an account. This policy explains what information is collected
            when you sign in or contribute, and how you remain in full control of your data.
          </p>
        </div>

        {/* 1. Google User Data Accessed */}
        <section className="rounded-2xl bg-zinc-900/75 border border-white/10 p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Eye className="w-4 h-4 text-amber-400 shrink-0" />
            <span>1. Google User Data Accessed</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            When you voluntarily choose <strong className="text-white">Sign in with Google</strong>,
            CinephileAtlas requests only basic identity scopes (
            <code className="font-mono text-amber-300">openid</code>,{' '}
            <code className="font-mono text-amber-300">email</code>, and{' '}
            <code className="font-mono text-amber-300">profile</code>). Through Google Sign-In, we
            access:
          </p>
          <ul className="list-disc list-inside text-xs sm:text-sm text-zinc-300 space-y-1.5 pl-1">
            <li>
              <strong className="text-white">Email address</strong> (used for account authentication
              and account recovery/deletion requests)
            </li>
            <li>
              <strong className="text-white">Display name</strong> (used to initialize your Explorer
              profile)
            </li>
            <li>
              <strong className="text-white">Profile avatar URL</strong> (optional profile photo,
              which you may replace anytime with an illustrated CinephileAtlas avatar)
            </li>
          </ul>
        </section>

        {/* 2. How Data Is Used */}
        <section className="rounded-2xl bg-zinc-900/75 border border-white/10 p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>2. How Data Is Used</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Your Google account details are used strictly to authenticate you, create and maintain
            your CinephileAtlas account and cloud-synced Explorer Passport, credit your community
            location submissions, and display your chosen handle (<span className="font-mono text-zinc-200">@username</span>),
            avatar, rank, badges, and logged filming spots on your public profile page at{' '}
            <span className="font-mono text-zinc-200">/u/:username</span>.
          </p>
        </section>

        {/* 3. App & User-Generated Data */}
        <section className="rounded-2xl bg-zinc-900/75 border border-white/10 p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-400 shrink-0" />
            <span>3. App &amp; User-Generated Data</span>
          </h2>
          <ul className="list-disc list-inside text-xs sm:text-sm text-zinc-300 space-y-1.5 pl-1 leading-relaxed">
            <li>
              <strong className="text-white">Explorer Profile &amp; Passport:</strong> Your chosen{' '}
              <span className="font-mono">@username</span>, optional home city, visited and
              bucket-list location entries, XP/ranks, Daily Challenge attempts, friend connections,
              and earned badges.
            </li>
            <li>
              <strong className="text-white">Community Submissions &amp; Photos:</strong> Filming
              locations you submit, scene notes, uploaded proof/recreation photos stored in Supabase
              Storage, and pin inaccuracy reports you file.
            </li>
            <li>
              <strong className="text-white">Optional One-Time GPS Check:</strong> When you tap{' '}
              <em>Filmed Near Me</em> or <em>Verify Here (GPS)</em>, your browser requests a single
              on-demand location reading to calculate distance to nearby pins or verify a 250-meter
              visit stamp. CinephileAtlas never performs continuous or background location tracking.
            </li>
            <li>
              <strong className="text-white">Browser Storage (<code className="font-mono">localStorage</code>):</strong>{' '}
              Used locally on your device for guest passport progress, UI preferences, and temporary
              poster/metadata caches to keep the map fast.
            </li>
          </ul>
        </section>

        {/* 4. Data Storage, Sharing & Prohibitions */}
        <section className="rounded-2xl bg-zinc-900/75 border border-white/10 p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-rose-400 shrink-0" />
            <span>4. Data Storage, Sharing &amp; Prohibitions</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            All traffic between your browser and our services is encrypted over HTTPS, and database
            records are protected by Supabase Row Level Security (RLS) policies so only you can
            modify your private account actions.
          </p>
          <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed font-medium">
            CinephileAtlas does not sell user data, does not share Google user data with
            advertisers or data brokers, and does not use Google user data to train AI models.
          </p>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Data is processed only by core infrastructure providers strictly required to operate the
            site: <strong className="text-white">Supabase</strong> (authentication, PostgreSQL
            database, and image storage), <strong className="text-white">Vercel</strong> (hosting
            and API proxy routes), <strong className="text-white">Google Maps</strong> (interactive
            map tiles and Street View), and <strong className="text-white">TMDB / OMDb</strong>{' '}
            (title posters, ratings, and metadata lookup where enabled).
          </p>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            CinephileAtlas also uses <strong className="text-white">Vercel Web Analytics</strong> for
            cookieless, anonymized aggregate traffic metrics (page views, referrers, country, and
            device type), with visitor sessions automatically discarded after 24 hours.
          </p>
        </section>

        {/* 5. Data Retention, Revocation & Deletion */}
        <section className="rounded-2xl bg-zinc-900/75 border border-white/10 p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-amber-400 shrink-0" />
            <span>5. Data Retention, Revocation &amp; Deletion</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            We retain your account and Passport data while your account remains active. You remain in
            control at all times:
          </p>
          <ul className="list-disc list-inside text-xs sm:text-sm text-zinc-300 space-y-1.5 pl-1 leading-relaxed">
            <li>
              <strong className="text-white">Revoke Google Access:</strong> You can revoke
              CinephileAtlas&apos;s access anytime from your{' '}
              <a
                href="https://myaccount.google.com/permissions"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-300 hover:text-amber-200 underline underline-offset-2 break-all"
              >
                Google Account third-party permissions
              </a>
              .
            </li>
            <li>
              <strong className="text-white">Delete Your Account &amp; Data:</strong> You can delete
              your own community pins directly from the map drawer, or request full deletion of your
              account, profile, Passport entries, and uploaded media anytime by emailing{' '}
              {hasConfiguredEmail ? (
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
                    'CinephileAtlas Account Deletion Request'
                  )}`}
                  className="text-amber-300 hover:text-amber-200 underline underline-offset-2 break-all font-mono"
                >
                  {SUPPORT_EMAIL}
                </a>
              ) : (
                <span className="font-mono text-amber-300 break-all">{SUPPORT_EMAIL}</span>
              )}
              .
            </li>
          </ul>
        </section>

        {/* 6. Contact */}
        <section className="rounded-2xl bg-zinc-900/75 border border-white/10 p-5 space-y-2">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Mail className="w-4 h-4 text-rose-400 shrink-0" />
            <span>6. Contact</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            For privacy questions, takedown requests, or data deletion inquiries, contact:{' '}
            {hasConfiguredEmail ? (
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-amber-300 hover:text-amber-200 underline underline-offset-2 break-all font-mono"
              >
                {SUPPORT_EMAIL}
              </a>
            ) : (
              <span className="font-mono text-amber-300 break-all">{SUPPORT_EMAIL}</span>
            )}
          </p>
        </section>

        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-6 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to CinephileAtlas Map</span>
          </button>
        </div>
      </main>
    </div>
  );
});
