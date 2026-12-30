'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Pause,
  Pin,
  Play,
  RotateCcw,
  RotateCw,
  Subtitles,
  X,
} from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import {
  exportTimestampsSrt,
  exportTimestampsTxt,
  type TimestampEntry,
} from '@/lib/audio/timestamp-exporter';

function formatPlayerTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const MODE_LABELS: Record<string, string> = {
  single: 'Tunggal',
  narration: 'Narasi',
  custom_dialog: 'Custom',
};

export function StickyAudioPlayer() {
  const {
    activePlayer,
    updateActiveProjectMeta,
    patchCachedProject,
    bumpHistoryRefresh,
  } = useVoxStudio();
  const { showToast } = useToast();
  const project = activePlayer.project;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [includeSpeakerInSrt, setIncludeSpeakerInSrt] = useState(true);
  const [copiedRecently, setCopiedRecently] = useState(false);
  const [pinLoading, setPinLoading] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !project?.signed_audio_url) {
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(project?.duration_sec ?? 0);
      return;
    }

    audio.src = project.signed_audio_url;
    audio.load();
    setCurrentTime(0);
    setDuration(project.duration_sec ?? 0);

    if (activePlayer.autoPlayNonce > 0) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, project?.signed_audio_url, activePlayer.autoPlayNonce]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !project?.signed_audio_url) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  const skip = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.max(0, Math.min(duration || audio.duration || 0, audio.currentTime + delta));
    audio.currentTime = target;
    setCurrentTime(target);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = val;
    }
    setCurrentTime(val);
  };

  const getTimestampEntries = (): TimestampEntry[] => {
    if (!project) return [];
    if (project.segments && project.segments.length > 0) {
      return project.segments.map((s) => ({
        orderIndex: s.order_index,
        speakerName: s.speaker_name,
        textContent: s.text_content,
        startTimeSec: Number(s.start_time_sec ?? 0),
        endTimeSec: Number(s.end_time_sec ?? 0),
      }));
    }
    return [
      {
        orderIndex: 0,
        speakerName: 'Narator',
        textContent: project.raw_script,
        startTimeSec: 0,
        endTimeSec: Number(project.duration_sec || duration || 0),
      },
    ];
  };

  const triggerDownloadText = (content: string, ext: 'txt' | 'srt') => {
    if (!project) return;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = project.title.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'voxstudio-audio';
    a.href = url;
    a.download = `${safeName}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMenuOpen(false);
    showToast({ type: 'success', title: `Berhasil mengunduh ${safeName}.${ext}` });
  };

  const handleCopyTimestamp = async () => {
    const entries = getTimestampEntries();
    if (entries.length === 0) return;
    const txt = exportTimestampsTxt(entries);
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedRecently(true);
      showToast({ type: 'success', title: 'Timestamp disalin ke clipboard' });
      setTimeout(() => setCopiedRecently(false), 1800);
    } catch {
      showToast({ type: 'error', title: 'Gagal menyalin ke clipboard' });
    }
  };

  const handleDownloadMp3 = () => {
    if (!project || !hasAudio) return;
    const safeName = project.title.replace(/[<>:"/\\|?*]/g, '').trim() || 'voxstudio-audio';
    const a = document.createElement('a');
    a.href = `/api/projects/${encodeURIComponent(project.id)}/download`;
    a.download = `${safeName}.mp3`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast({ type: 'success', title: `Mengunduh ${safeName}.mp3` });
  };

  const handleTogglePin = async () => {
    if (!project || pinLoading) return;
    const nextPinned = !project.is_pinned;
    setPinLoading(true);
    updateActiveProjectMeta({ is_pinned: nextPinned });
    patchCachedProject(project.id, { is_pinned: nextPinned });
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_pinned: nextPinned }),
      });
      if (!res.ok) throw new Error('Gagal mengubah status pin.');
      bumpHistoryRefresh();
      showToast({
        type: 'success',
        title: nextPinned ? 'Versi dikunci (Pinned)' : 'Kunci versi dilepas',
      });
    } catch {
      updateActiveProjectMeta({ is_pinned: !nextPinned });
      patchCachedProject(project.id, { is_pinned: !nextPinned });
      showToast({ type: 'error', title: 'Gagal memperbarui status Pin' });
    } finally {
      setPinLoading(false);
    }
  };

  const hasAudio = Boolean(project?.signed_audio_url);
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <>
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => setIsPlaying(false)}
      />

      {/* MOBILE COMPACT MINI-PLAYER (Duduk manis tepat di atas Bottom Tab Bar) */}
      {project && (
        <div
          className="fixed left-2 right-2 z-30 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white/95 shadow-lg backdrop-blur-md lg:hidden"
          style={{ bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))' }}
        >
          {/* Progress bar tipis di bagian atas kartu mini-player */}
          <div className="h-0.5 w-full bg-[#E2E8F0]">
            <div
              className="h-full bg-[#2563EB] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2.5 px-3 py-2">
            <button
              type="button"
              onClick={togglePlay}
              disabled={!hasAudio}
              aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-xs transition active:scale-95 disabled:bg-[#CBD5E1]"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileExpanded(true)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="truncate text-sm font-semibold text-[#0F172A]">{project.title}</p>
              <p className="mt-0.5 text-[11px] tabular-nums text-[#64748B]">
                {formatPlayerTime(currentTime)} / {formatPlayerTime(duration)} ·{' '}
                {MODE_LABELS[project.mode] ?? project.mode}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMobileExpanded(true)}
              aria-label="Buka kontrol pemutar lengkap"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#475569] hover:bg-[#F1F5F9]"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* MOBILE EXPANDED PLAYER SHEET */}
      {mobileExpanded && project && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[1px]"
            onClick={() => setMobileExpanded(false)}
          />
          <div className="pb-safe fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl border-t border-[#E2E8F0] bg-white p-5 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#CBD5E1]" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-[#0F172A]">{project.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 font-medium text-[#1D4ED8]">
                    {MODE_LABELS[project.mode] ?? project.mode}
                  </span>
                  {project.series?.name && (
                    <span className="rounded-full border border-[#E2E8F0] px-2.5 py-0.5 text-[#475569]">
                      {project.series.name}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileExpanded(false)}
                aria-label="Tutup pemutar"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Seek Bar */}
            <div className="mt-5">
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={Math.min(currentTime, duration || 1)}
                onChange={handleSeek}
                disabled={!hasAudio}
                className="vox-slider"
                aria-label="Seek audio"
              />
              <div className="mt-1.5 flex justify-between text-xs tabular-nums text-[#64748B]">
                <span>{formatPlayerTime(currentTime)}</span>
                <span>{formatPlayerTime(duration)}</span>
              </div>
            </div>

            {/* Play Controls */}
            <div className="mt-4 flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={() => skip(-10)}
                disabled={!hasAudio}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E2E8F0] text-[#0F172A] disabled:opacity-35"
                aria-label="Mundur 10 detik"
              >
                <RotateCcw className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                disabled={!hasAudio}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-md shadow-blue-600/25 disabled:bg-[#CBD5E1]"
                aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
              >
                {isPlaying ? (
                  <Pause className="h-6 w-6 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => skip(10)}
                disabled={!hasAudio}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E2E8F0] text-[#0F172A] disabled:opacity-35"
                aria-label="Maju 10 detik"
              >
                <RotateCw className="h-5 w-5" />
              </button>
            </div>

            {/* Actions Grid */}
            <div className="mt-5 space-y-2.5 border-t border-[#E2E8F0] pt-4">
              <label className="flex items-center gap-2 text-xs text-[#475569]">
                <input
                  type="checkbox"
                  checked={includeSpeakerInSrt}
                  onChange={(e) => setIncludeSpeakerInSrt(e.target.checked)}
                  className="h-4 w-4 accent-[#2563EB]"
                />
                <span>Sertakan Nama Tokoh pada ekspor .SRT</span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleTogglePin()}
                  disabled={pinLoading}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold ${
                    project.is_pinned
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#0F172A]'
                  }`}
                >
                  <Pin className="h-4 w-4" />
                  <span>{project.is_pinned ? 'Pinned' : 'Pin Versi'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadMp3}
                  disabled={!hasAudio}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] text-xs font-semibold text-white disabled:bg-[#CBD5E1]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download MP3</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyTimestamp()}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
                >
                  <Copy className="h-4 w-4 text-[#64748B]" />
                  <span>Copy Timestamp</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerDownloadText(
                      exportTimestampsSrt(getTimestampEntries(), {
                        includeSpeakerName: includeSpeakerInSrt,
                      }),
                      'srt'
                    )
                  }
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#0F172A]"
                >
                  <Subtitles className="h-4 w-4 text-[#64748B]" />
                  <span>Download .SRT</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DESKTOP STICKY AUDIO PLAYER BAR (Classic Studio Bar) */}
      <footer className="fixed bottom-0 left-[248px] right-0 z-30 hidden border-t border-[#E2E8F0] bg-white/95 backdrop-blur-md lg:block">
        <div className="flex h-[74px] items-center justify-between gap-4 px-6">
          {/* Kiri: Judul Proyek & Badge */}
          <div className="min-w-0 max-w-[280px] flex-1">
            {project ? (
              <div>
                <p className="truncate text-sm font-semibold text-[#0F172A]">{project.title}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8]">
                    {MODE_LABELS[project.mode] ?? project.mode}
                  </span>
                  {project.series?.name && (
                    <span className="truncate rounded-full border border-[#E2E8F0] px-2 py-0.5 text-[11px] text-[#475569]">
                      {project.series.name}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#94A3AF]">
                Belum ada audio aktif. Buat audio di Studio atau pilih dari Riwayat.
              </div>
            )}
          </div>

          {/* Tengah: Kontrol Play/Pause & Seek Bar */}
          <div className="flex min-w-[360px] max-w-[520px] flex-1 flex-col items-center gap-1">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => skip(-10)}
                disabled={!hasAudio}
                title="Mundur 10 detik"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-35"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                disabled={!hasAudio}
                aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-sm shadow-blue-600/20 transition hover:bg-[#1D4ED8] disabled:bg-[#CBD5E1] disabled:shadow-none"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => skip(10)}
                disabled={!hasAudio}
                title="Maju 10 detik"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748B] transition hover:bg-[#F1F5F9] hover:text-[#0F172A] disabled:opacity-35"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </div>

            <div className="flex w-full items-center gap-2.5 text-[11px] tabular-nums text-[#64748B]">
              <span className="w-8 text-right">{formatPlayerTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={Math.min(currentTime, duration || 1)}
                onChange={handleSeek}
                disabled={!hasAudio}
                className="vox-slider flex-1"
                aria-label="Seek audio"
              />
              <span className="w-8">{formatPlayerTime(duration)}</span>
            </div>
          </div>

          {/* Kanan: Pin, Export Timestamp, Download MP3 */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleTogglePin()}
              disabled={!project || pinLoading}
              title={project?.is_pinned ? 'Lepas kunci versi' : 'Pin / Kunci Versi'}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:opacity-40 ${
                project?.is_pinned
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
              <span>{project?.is_pinned ? 'Pinned' : 'Pin'}</span>
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                disabled={!project}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium text-[#0F172A] transition hover:bg-[#F8FAFC] disabled:opacity-40"
              >
                <Subtitles className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>Timestamp</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
              </button>

              {exportMenuOpen && project && (
                <div className="absolute bottom-11 right-0 z-50 w-64 rounded-xl border border-[#E2E8F0] bg-white p-2 shadow-xl">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-[#0F172A] hover:bg-[#F8FAFC]">
                    <input
                      type="checkbox"
                      checked={includeSpeakerInSrt}
                      onChange={(e) => setIncludeSpeakerInSrt(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#2563EB]"
                    />
                    <span>Sertakan Nama Tokoh di .SRT</span>
                  </label>

                  <div className="my-1 border-t border-[#E2E8F0]" />

                  <button
                    type="button"
                    onClick={() => void handleCopyTimestamp()}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#0F172A] transition hover:bg-[#F1F5F9]"
                  >
                    {copiedRecently ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                    )}
                    <span>Copy Timestamp (.TXT)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      triggerDownloadText(
                        exportTimestampsSrt(getTimestampEntries(), {
                          includeSpeakerName: includeSpeakerInSrt,
                        }),
                        'srt'
                      )
                    }
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#0F172A] transition hover:bg-[#F1F5F9]"
                  >
                    <Subtitles className="h-3.5 w-3.5 text-[#64748B]" />
                    <span>Download Subtitle (.SRT)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      triggerDownloadText(exportTimestampsTxt(getTimestampEntries()), 'txt')
                    }
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#0F172A] transition hover:bg-[#F1F5F9]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#64748B]" />
                    <span>Download Timeline (.TXT)</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDownloadMp3}
              disabled={!hasAudio}
              title="Download MP3"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 text-xs font-medium text-white transition hover:bg-[#1E293B] disabled:bg-[#CBD5E1]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>MP3</span>
            </button>
          </div>
        </div>
      </footer>
    </>
  );
}
