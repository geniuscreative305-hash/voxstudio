'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  CatalogVoice,
  FavoriteVoiceRecord,
  GlossaryRuleRecord,
  ProjectRecord,
  ProviderId,
  ProviderSubscriptionInfo,
  SeriesRecord,
  UserProviderKeyRecord,
} from '@/types/database';
import { useToast } from '@/components/ui/ToastProvider';

interface ActivePlayerState {
  project: ProjectRecord | null;
  autoPlayNonce: number;
}

interface StudioLoadRequest {
  project: ProjectRecord;
  nonce: number;
}

interface VoxStudioContextValue {
  userEmail: string;
  userId: string;
  keys: UserProviderKeyRecord[];
  subscription: ProviderSubscriptionInfo | null;
  subscriptionLoading: boolean;
  voices: CatalogVoice[];
  voicesLoading: boolean;
  hasApiKey: boolean;
  favorites: FavoriteVoiceRecord[];
  seriesList: SeriesRecord[];
  seriesLoading: boolean;
  glossaryRules: GlossaryRuleRecord[];
  glossaryLoading: boolean;
  activePlayer: ActivePlayerState;
  studioLoadRequest: StudioLoadRequest | null;
  historyRefreshNonce: number;
  refreshKeysAndQuota: (provider?: ProviderId) => Promise<void>;
  refreshVoices: (force?: boolean) => Promise<void>;
  refreshSeries: () => Promise<void>;
  refreshGlossary: () => Promise<void>;
  toggleFavoriteVoice: (voice: CatalogVoice) => Promise<void>;
  setSeriesList: React.Dispatch<React.SetStateAction<SeriesRecord[]>>;
  setGlossaryRules: React.Dispatch<React.SetStateAction<GlossaryRuleRecord[]>>;
  playProject: (project: ProjectRecord, autoPlay?: boolean) => Promise<void>;
  updateActiveProjectMeta: (patch: Partial<ProjectRecord>) => void;
  requestLoadProjectInStudio: (project: ProjectRecord) => void;
  bumpHistoryRefresh: () => void;
}

const VoxStudioContext = createContext<VoxStudioContextValue | null>(null);

export function VoxStudioProvider({
  userId,
  userEmail,
  children,
}: {
  userId: string;
  userEmail: string;
  children: React.ReactNode;
}) {
  const { showToast } = useToast();

  const [keys, setKeys] = useState<UserProviderKeyRecord[]>([]);
  const [subscription, setSubscription] = useState<ProviderSubscriptionInfo | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(true);

  const [voices, setVoices] = useState<CatalogVoice[]>([]);
  const [voicesLoading, setVoicesLoading] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [favorites, setFavorites] = useState<FavoriteVoiceRecord[]>([]);
  const voicesLoadedRef = useRef(false);

  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [seriesLoading, setSeriesLoading] = useState(true);

  const [glossaryRules, setGlossaryRules] = useState<GlossaryRuleRecord[]>([]);
  const [glossaryLoading, setGlossaryLoading] = useState(true);

  const [activePlayer, setActivePlayer] = useState<ActivePlayerState>({
    project: null,
    autoPlayNonce: 0,
  });
  const [studioLoadRequest, setStudioLoadRequest] = useState<StudioLoadRequest | null>(null);
  const [historyRefreshNonce, setHistoryRefreshNonce] = useState(0);

  const refreshKeysAndQuota = useCallback(async (provider: ProviderId = 'elevenlabs') => {
    setSubscriptionLoading(true);
    try {
      const keysRes = await fetch('/api/keys', { cache: 'no-store' });
      if (keysRes.ok) {
        const keysData = (await keysRes.json()) as { keys: UserProviderKeyRecord[] };
        setKeys(keysData.keys ?? []);
        const hasKey = (keysData.keys ?? []).some((k) => k.provider === provider);
        setHasApiKey(hasKey);

        if (hasKey) {
          const testRes = await fetch('/api/keys/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider }),
          });
          if (testRes.ok) {
            const testData = (await testRes.json()) as {
              subscription?: ProviderSubscriptionInfo;
            };
            setSubscription(testData.subscription ?? null);
          } else {
            setSubscription(null);
          }
        } else {
          setSubscription(null);
        }
      }
    } catch {
      // silent background check
    } finally {
      setSubscriptionLoading(false);
    }
  }, []);

  const refreshVoices = useCallback(async (force = false) => {
    if (voicesLoadedRef.current && !force) return;
    setVoicesLoading(true);
    try {
      const res = await fetch('/api/voices?provider=elevenlabs', { cache: 'no-store' });
      const data = (await res.json()) as {
        voices?: CatalogVoice[];
        favorites?: FavoriteVoiceRecord[];
        hasApiKey?: boolean;
      };
      setVoices(data.voices ?? []);
      setFavorites(data.favorites ?? []);
      setHasApiKey(Boolean(data.hasApiKey));
      if (data.voices && data.voices.length > 0) {
        voicesLoadedRef.current = true;
      }
    } catch {
      // ignore
    } finally {
      setVoicesLoading(false);
    }
  }, []);

  const refreshSeries = useCallback(async () => {
    setSeriesLoading(true);
    try {
      const res = await fetch('/api/series', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { series: SeriesRecord[] };
        setSeriesList(data.series ?? []);
      }
    } finally {
      setSeriesLoading(false);
    }
  }, []);

  const refreshGlossary = useCallback(async () => {
    setGlossaryLoading(true);
    try {
      const res = await fetch('/api/glossary', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { rules: GlossaryRuleRecord[] };
        setGlossaryRules(data.rules ?? []);
      }
    } finally {
      setGlossaryLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([
      refreshKeysAndQuota('elevenlabs'),
      refreshVoices(false),
      refreshSeries(),
      refreshGlossary(),
    ]);
  }, [refreshKeysAndQuota, refreshVoices, refreshSeries, refreshGlossary]);

  // Optimistic UI toggle suara favorit
  const toggleFavoriteVoice = useCallback(
    async (voice: CatalogVoice) => {
      const existing = favorites.find(
        (f) => f.provider === voice.provider && f.voice_id === voice.voice_id
      );
      const prevFavorites = favorites;

      if (existing) {
        setFavorites((prev) =>
          prev.filter(
            (f) => !(f.provider === voice.provider && f.voice_id === voice.voice_id)
          )
        );
        try {
          const res = await fetch(
            `/api/favorites?provider=${encodeURIComponent(
              voice.provider
            )}&voice_id=${encodeURIComponent(voice.voice_id)}`,
            { method: 'DELETE' }
          );
          if (!res.ok) throw new Error('Gagal menghapus favorit.');
        } catch {
          setFavorites(prevFavorites);
          showToast({ type: 'error', title: 'Gagal menghapus suara favorit' });
        }
      } else {
        const optimistic: FavoriteVoiceRecord = {
          id: `temp-${Date.now()}`,
          user_id: userId,
          provider: voice.provider,
          voice_id: voice.voice_id,
          voice_name: voice.name,
          preview_url: voice.preview_url,
          labels_json: voice.labels,
          created_at: new Date().toISOString(),
        };
        setFavorites((prev) => [optimistic, ...prev]);
        try {
          const res = await fetch('/api/favorites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: voice.provider,
              voice_id: voice.voice_id,
              voice_name: voice.name,
              preview_url: voice.preview_url,
              labels_json: voice.labels,
            }),
          });
          if (!res.ok) throw new Error('Gagal menyimpan favorit.');
          const data = (await res.json()) as { favorite: FavoriteVoiceRecord };
          setFavorites((prev) =>
            prev.map((f) => (f.id === optimistic.id ? data.favorite : f))
          );
        } catch {
          setFavorites(prevFavorites);
          showToast({ type: 'error', title: 'Gagal menyimpan suara favorit' });
        }
      }
    },
    [favorites, userId, showToast]
  );

  const playProject = useCallback(async (project: ProjectRecord, autoPlay = true) => {
    // Jika belum memiliki segmen lengkap atau signed_audio_url, ambil detail terbaru dari server
    if (!project.segments || !project.signed_audio_url) {
      try {
        const res = await fetch(`/api/projects/${project.id}`, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { project: ProjectRecord };
          setActivePlayer((prev) => ({
            project: data.project,
            autoPlayNonce: autoPlay ? prev.autoPlayNonce + 1 : prev.autoPlayNonce,
          }));
          return;
        }
      } catch {
        // fallback ke objek proyek yang ada
      }
    }

    setActivePlayer((prev) => ({
      project,
      autoPlayNonce: autoPlay ? prev.autoPlayNonce + 1 : prev.autoPlayNonce,
    }));
  }, []);

  const updateActiveProjectMeta = useCallback((patch: Partial<ProjectRecord>) => {
    setActivePlayer((prev) => {
      if (!prev.project) return prev;
      return {
        ...prev,
        project: { ...prev.project, ...patch },
      };
    });
  }, []);

  const requestLoadProjectInStudio = useCallback((project: ProjectRecord) => {
    setStudioLoadRequest({ project, nonce: Date.now() });
  }, []);

  const bumpHistoryRefresh = useCallback(() => {
    setHistoryRefreshNonce((n) => n + 1);
  }, []);

  return (
    <VoxStudioContext.Provider
      value={{
        userEmail,
        userId,
        keys,
        subscription,
        subscriptionLoading,
        voices,
        voicesLoading,
        hasApiKey,
        favorites,
        seriesList,
        seriesLoading,
        glossaryRules,
        glossaryLoading,
        activePlayer,
        studioLoadRequest,
        historyRefreshNonce,
        refreshKeysAndQuota,
        refreshVoices,
        refreshSeries,
        refreshGlossary,
        toggleFavoriteVoice,
        setSeriesList,
        setGlossaryRules,
        playProject,
        updateActiveProjectMeta,
        requestLoadProjectInStudio,
        bumpHistoryRefresh,
      }}
    >
      {children}
    </VoxStudioContext.Provider>
  );
}

export function useVoxStudio() {
  const ctx = useContext(VoxStudioContext);
  if (!ctx) {
    throw new Error('useVoxStudio harus dipakai di dalam VoxStudioProvider.');
  }
  return ctx;
}
