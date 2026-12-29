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

interface BootstrapCachePayload {
  keys: UserProviderKeyRecord[];
  subscription: ProviderSubscriptionInfo | null;
  voicesByProvider: Record<ProviderId, CatalogVoice[]>;
  favoritesByProvider: Record<ProviderId, FavoriteVoiceRecord[]>;
  seriesList: SeriesRecord[];
  glossaryRules: GlossaryRuleRecord[];
  recentProjects: ProjectRecord[];
  recentProjectsTotal: number;
  cachedAt: number;
}

interface VoxStudioContextValue {
  userEmail: string;
  userId: string;
  bootstrapped: boolean;
  keys: UserProviderKeyRecord[];
  subscription: ProviderSubscriptionInfo | null;
  subscriptionLoading: boolean;
  voices: CatalogVoice[];
  voicesByProvider: Record<ProviderId, CatalogVoice[]>;
  voicesLoading: boolean;
  hasApiKey: boolean;
  hasKeyForProvider: (provider: ProviderId) => boolean;
  favorites: FavoriteVoiceRecord[];
  favoritesByProvider: Record<ProviderId, FavoriteVoiceRecord[]>;
  seriesList: SeriesRecord[];
  seriesLoading: boolean;
  glossaryRules: GlossaryRuleRecord[];
  glossaryLoading: boolean;
  recentProjects: ProjectRecord[];
  recentProjectsTotal: number;
  recentProjectsLoading: boolean;
  activePlayer: ActivePlayerState;
  studioLoadRequest: StudioLoadRequest | null;
  historyRefreshNonce: number;
  refreshKeysAndQuota: (provider?: ProviderId) => Promise<void>;
  refreshVoices: (force?: boolean, provider?: ProviderId) => Promise<void>;
  refreshSeries: () => Promise<void>;
  refreshGlossary: () => Promise<void>;
  refreshRecentProjects: () => Promise<void>;
  prependProjectToHistory: (project: ProjectRecord) => void;
  patchCachedProject: (projectId: string, patch: Partial<ProjectRecord>) => void;
  removeCachedProject: (projectId: string) => void;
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
  const cacheKey = `voxstudio_swr_v1_${userId}`;

  const [bootstrapped, setBootstrapped] = useState(false);
  const [keys, setKeys] = useState<UserProviderKeyRecord[]>([]);
  const [subscription, setSubscription] = useState<ProviderSubscriptionInfo | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(true);

  const [voicesByProvider, setVoicesByProvider] = useState<Record<ProviderId, CatalogVoice[]>>({
    elevenlabs: [],
    gemini: [],
    openai: [],
  });
  const [favoritesByProvider, setFavoritesByProvider] = useState<
    Record<ProviderId, FavoriteVoiceRecord[]>
  >({
    elevenlabs: [],
    gemini: [],
    openai: [],
  });
  const [voicesLoading, setVoicesLoading] = useState(false);
  const loadedProvidersRef = useRef<Set<ProviderId>>(new Set());

  const [seriesList, setSeriesList] = useState<SeriesRecord[]>([]);
  const [seriesLoading, setSeriesLoading] = useState(true);

  const [glossaryRules, setGlossaryRules] = useState<GlossaryRuleRecord[]>([]);
  const [glossaryLoading, setGlossaryLoading] = useState(true);

  const [recentProjects, setRecentProjects] = useState<ProjectRecord[]>([]);
  const [recentProjectsTotal, setRecentProjectsTotal] = useState(0);
  const [recentProjectsLoading, setRecentProjectsLoading] = useState(true);

  const [activePlayer, setActivePlayer] = useState<ActivePlayerState>({
    project: null,
    autoPlayNonce: 0,
  });
  const [studioLoadRequest, setStudioLoadRequest] = useState<StudioLoadRequest | null>(null);
  const [historyRefreshNonce, setHistoryRefreshNonce] = useState(0);

  const hasKeyForProvider = useCallback(
    (provider: ProviderId) => keys.some((k) => k.provider === provider),
    [keys]
  );

  // 1. Hydrate instan 0ms dari sessionStorage (Stale-While-Revalidate)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<BootstrapCachePayload>;
      if (parsed.keys) setKeys(parsed.keys);
      if (parsed.subscription !== undefined) {
        setSubscription(parsed.subscription);
        setSubscriptionLoading(false);
      }
      if (parsed.voicesByProvider) {
        setVoicesByProvider(parsed.voicesByProvider);
        if (parsed.voicesByProvider.elevenlabs?.length) loadedProvidersRef.current.add('elevenlabs');
        if (parsed.voicesByProvider.gemini?.length) loadedProvidersRef.current.add('gemini');
      }
      if (parsed.favoritesByProvider) setFavoritesByProvider(parsed.favoritesByProvider);
      if (parsed.seriesList) {
        setSeriesList(parsed.seriesList);
        setSeriesLoading(false);
      }
      if (parsed.glossaryRules) {
        setGlossaryRules(parsed.glossaryRules);
        setGlossaryLoading(false);
      }
      if (parsed.recentProjects) {
        setRecentProjects(parsed.recentProjects);
        setRecentProjectsTotal(parsed.recentProjectsTotal ?? parsed.recentProjects.length);
        setRecentProjectsLoading(false);
      }
      setBootstrapped(true);
    } catch {
      // ignore corrupted session cache
    }
  }, [cacheKey]);

  // 2. Mirror otomatis state terkini ke sessionStorage agar reload / pindah menu selalu 0ms
  useEffect(() => {
    if (!bootstrapped) return;
    try {
      const payload: BootstrapCachePayload = {
        keys,
        subscription,
        voicesByProvider,
        favoritesByProvider,
        seriesList,
        glossaryRules,
        recentProjects,
        recentProjectsTotal,
        cachedAt: Date.now(),
      };
      sessionStorage.setItem(cacheKey, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    bootstrapped,
    cacheKey,
    keys,
    subscription,
    voicesByProvider,
    favoritesByProvider,
    seriesList,
    glossaryRules,
    recentProjects,
    recentProjectsTotal,
  ]);

  const refreshVoices = useCallback(
    async (force = false, provider: ProviderId = 'elevenlabs') => {
      if (loadedProvidersRef.current.has(provider) && !force) return;
      setVoicesLoading(true);
      try {
        const res = await fetch(`/api/voices?provider=${encodeURIComponent(provider)}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as {
          voices?: CatalogVoice[];
          favorites?: FavoriteVoiceRecord[];
        };
        setVoicesByProvider((prev) => ({
          ...prev,
          [provider]: data.voices ?? [],
        }));
        if (data.favorites) {
          setFavoritesByProvider((prev) => ({
            ...prev,
            [provider]: data.favorites ?? [],
          }));
        }
        if (data.voices && data.voices.length > 0) {
          loadedProvidersRef.current.add(provider);
        }
      } catch {
        // ignore
      } finally {
        setVoicesLoading(false);
      }
    },
    []
  );

  const refreshKeysAndQuota = useCallback(async (provider: ProviderId = 'elevenlabs') => {
    try {
      const keysRes = await fetch('/api/keys', { cache: 'no-store' });
      if (keysRes.ok) {
        const keysData = (await keysRes.json()) as { keys: UserProviderKeyRecord[] };
        const fetchedKeys = keysData.keys ?? [];
        setKeys(fetchedKeys);

        const hasEleven = fetchedKeys.some((k) => k.provider === 'elevenlabs');
        if (hasEleven && (provider === 'elevenlabs' || hasEleven)) {
          const testRes = await fetch('/api/keys/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider: 'elevenlabs' }),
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
      // silent
    } finally {
      setSubscriptionLoading(false);
    }
  }, []);

  const refreshSeries = useCallback(async () => {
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

  const refreshRecentProjects = useCallback(async () => {
    try {
      const res = await fetch('/api/projects?limit=15&offset=0', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { projects: ProjectRecord[]; total: number };
        setRecentProjects(data.projects ?? []);
        setRecentProjectsTotal(data.total ?? 0);
      }
    } finally {
      setRecentProjectsLoading(false);
    }
  }, []);

  // 3. Single-Trip /api/bootstrap untuk revalidasi cepat seluruh data dalam 1 roundtrip!
  useEffect(() => {
    let active = true;
    async function runBootstrap() {
      try {
        const res = await fetch('/api/bootstrap', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          keys: UserProviderKeyRecord[];
          favorites: FavoriteVoiceRecord[];
          series: SeriesRecord[];
          glossary: GlossaryRuleRecord[];
          geminiVoices: CatalogVoice[];
          recentProjects: ProjectRecord[];
          recentProjectsTotal: number;
        };

        const groupedFavs: Record<ProviderId, FavoriteVoiceRecord[]> = {
          elevenlabs: [],
          gemini: [],
          openai: [],
        };
        for (const fav of data.favorites ?? []) {
          if (groupedFavs[fav.provider]) {
            groupedFavs[fav.provider].push(fav);
          }
        }

        setKeys(data.keys ?? []);
        setFavoritesByProvider(groupedFavs);
        setSeriesList(data.series ?? []);
        setGlossaryRules(data.glossary ?? []);
        setRecentProjects(data.recentProjects ?? []);
        setRecentProjectsTotal(data.recentProjectsTotal ?? 0);
        setVoicesByProvider((prev) => ({
          ...prev,
          gemini: data.geminiVoices ?? prev.gemini,
        }));
        loadedProvidersRef.current.add('gemini');
        setSeriesLoading(false);
        setGlossaryLoading(false);
        setRecentProjectsLoading(false);
        setBootstrapped(true);

        // Muat katalog & kuota ElevenLabs di latar belakang hanya jika API key ElevenLabs ada
        const hasEleven = (data.keys ?? []).some((k) => k.provider === 'elevenlabs');
        if (hasEleven) {
          void Promise.all([
            refreshVoices(false, 'elevenlabs'),
            (async () => {
              try {
                const testRes = await fetch('/api/keys/test', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ provider: 'elevenlabs' }),
                });
                if (testRes.ok && active) {
                  const testData = (await testRes.json()) as {
                    subscription?: ProviderSubscriptionInfo;
                  };
                  setSubscription(testData.subscription ?? null);
                }
              } finally {
                if (active) setSubscriptionLoading(false);
              }
            })(),
          ]);
        } else {
          setSubscription(null);
          setSubscriptionLoading(false);
        }
      } catch {
        if (active) {
          setSeriesLoading(false);
          setGlossaryLoading(false);
          setRecentProjectsLoading(false);
          setSubscriptionLoading(false);
        }
      }
    }
    void runBootstrap();
    return () => {
      active = false;
    };
  }, [refreshVoices]);

  const prependProjectToHistory = useCallback((project: ProjectRecord) => {
    setRecentProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)].slice(0, 20));
    setRecentProjectsTotal((t) => t + 1);
  }, []);

  const patchCachedProject = useCallback((projectId: string, patch: Partial<ProjectRecord>) => {
    setRecentProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, ...patch } : p))
    );
  }, []);

  const removeCachedProject = useCallback((projectId: string) => {
    setRecentProjects((prev) => prev.filter((p) => p.id !== projectId));
    setRecentProjectsTotal((t) => Math.max(0, t - 1));
  }, []);

  // Optimistic UI toggle suara favorit per provider
  const toggleFavoriteVoice = useCallback(
    async (voice: CatalogVoice) => {
      const provider = voice.provider;
      const currentList = favoritesByProvider[provider] ?? [];
      const existing = currentList.find((f) => f.voice_id === voice.voice_id);
      const prevFavorites = currentList;

      if (existing) {
        setFavoritesByProvider((prev) => ({
          ...prev,
          [provider]: (prev[provider] ?? []).filter((f) => f.voice_id !== voice.voice_id),
        }));
        try {
          const res = await fetch(
            `/api/favorites?provider=${encodeURIComponent(
              provider
            )}&voice_id=${encodeURIComponent(voice.voice_id)}`,
            { method: 'DELETE' }
          );
          if (!res.ok) throw new Error('Gagal menghapus favorit.');
        } catch {
          setFavoritesByProvider((prev) => ({ ...prev, [provider]: prevFavorites }));
          showToast({ type: 'error', title: 'Gagal menghapus suara favorit' });
        }
      } else {
        const optimistic: FavoriteVoiceRecord = {
          id: `temp-${Date.now()}`,
          user_id: userId,
          provider,
          voice_id: voice.voice_id,
          voice_name: voice.name,
          preview_url: voice.preview_url,
          labels_json: voice.labels,
          created_at: new Date().toISOString(),
        };
        setFavoritesByProvider((prev) => ({
          ...prev,
          [provider]: [optimistic, ...(prev[provider] ?? [])],
        }));
        try {
          const res = await fetch('/api/favorites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider,
              voice_id: voice.voice_id,
              voice_name: voice.name,
              preview_url: voice.preview_url,
              labels_json: voice.labels,
            }),
          });
          if (!res.ok) throw new Error('Gagal menyimpan favorit.');
          const data = (await res.json()) as { favorite: FavoriteVoiceRecord };
          setFavoritesByProvider((prev) => ({
            ...prev,
            [provider]: (prev[provider] ?? []).map((f) =>
              f.id === optimistic.id ? data.favorite : f
            ),
          }));
        } catch {
          setFavoritesByProvider((prev) => ({ ...prev, [provider]: prevFavorites }));
          showToast({ type: 'error', title: 'Gagal menyimpan suara favorit' });
        }
      }
    },
    [favoritesByProvider, userId, showToast]
  );

  const playProject = useCallback(async (project: ProjectRecord, autoPlay = true) => {
    // Tampilkan instan di player dulu agar 0ms responsif, lalu lengkapi segmen jika perlu
    setActivePlayer((prev) => ({
      project,
      autoPlayNonce: autoPlay ? prev.autoPlayNonce + 1 : prev.autoPlayNonce,
    }));

    if (!project.segments || !project.signed_audio_url) {
      try {
        const res = await fetch(`/api/projects/${project.id}`, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { project: ProjectRecord };
          setActivePlayer((prev) => ({
            project: data.project,
            autoPlayNonce:
              !project.signed_audio_url && autoPlay
                ? prev.autoPlayNonce + 1
                : prev.autoPlayNonce,
          }));
        }
      } catch {
        // ignore
      }
    }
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
        bootstrapped,
        keys,
        subscription,
        subscriptionLoading,
        voices: voicesByProvider.elevenlabs,
        voicesByProvider,
        voicesLoading,
        hasApiKey: hasKeyForProvider('elevenlabs'),
        hasKeyForProvider,
        favorites: favoritesByProvider.elevenlabs,
        favoritesByProvider,
        seriesList,
        seriesLoading,
        glossaryRules,
        glossaryLoading,
        recentProjects,
        recentProjectsTotal,
        recentProjectsLoading,
        activePlayer,
        studioLoadRequest,
        historyRefreshNonce,
        refreshKeysAndQuota,
        refreshVoices,
        refreshSeries,
        refreshGlossary,
        refreshRecentProjects,
        prependProjectToHistory,
        patchCachedProject,
        removeCachedProject,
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
