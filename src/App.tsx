import { useCallback, useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import { PinLockScreen } from './components/PinLockScreen';
import { PublicSurpriseViewer } from './components/PublicSurpriseViewer';
import { SurpriseDashboard } from './components/SurpriseDashboard';
import {
  fetchMusicLibrary,
  fetchMySurprises,
  fetchPinStatus,
  fetchPublicSurprise,
  fetchStudioSettings,
  lockDashboardSession,
  type PinSessionAuth,
} from './lib/api';
import type { MusicTrack, PinStatus, StudioSettings, Surprise } from './types';

function getBasePath(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base.slice(0, -1) : base;
}

function readInitialSlugFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const querySlug = params.get('surprise');
  if (querySlug) return querySlug.trim();

  const basePath = getBasePath();
  let pathname = window.location.pathname;
  if (basePath && pathname.startsWith(basePath)) {
    pathname = pathname.slice(basePath.length) || '/';
  }

  const match = /^\/s\/([^/]+)$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [pinStatus, setPinStatus] = useState<PinStatus | null>(null);
  const [session, setSession] = useState<PinSessionAuth | null>(null);

  const [surprises, setSurprises] = useState<Surprise[]>([]);
  const [musicTracks, setMusicTracks] = useState<MusicTrack[]>([]);
  const [settings, setSettings] = useState<StudioSettings>({
    studio_name: 'Private Keepsake Studio',
    default_display_style: 'romantic_gallery',
    enable_floating_hearts: true,
    session_ttl_minutes: 120,
  });

  const [publicSlug, setPublicSlug] = useState<string | null>(() => readInitialSlugFromUrl());
  const [publicSurprise, setPublicSurprise] = useState<Surprise | null>(null);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [loadingPublic, setLoadingPublic] = useState(false);

  const loadProtectedDashboardData = useCallback(async (activeSession: PinSessionAuth) => {
    const [loadedSurprises, loadedMusic, loadedSettings] = await Promise.all([
      fetchMySurprises(activeSession),
      fetchMusicLibrary(activeSession),
      fetchStudioSettings(activeSession),
    ]);
    setSurprises(loadedSurprises);
    setMusicTracks(loadedMusic);
    setSettings(loadedSettings);
  }, []);

  const openPublicSurprise = useCallback(async (slug: string, pushHistory = true) => {
    const cleaned = slug.trim();
    if (!cleaned) return;

    setPublicSlug(cleaned);
    setLoadingPublic(true);
    setPublicError(null);

    if (pushHistory) {
      const url = new URL(window.location.href);
      url.searchParams.set('surprise', cleaned);
      window.history.pushState({}, '', url.toString());
    }

    try {
      const data = await fetchPublicSurprise(cleaned);
      setPublicSurprise(data);
    } catch (err) {
      setPublicSurprise(null);
      setPublicError(
        err instanceof Error ? err.message : 'This love surprise could not be found.'
      );
    } finally {
      setLoadingPublic(false);
    }
  }, []);

  useEffect(() => {
    fetchPinStatus()
      .then((status) => setPinStatus(status))
      .catch(() => {
        setPinStatus({
          configured: true,
          unlocked: false,
          pinLength: 4,
          envManaged: false,
        });
      });

    const initialSlug = readInitialSlugFromUrl();
    if (initialSlug) {
      void openPublicSurprise(initialSlug, false);
    }
  }, [openPublicSurprise]);

  useEffect(() => {
    const onPopState = () => {
      const slug = readInitialSlugFromUrl();
      if (slug) {
        void openPublicSurprise(slug, false);
      } else {
        setPublicSlug(null);
        setPublicSurprise(null);
        setPublicError(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [openPublicSurprise]);

  // Automatically enforce session expiration timer in memory
  useEffect(() => {
    if (!session) return;
    const expiresMs = Date.parse(session.expiresAt);
    if (!Number.isFinite(expiresMs)) return;
    const remaining = expiresMs - Date.now();
    if (remaining <= 0) {
      setSession(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setSession(null);
      void fetchPinStatus().then(setPinStatus).catch(() => {});
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [session]);

  const handleUnlocked = async (newSession: PinSessionAuth) => {
    setSession(newSession);
    setPinStatus((prev) => ({
      configured: true,
      unlocked: true,
      pinLength: newSession.pinLength,
      envManaged: prev?.envManaged ?? false,
      expiresAt: newSession.expiresAt,
    }));
    try {
      await loadProtectedDashboardData(newSession);
    } catch {
      setSession(null);
    }
  };

  const handleLockDashboard = async () => {
    if (session) {
      await lockDashboardSession(session);
    }
    setSession(null);
    setSurprises([]);
    const refreshed = await fetchPinStatus().catch(() => null);
    if (refreshed) {
      setPinStatus(refreshed);
    }
  };

  const handleSessionExpired = () => {
    setSession(null);
    setSurprises([]);
    void fetchPinStatus().then(setPinStatus).catch(() => {});
  };

  const exitPublicViewer = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('surprise');
    const basePath = getBasePath();
    const relativePath =
      basePath && url.pathname.startsWith(basePath)
        ? url.pathname.slice(basePath.length) || '/'
        : url.pathname;
    if (relativePath.startsWith('/s/')) {
      url.pathname = import.meta.env.BASE_URL || '/';
    }
    window.history.pushState({}, '', url.toString());
    setPublicSlug(null);
    setPublicSurprise(null);
    setPublicError(null);
  };

  // 1. Public Surprise links remain accessible without the owner's private PIN
  if (publicSlug) {
    if (loadingPublic) {
      return (
        <div className="min-h-screen bg-[#faf8f6] flex flex-col items-center justify-center px-4 text-center space-y-3">
          <Heart className="w-7 h-7 text-[#c81e4a] animate-pulse" />
          <p className="text-sm text-[#5e5257]">Unsealing your Love Surprise...</p>
        </div>
      );
    }

    if (publicError || !publicSurprise) {
      return (
        <div className="min-h-screen bg-[#faf8f6] flex flex-col items-center justify-center px-4 text-center space-y-5">
          <h1 className="font-display text-3xl font-medium text-[#191416]">
            Surprise Unavailable
          </h1>
          <p className="text-sm text-[#5e5257] max-w-md">
            {publicError || 'This love surprise is private or the link is no longer active.'}
          </p>
          <button
            type="button"
            onClick={exitPublicViewer}
            className="px-5 py-2.5 rounded-lg bg-[#191416] text-white text-xs font-medium cursor-pointer"
          >
            Return to Surprise Code
          </button>
        </div>
      );
    }

    return (
      <PublicSurpriseViewer
        surprise={publicSurprise}
        onBackHome={exitPublicViewer}
        backLabel={session ? 'Back to Dashboard' : 'Back to Lock Screen'}
      />
    );
  }

  // 2. Loading initial PIN status
  if (!pinStatus) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0e0517] via-[#1f0b33] to-[#34114c] flex items-center justify-center text-white/80 text-sm">
        Loading Surprise Code...
      </div>
    );
  }

  // 3. Private Creator PIN Lock Screen (when not unlocked)
  if (!session) {
    return (
      <PinLockScreen
        pinStatus={pinStatus}
        onUnlocked={(unlockedSession) => void handleUnlocked(unlockedSession)}
        onOpenPublicSlug={(slug) => void openPublicSurprise(slug)}
      />
    );
  }

  // 4. Unlocked Private Surprise Code Dashboard
  return (
    <SurpriseDashboard
      session={session}
      pinStatus={pinStatus}
      surprises={surprises}
      musicTracks={musicTracks}
      settings={settings}
      onSessionRotated={(rotated) => setSession(rotated)}
      onSessionExpired={handleSessionExpired}
      onLockDashboard={() => void handleLockDashboard()}
      onSurprisesChanged={setSurprises}
      onMusicTracksChanged={setMusicTracks}
      onSettingsChanged={setSettings}
      onOpenPublicLink={(slug) => void openPublicSurprise(slug)}
    />
  );
}
