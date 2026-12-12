import { memo, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, MapPin, Sparkles } from 'lucide-react';
import { useAuth, type UserProfile } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { AvatarPicker } from './CinemaAvatar';

interface UsernameOnboardingModalProps {
  onCompleted: () => Promise<void>;
}

const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;

export const UsernameOnboardingModal = memo(function UsernameOnboardingModal({
  onCompleted,
}: UsernameOnboardingModalProps) {
  const { user, profile, updateProfileState } = useAuth();
  const [usernameInput, setUsernameInput] = useState('');
  const [homeCity, setHomeCity] = useState('');
  const [chosenAvatarUrl, setChosenAvatarUrl] = useState<string | null>(null);
  const [availability, setAvailability] = useState<
    'idle' | 'invalid' | 'checking' | 'available' | 'taken'
  >('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const shouldShow = Boolean(user && profile && !profile.username);
  const normalizedUsername = usernameInput.trim().toLowerCase();

  useEffect(() => {
    if (profile?.avatar_url && !chosenAvatarUrl) {
      setChosenAvatarUrl(profile.avatar_url);
    }
  }, [profile?.avatar_url, chosenAvatarUrl]);

  useEffect(() => {
    if (!shouldShow) return;
    setErrorMsg(null);

    if (!normalizedUsername) {
      setAvailability('idle');
      return;
    }

    if (!USERNAME_REGEX.test(normalizedUsername)) {
      setAvailability('invalid');
      return;
    }

    setAvailability('checking');
    const timer = window.setTimeout(async () => {
      if (!supabase) return;
      const { data, error } = await supabase
        .from('profiles')
        .select('id')
        .ilike('username', normalizedUsername)
        .maybeSingle();

      if (error) {
        setAvailability('available');
        return;
      }

      if (data && data.id !== user?.id) {
        setAvailability('taken');
      } else {
        setAvailability('available');
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [shouldShow, normalizedUsername, user?.id]);

  if (!shouldShow) return null;

  const googlePhotoUrl =
    (typeof user?.user_metadata?.avatar_url === 'string' && user.user_metadata.avatar_url) ||
    (typeof user?.user_metadata?.picture === 'string' && user.user_metadata.picture) ||
    null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;

    if (!USERNAME_REGEX.test(normalizedUsername)) {
      setErrorMsg('Username must be 3–20 lowercase letters, numbers, or underscores.');
      return;
    }

    if (availability === 'taken') {
      setErrorMsg(`@${normalizedUsername} is already taken. Try another one.`);
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    try {
      const finalAvatar = chosenAvatarUrl ?? profile?.avatar_url ?? googlePhotoUrl ?? null;

      const { data: savedProfile, error } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            username: normalizedUsername,
            home_city: homeCity.trim() || null,
            display_name:
              profile?.display_name ||
              (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
              (typeof user.user_metadata?.name === 'string' && user.user_metadata.name) ||
              'Cinephile Explorer',
            avatar_url: finalAvatar,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        )
        .select()
        .single();

      if (error || !savedProfile?.username) {
        if (error?.code === '23505') {
          setAvailability('taken');
          setErrorMsg(`@${normalizedUsername} is already taken. Please choose another.`);
        } else {
          setErrorMsg(
            error?.message || 'Could not verify saved username. Please try again.'
          );
        }
        return;
      }

      updateProfileState(savedProfile as UserProfile);
      void onCompleted();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not save your username right now. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 pointer-events-auto">
      <div className="w-full max-w-md bg-zinc-950/95 text-zinc-100 rounded-3xl shadow-2xl border border-white/15 max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 pt-6 pb-4 bg-gradient-to-br from-rose-950/60 via-zinc-900 to-zinc-950 border-b border-white/10">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 text-[11px] font-bold mb-2.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Welcome to CinephileAtlas</span>
          </div>
          <h2 className="text-xl font-bold text-white">Claim Your @username</h2>
          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
            Pick your handle and cinema avatar to sync your Film Passport, compete on
            leaderboards, and compare maps with friends.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto atlas-scroll p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-zinc-200 mb-1.5">
              Username *
            </label>
            <div className="flex items-center rounded-xl border border-white/15 focus-within:border-amber-400 bg-zinc-900 overflow-hidden">
              <span className="pl-3.5 pr-1 text-sm font-bold text-zinc-400 select-none">@</span>
              <input
                type="text"
                autoFocus
                maxLength={20}
                value={usernameInput}
                onChange={(e) =>
                  setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                }
                placeholder="cinema_scout"
                className="flex-1 py-2.5 pr-3 text-sm bg-transparent text-white placeholder:text-zinc-500 focus:outline-none select-text"
              />
              <span className="pr-3 shrink-0">
                {availability === 'checking' && (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                )}
                {availability === 'available' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
                {(availability === 'taken' || availability === 'invalid') && (
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                )}
              </span>
            </div>
            <div className="mt-1.5 text-[11px]">
              {availability === 'invalid' && (
                <span className="text-rose-400 font-medium">
                  Use 3–20 lowercase letters, numbers, or underscores.
                </span>
              )}
              {availability === 'taken' && (
                <span className="text-rose-400 font-medium">
                  @{normalizedUsername} is already taken.
                </span>
              )}
              {availability === 'available' && (
                <span className="text-emerald-400 font-semibold">
                  @{normalizedUsername} is available!
                </span>
              )}
              {(availability === 'idle' || availability === 'checking') && (
                <span className="text-zinc-500">
                  3–20 characters · lowercase letters, numbers, underscores
                </span>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-200 mb-1.5">
              Home City <span className="text-zinc-500 font-normal">(Optional)</span>
            </label>
            <div className="flex items-center rounded-xl border border-white/15 focus-within:border-amber-400 bg-zinc-900 px-3 gap-2">
              <MapPin className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={homeCity}
                onChange={(e) => setHomeCity(e.target.value)}
                placeholder="e.g. London, New Delhi, New York"
                className="flex-1 py-2.5 text-sm bg-transparent text-white placeholder:text-zinc-500 focus:outline-none select-text"
              />
            </div>
          </div>

          <AvatarPicker
            selectedAvatarUrl={chosenAvatarUrl ?? googlePhotoUrl}
            googlePhotoUrl={googlePhotoUrl}
            onSelect={(val) => setChosenAvatarUrl(val)}
          />

          <button
            type="submit"
            disabled={isSaving || availability === 'taken' || availability === 'invalid'}
            className="w-full min-h-[46px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-colors"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSaving ? 'Saving & Syncing Passport…' : 'Claim @username & Continue'}</span>
          </button>
        </form>
      </div>
    </div>
  );
});
