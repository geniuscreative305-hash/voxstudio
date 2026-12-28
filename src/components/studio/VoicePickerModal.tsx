'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Check, Pause, Play, RefreshCw, Search, Star, X } from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import type { CatalogVoice } from '@/types/database';

interface VoicePickerModalProps {
  open: boolean;
  title?: string;
  selectedVoiceId?: string;
  onSelect: (voice: CatalogVoice) => void;
  onClose: () => void;
}

export function VoicePickerModal({
  open,
  title = 'Pilih Suara Pengisi',
  selectedVoiceId,
  onSelect,
  onClose,
}: VoicePickerModalProps) {
  const { voices, voicesLoading, favorites, toggleFavoriteVoice, refreshVoices, hasApiKey } =
    useVoxStudio();

  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female'>('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => f.voice_id)),
    [favorites]
  );

  // Gabungkan favorit yang tersimpan (jika katalog belum termuat) + katalog penuh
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
  }, [mergedVoices, search, genderFilter, languageFilter]);

  const favoriteMatches = filtered.filter((v) => favoriteIds.has(v.voice_id));
  const catalogMatches = filtered.filter((v) => !favoriteIds.has(v.voice_id));

  const handleTogglePreview = (e: React.MouseEvent, voice: CatalogVoice) => {
    e.stopPropagation();
    if (!voice.preview_url) return;

    if (playingVoiceId === voice.voice_id) {
      previewAudioRef.current?.pause();
      setPlayingVoiceId(null);
      return;
    }

    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
      previewAudioRef.current.onended = () => setPlayingVoiceId(null);
    }
    previewAudioRef.current.src = voice.preview_url;
    previewAudioRef.current
      .play()
      .then(() => setPlayingVoiceId(voice.voice_id))
      .catch(() => setPlayingVoiceId(null));
  };

  const handleClose = () => {
    previewAudioRef.current?.pause();
    setPlayingVoiceId(null);
    onClose();
  };

  if (!open) return null;

  const renderVoiceRow = (voice: CatalogVoice) => {
    const isFav = favoriteIds.has(voice.voice_id);
    const isSelected = selectedVoiceId === voice.voice_id;
    const isPlaying = playingVoiceId === voice.voice_id;
    const tags = [voice.labels?.gender, voice.labels?.accent, voice.labels?.age, voice.labels?.descriptive]
      .filter(Boolean)
      .slice(0, 3);

    return (
      <div
        key={voice.voice_id}
        onClick={() => {
          previewAudioRef.current?.pause();
          setPlayingVoiceId(null);
          onSelect(voice);
          onClose();
        }}
        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition ${
          isSelected
            ? 'border-[#111827] bg-[#F9FAFB]'
            : 'border-transparent hover:border-[#E5E7EB] hover:bg-[#F9FAFB]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={(e) => handleTogglePreview(e, voice)}
            disabled={!voice.preview_url}
            title={voice.preview_url ? 'Putar contoh suara' : 'Preview tidak tersedia'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#111827] transition hover:bg-[#111827] hover:text-white disabled:opacity-35"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            )}
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-medium text-[#111827]">{voice.name}</p>
              {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#111827]" />}
            </div>
            {tags.length > 0 && (
              <div className="mt-0.5 flex flex-wrap gap-1">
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
          onClick={(e) => {
            e.stopPropagation();
            void toggleFavoriteVoice(voice);
          }}
          title={isFav ? 'Hapus dari Favorit' : 'Tandai Favorit'}
          className="rounded-lg p-1.5 text-[#9CA3AF] transition hover:bg-[#F3F4F6] hover:text-[#111827]"
        >
          <Star
            className={`h-4 w-4 ${isFav ? 'fill-amber-400 text-amber-500' : ''}`}
          />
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
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-[#111827]">{title}</h3>
            <p className="text-xs text-[#6B7280]">
              Suara resmi katalog ElevenLabs — Shortlist Favorit selalu tampil paling atas.
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void refreshVoices(true)}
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

        {/* Search & Filters */}
        <div className="space-y-2.5 border-b border-[#E5E7EB] bg-[#F9FAFB] p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama suara, aksen, atau karakter..."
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
                className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs text-[#111827] focus:border-[#111827] focus:outline-none"
              >
                <option value="all">Semua Bahasa / Aksen</option>
                {availableLanguages.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Voice List */}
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
                API Key ElevenLabs belum tersimpan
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
                    Katalog Resmi ({catalogMatches.length})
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
