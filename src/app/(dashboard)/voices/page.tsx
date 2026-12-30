'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Loader2, Lock, Pause, Play, RefreshCw, Search, ShieldCheck, Star } from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { isVoiceBlockedOnFreeApi } from '@/lib/tts/catalog';
import {
  DEFAULT_VOICE_SETTINGS,
  type CatalogVoice,
  type ProviderId,
} from '@/types/database';

export default function VoicesPage() {
  const {
    voicesByProvider,
    favoritesByProvider,
    voicesLoading,
    subscription,
    hasKeyForProvider,
    toggleFavoriteVoice,
    refreshVoices,
  } = useVoxStudio();
  const { showToast } = useToast();

  const [activeProvider, setActiveProvider] = useState<'elevenlabs' | 'gemini'>('elevenlabs');
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyFreePremade, setOnlyFreePremade] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const geminiPreviewCacheRef = useRef<Map<string, string>>(new Map());

  const voices = voicesByProvider[activeProvider] ?? [];
  const favorites = favoritesByProvider[activeProvider] ?? [];
  const hasApiKey = hasKeyForProvider(activeProvider);
  const isFreeElevenLabs =
    activeProvider === 'elevenlabs' && Boolean(subscription && !subscription.isPaid);

  const favIds = useMemo(() => new Set(favorites.map((f) => f.voice_id)), [favorites]);

  const allVoices = useMemo(() => {
    const map = new Map<string, CatalogVoice>();
    for (const v of voices) map.set(v.voice_id, v);
    for (const f of favorites) {
      if (!map.has(f.voice_id)) {
        map.set(f.voice_id, {
          voice_id: f.voice_id,
          name: f.voice_name,
          provider: f.provider,
          preview_url: f.preview_url,
          labels: f.labels_json ?? {},
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const aFav = favIds.has(a.voice_id) ? 0 : 1;
      const bFav = favIds.has(b.voice_id) ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      return a.name.localeCompare(b.name);
    });
  }, [voices, favorites, favIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allVoices.filter((v) => {
      if (isFreeElevenLabs && onlyFreePremade && isVoiceBlockedOnFreeApi(v, true)) {
        return false;
      }
      if (onlyFavorites && !favIds.has(v.voice_id)) return false;
      if (genderFilter !== 'all') {
        const g = (v.labels?.gender || '').toLowerCase();
        if (g !== genderFilter) return false;
      }
      if (q) {
        const hay = `${v.name} ${Object.values(v.labels ?? {}).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allVoices, search, genderFilter, onlyFavorites, favIds, isFreeElevenLabs, onlyFreePremade]);

  const playUrl = (voiceId: string, url: string) => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingId(null);
    }
    audioRef.current.src = url;
    audioRef.current
      .play()
      .then(() => setPlayingId(voiceId))
      .catch(() => setPlayingId(null));
  };

  const handlePreview = async (voice: CatalogVoice) => {
    if (playingId === voice.voice_id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }

    if (voice.preview_url) {
      playUrl(voice.voice_id, voice.preview_url);
      return;
    }

    if (voice.provider === 'gemini') {
      const cached = geminiPreviewCacheRef.current.get(voice.voice_id);
      if (cached) {
        playUrl(voice.voice_id, cached);
        return;
      }
      if (!hasApiKey) {
        showToast({
          type: 'info',
          title: 'Simpan API Key Gemini dulu',
          description: 'Buka Pengaturan API Key untuk menguji preview suara Google Gemini.',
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

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#111827]">
            Suara Favorit & Katalog Resmi
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Tandai bintang pada suara andalan ElevenLabs maupun Google Gemini TTS agar selalu
            muncul teratas di Studio TTS & fitur Auto-Pilihkan Suara.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] p-0.5 text-xs">
            {(
              [
                { id: 'elevenlabs', label: 'ElevenLabs' },
                { id: 'gemini', label: 'Google Gemini TTS' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  audioRef.current?.pause();
                  setPlayingId(null);
                  setActiveProvider(p.id);
                }}
                className={`min-h-[36px] rounded-md px-3 py-1.5 font-semibold transition ${
                  activeProvider === p.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void refreshVoices(true, activeProvider as ProviderId)}
            disabled={voicesLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${voicesLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Muat Ulang</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama suara, karakter, atau gaya..."
            className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 pl-9 pr-3 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
          />
        </div>

        <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5 text-xs">
          {(['all', 'male', 'female'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenderFilter(g)}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                genderFilter === g
                  ? 'bg-[#111827] text-white'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {g === 'all' ? 'Semua' : g === 'male' ? 'Pria' : 'Wanita'}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setOnlyFavorites((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
            onlyFavorites
              ? 'border-[#111827] bg-[#111827] text-white'
              : 'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F3F4F6]'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${onlyFavorites ? 'fill-amber-400 text-amber-400' : ''}`} />
          <span>Favorit ({favorites.length})</span>
        </button>

        {isFreeElevenLabs && (
          <button
            type="button"
            onClick={() => setOnlyFreePremade((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              onlyFreePremade
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Gratis API (Premade)</span>
          </button>
        )}
      </div>

      {!hasApiKey && allVoices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5E7EB] p-10 text-center">
          <p className="text-sm font-semibold text-[#111827]">
            API Key {activeProvider === 'gemini' ? 'Google Gemini TTS' : 'ElevenLabs'} belum
            terhubung
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Simpan API Key BYOK Anda di halaman Pengaturan untuk memuat katalog suara resmi.
          </p>
          <Link
            href="/settings"
            className="mt-4 inline-flex items-center rounded-lg bg-[#111827] px-4 py-2 text-xs font-medium text-white hover:bg-[#1F2937]"
          >
            Buka Pengaturan API Key
          </Link>
        </div>
      ) : voicesLoading && allVoices.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-[#F3F4F6]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5E7EB] p-10 text-center text-sm text-[#6B7280]">
          Tidak ada suara yang cocok dengan pencarian.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((voice) => {
            const isFav = favIds.has(voice.voice_id);
            const isPlaying = playingId === voice.voice_id;
            const isLoading = loadingPreviewId === voice.voice_id;
            const isPaidOnly = isVoiceBlockedOnFreeApi(voice, isFreeElevenLabs);
            const canPreview = Boolean(voice.preview_url) || voice.provider === 'gemini';
            const tags = [
              voice.labels?.gender,
              voice.labels?.descriptive,
              voice.labels?.accent,
              voice.labels?.age,
            ]
              .filter(Boolean)
              .slice(0, 3);

            return (
              <div
                key={`${voice.provider}-${voice.voice_id}`}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-[#D1D5DB]"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    type="button"
                    onClick={() => void handlePreview(voice)}
                    disabled={!canPreview || isLoading}
                    title="Putar preview suara"
                    className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-xs transition hover:bg-[#1D4ED8] disabled:bg-[#CBD5E1]"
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
                      <p className="truncate text-sm font-semibold text-[#111827]">{voice.name}</p>
                      {isPaidOnly && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          <Lock className="h-2.5 w-2.5" />
                          Paid API
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[#9CA3AF]">
                      {voice.provider === 'gemini' ? 'Google Gemini TTS' : voice.category || 'catalog'}
                    </p>
                    {tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] capitalize text-[#6B7280]"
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
                  onClick={() => void toggleFavoriteVoice(voice)}
                  title={isFav ? 'Hapus dari Favorit' : 'Tambahkan ke Favorit'}
                  className="rounded-lg p-1.5 text-[#9CA3AF] transition hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  <Star className={`h-4 w-4 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
