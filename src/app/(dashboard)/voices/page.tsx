'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Pause, Play, RefreshCw, Search, Star } from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import type { CatalogVoice } from '@/types/database';

export default function VoicesPage() {
  const { voices, voicesLoading, favorites, hasApiKey, toggleFavoriteVoice, refreshVoices } =
    useVoxStudio();

  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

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
  }, [allVoices, search, genderFilter, onlyFavorites, favIds]);

  const handlePreview = (voice: CatalogVoice) => {
    if (!voice.preview_url) return;
    if (playingId === voice.voice_id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingId(null);
    }
    audioRef.current.src = voice.preview_url;
    audioRef.current
      .play()
      .then(() => setPlayingId(voice.voice_id))
      .catch(() => setPlayingId(null));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#111827]">
            Suara Favorit & Katalog Resmi
          </h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            Tandai bintang pada suara andalan agar selalu muncul teratas di Studio TTS & fitur
            Auto-Pilihkan Suara. Menggunakan katalog resmi provider (tanpa upload voice cloning).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshVoices(true)}
          disabled={voicesLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${voicesLoading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang Katalog</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama suara, aksen, usia, gaya..."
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
      </div>

      {!hasApiKey && allVoices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5E7EB] p-10 text-center">
          <p className="text-sm font-semibold text-[#111827]">
            API Key ElevenLabs belum terhubung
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
            const tags = [
              voice.labels?.gender,
              voice.labels?.accent,
              voice.labels?.age,
              voice.labels?.use_case,
            ]
              .filter(Boolean)
              .slice(0, 3);

            return (
              <div
                key={voice.voice_id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-[#D1D5DB]"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    type="button"
                    onClick={() => handlePreview(voice)}
                    disabled={!voice.preview_url}
                    title="Putar preview suara"
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#111827] text-white transition hover:bg-[#1F2937] disabled:bg-[#D1D5DB]"
                  >
                    {isPlaying ? (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                    )}
                  </button>

                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#111827]">{voice.name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-[#9CA3AF]">
                      {voice.category || 'catalog'}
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
                  <Star
                    className={`h-4 w-4 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
