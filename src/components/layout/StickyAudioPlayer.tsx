'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileText,
  Pause,
  Pin,
  Play,
  RotateCcw,
  RotateCw,
  Subtitles,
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
  const { activePlayer, updateActiveProjectMeta, bumpHistoryRefresh } = useVoxStudio();
  const { showToast } = useToast();
  const project = activePlayer.project;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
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
  }, [project?.id, project?.signed_audio_url, activePlayer.autoPlayNonce, project?.duration_sec]);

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
    if (!project?.signed_audio_url) return;
    const a = document.createElement('a');
    const safeName = project.title.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'voxstudio-audio';
    a.href = project.signed_audio_url;
    a.download = `${safeName}.mp3`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleTogglePin = async () => {
    if (!project || pinLoading) return;
    const nextPinned = !project.is_pinned;
    setPinLoading(true);
    updateActiveProjectMeta({ is_pinned: nextPinned });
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
      showToast({ type: 'error', title: 'Gagal memperbarui status Pin' });
    } finally {
      setPinLoading(false);
    }
  };

  const hasAudio = Boolean(project?.signed_audio_url);

  return (
    <footer className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E5E7EB] bg-white lg:left-[240px]">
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

      <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:flex-nowrap lg:px-6">
        {/* Kiri: Judul Proyek & Badge */}
        <div className="min-w-0 flex-1 lg:max-w-[280px]">
          {project ? (
            <div>
              <p className="truncate text-sm font-medium text-[#111827]">{project.title}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#6B7280]">
                <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-[#111827]">
                  {MODE_LABELS[project.mode] ?? project.mode}
                </span>
                {project.series?.name && (
                  <span className="truncate rounded-full border border-[#E5E7EB] px-2 py-0.5 text-[11px]">
                    {project.series.name}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#9CA3AF]">
              Belum ada audio aktif. Buat audio di Studio atau pilih dari Riwayat.
            </div>
          )}
        </div>

        {/* Tengah: Kontrol Play/Pause & Seek Bar */}
        <div className="flex w-full flex-col items-center gap-1.5 lg:w-auto lg:min-w-[360px] lg:max-w-[520px] lg:flex-1">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => skip(-10)}
              disabled={!hasAudio}
              title="Mundur 10 detik"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-35"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              disabled={!hasAudio}
              aria-label={isPlaying ? 'Jeda audio' : 'Putar audio'}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#111827] text-white shadow-sm transition hover:bg-[#1F2937] disabled:bg-[#D1D5DB]"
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
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-35"
            >
              <RotateCw className="h-4 w-4" />
            </button>
          </div>

          <div className="flex w-full items-center gap-2.5 text-[11px] tabular-nums text-[#6B7280]">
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
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleTogglePin()}
            disabled={!project || pinLoading}
            title={project?.is_pinned ? 'Lepas kunci versi' : 'Pin / Kunci Versi'}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:opacity-40 ${
              project?.is_pinned
                ? 'border-[#111827] bg-[#111827] text-white'
                : 'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F9FAFB]'
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{project?.is_pinned ? 'Pinned' : 'Pin'}</span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              disabled={!project}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-40"
            >
              <Subtitles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Timestamp</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#6B7280]" />
            </button>

            {exportMenuOpen && project && (
              <div className="absolute bottom-11 right-0 z-50 w-64 rounded-xl border border-[#E5E7EB] bg-white p-2 shadow-lg">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-[#111827] hover:bg-[#F9FAFB]">
                  <input
                    type="checkbox"
                    checked={includeSpeakerInSrt}
                    onChange={(e) => setIncludeSpeakerInSrt(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#D1D5DB] accent-[#111827]"
                  />
                  <span>Sertakan Nama Tokoh di .SRT</span>
                </label>

                <div className="my-1 border-t border-[#E5E7EB]" />

                <button
                  type="button"
                  onClick={() => void handleCopyTimestamp()}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6]"
                >
                  {copiedRecently ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#6B7280]" />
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
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6]"
                >
                  <Subtitles className="h-3.5 w-3.5 text-[#6B7280]" />
                  <span>Download Subtitle (.SRT)</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    triggerDownloadText(exportTimestampsTxt(getTimestampEntries()), 'txt')
                  }
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#6B7280]" />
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#111827] px-3 text-xs font-medium text-white transition hover:bg-[#1F2937] disabled:bg-[#D1D5DB]"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">MP3</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
