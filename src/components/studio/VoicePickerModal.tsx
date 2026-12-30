'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Lock, Pause, Play, RefreshCw, Search, ShieldCheck, Star, X } from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { isVoiceBlockedOnFreeApi } from '@/lib/tts/catalog';
import {
  DEFAULT_VOICE_SETTINGS,
  type CatalogVoice,
  type ProviderId,
} from '@/types/database';

interface VoicePickerModalProps {
  open: boolean;
  provider?: ProviderId;
  title?: string;
  selectedVoiceId?: string;
  onSelect: (voice: CatalogVoice) => void;
  onClose: () => void;
}

export function VoicePickerModal({
  open,
  provider = 'elevenlabs',
  title = 'Pilih Suara Pengisi',
  selectedVoiceId,
  onSelect,
  onClose,
}: VoicePickerModalProps) {
  const {
    voicesByProvider,
    favoritesByProvider,
    voicesLoading,
    subscription,
    toggleFavoriteVoice,
    refreshVoices,
    hasKeyForProvider,
  } = useVoxStudio();
  const { showToast } = useToast();

  const voices = voicesByProvider[provider] ?? [];
  const favorites = favoritesByProvider[provider] ?? [];
  const hasApiKey = hasKeyForProvider(provider);
  const isFreeElevenLabs =
    provider === 'elevenlabs' && Boolean(subscription && !subscription.isPaid);

  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [onlyFreePremade, setOnlyFreePremade] = useState(isFreeElevenLabs);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const geminiPreviewCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    setOnlyFreePremade(isFreeElevenLabs);
  }, [isFreeElevenLabs, open]);

  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => f.voice_id)),
    [favorites]
  );

  const mergedVoices = useMemo(() => {
    const byId = new Map<string, CatalogVoice>();
    for (const v of voices) {
      byId.set(v.voice_id, v);
    }
    for (const fav of favorites) {
      if (!byId.has(fav.voice_id)) {
        byId.set(fav.voice_id, {
          voice_id: fav.voice_id,
          name: fav.voice_name,
          provider: fav.provider,
          preview_url: fav.preview_url,
          labels: fav.labels_json ?? {},
        });
      }
    }
    return Array.from(byId.values());
  }, [voices, favorites]);

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    for (const v of mergedVoices) {
      const lang = v.labels?.language || v.labels?.accent;
      if (lang) langs.add(lang.toLowerCase());
    }
    return Array.from(langs).sort();
  }, [mergedVoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedVoices.filter((v) => {
      if (isFreeElevenLabs && onlyFreePremade && isVoiceBlockedOnFreeApi(v, true)) {
        return false;
      }
      if (q) {
        const hay = `${v.name} ${Object.values(v.labels ?? {}).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (genderFilter !== 'all') {
        const g = (v.labels?.gender || '').toLowerCase();
        if (g !== genderFilter) return false;
      }
      if (languageFilter !== 'all') {
        const l = `${v.labels?.language || ''} ${v.labels?.accent || ''}`.toLowerCase();
        if (!l.includes(languageFilter)) return false;
      }
      return true;
    });
  }, [mergedVoices, search, genderFilter, languageFilter, isFreeElevenLabs, onlyFreePremade]);

  const favoriteMatches = filtered.filter((v) => favoriteIds.has(v.voice_id));
  const catalogMatches = filtered.filter((v) => !favoriteIds.has(v.voice_id));

  const playUrl = (voiceId: string, url: string) => {
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
      previewAudioRef.current.onended = () => setPlayingVoiceId(null);
    }
    previewAudioRef.current.src = url;
    previewAudioRef.current
      .play()
      .then(() => setPlayingVoiceId(voiceId))
      .catch(() => setPlayingVoiceId(null));
  };

  const handleTogglePreview = async (e: React.MouseEvent, voice: CatalogVoice) => {
    e.stopPropagation();

    if (playingVoiceId === voice.voice_id) {
      previewAudioRef.current?.pause();
      setPlayingVoiceId(null);
      return;
    }

    if (voice.preview_url) {
      playUrl(voice.voice_id, voice.preview_url);
      return;
    }

    // Preview on-demand ter-cache untuk suara Google Gemini TTS
    if (voice.provider === 'gemini') {
      const cachedUrl = geminiPreviewCacheRef.current.get(voice.voice_id);
      if (cachedUrl) {
        playUrl(voice.voice_id, cachedUrl);
        return;
      }
      if (!hasApiKey) {
        showToast({
          type: 'info',
          title: 'Simpan API Key Gemini dulu',
          description: 'Masukkan API Key Google Gemini di Pengaturan untuk memutar preview suara.',
        });
        return;
      }

      setLoadingPreviewId(voice.voice_id);
      try {
        const res = await fetch('/api/tts/preview-segment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: 'gemini',
            modelId: 'gemini-2.5-flash-preview-tts',
            voiceId: voice.voice_id,
            textContent: `Halo, saya ${voice.name}. Ini adalah contoh suara saya untuk VoxStudio.`,
            useGlossary: false,
            voiceSettings: DEFAULT_VOICE_SETTINGS,
          }),
        });
        const data = (await res.json()) as { audioUrl?: string; error?: string };
        if (!res.ok || !data.audioUrl) {
          throw new Error(data.error || 'Gagal membuat preview suara Gemini.');
        }
        geminiPreviewCacheRef.current.set(voice.voice_id, data.audioUrl);
        playUrl(voice.voice_id, data.audioUrl);
      } catch (err) {
        showToast({
          type: 'error',
          title: 'Preview Gemini gagal',
          description: err instanceof Error ? err.message : undefined,
        });
      } finally {
        setLoadingPreviewId(null);
      }
    }
  };

  const handleClose = () => {
    previewAudioRef.current?.pause();
    setPlayingVoiceId(null);
    onClose();
  };

  if (!open) return null;

  const providerLabel = provider === 'gemini' ? 'Google Gemini TTS' : 'ElevenLabs';

  const renderVoiceRow = (voice: CatalogVoice) => {
    const isFav = favoriteIds.has(voice.voice_id);
    const isSelected = selectedVoiceId === voice.voice_id;
    const isPlaying = playingVoiceId === voice.voice_id;
    const isLoading = loadingPreviewId === voice.voice_id;
    const isPaidOnly = isVoiceBlockedOnFreeApi(voice, isFreeElevenLabs);
    const canPreview = Boolean(voice.preview_url) || voice.provider === 'gemini';
    const tags = [
      voice.labels?.gender,
      voice.labels?.accent,
      voice.labels?.age,
      voice.labels?.descriptive,
    ]
      .filter(Boolean)
      .slice(0, 3);

    return (
      <div
        key={voice.voice_id}
        onClick={() => {
          previewAudioRef.current?.pause();
          setPlayingVoiceId(null);
          if (isPaidOnly) {
            showToast({
              type: 'info',
              title: 'Suara ini butuh paket ElevenLabs Paid',
              description:
                'Akun Free tidak bisa memakai suara Voice Library lewat API. Pilih suara kategori Premade agar render lancar.',
            });
          }
          onSelect(voice);
          onClose();
        }}
        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition ${
          isSelected
            ? 'border-[#2563EB] bg-[#EFF6FF]/60'
            : isPaidOnly
              ? 'border-transparent bg-[#F8FAFC]/70 opacity-80 hover:border-amber-200 hover:bg-amber-50/40'
              : 'border-transparent hover:border-[#E2E8F0] hover:bg-[#F8FAFC]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={(e) => void handleTogglePreview(e, voice)}
            disabled={!canPreview || isLoading}
            title={canPreview ? 'Putar contoh suara' : 'Preview tidak tersedia'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#0F172A] transition hover:bg-[#2563EB] hover:text-white disabled:opacity-35"
          >
            {isLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            )}
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-sm font-medium text-[#0F172A]">{voice.name}</p>
              {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />}
              {isPaidOnly && (
                <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  <Lock className="h-2.5 w-2.5" />
                  Paid API
                </span>
              )}
            </div>
            {tags.length > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-1">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] capitalize text-[#64748B]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void toggleFavoriteVoice(voice);
          }}
          title={isFav ? 'Hapus dari Favorit' : 'Tandai Favorit'}
          className="rounded-lg p-1.5 text-[#9CA3AF] transition hover:bg-[#F3F4F6] hover:text-[#111827]"
        >
          <Star className={`h-4 w-4 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`} />
        </button>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[#111827]">{title}</h3>
            <p className="text-xs text-[#6B7280]">
              Katalog resmi {providerLabel} — Shortlist Favorit selalu tampil paling atas.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void refreshVoices(true, provider)}
              disabled={voicesLoading}
              title="Muat ulang katalog"
              className="rounded-lg p-1.5 text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827]"
            >
              <RefreshCw className={`h-4 w-4 ${voicesLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg p-1.5 text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5 border-b border-[#E5E7EB] bg-[#F9FAFB] p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Cari suara ${providerLabel}...`}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 pl-9 pr-3 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5 text-xs">
              {(['all', 'male', 'female'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenderFilter(g)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    genderFilter === g
                      ? 'bg-[#111827] text-white'
                      : 'text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  {g === 'all' ? 'Semua Gender' : g === 'male' ? 'Pria' : 'Wanita'}
                </button>
              ))}
            </div>

            {availableLanguages.length > 0 && (
              <select
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value)}
                className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="all">Semua Bahasa / Aksen</option>
                {availableLanguages.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            )}

            {isFreeElevenLabs && (
              <button
                type="button"
                onClick={() => setOnlyFreePremade((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  onlyFreePremade
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Hanya Gratis API (Premade)</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {voicesLoading && mergedVoices.length === 0 ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-[#F3F4F6]" />
              ))}
            </div>
          ) : !hasApiKey && mergedVoices.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E5E7EB] p-6 text-center">
              <p className="text-sm font-medium text-[#111827]">
                API Key {providerLabel} belum tersimpan
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Simpan API Key di menu Pengaturan API Key untuk memuat katalog suara resmi.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#6B7280]">
              Tidak ada suara yang cocok dengan filter pencarian.
            </p>
          ) : (
            <div className="space-y-4">
              {favoriteMatches.length > 0 && (
                <div>
                  <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Shortlist Favorit ({favoriteMatches.length})
                  </p>
                  <div className="space-y-1">{favoriteMatches.map(renderVoiceRow)}</div>
                </div>
              )}

              {catalogMatches.length > 0 && (
                <div>
                  <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Katalog Resmi {providerLabel} ({catalogMatches.length})
                  </p>
                  <div className="space-y-1">{catalogMatches.map(renderVoiceRow)}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
