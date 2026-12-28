'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Copy,
  Download,
  FileText,
  History,
  Loader2,
  Pencil,
  Pin,
  Play,
  Search,
  Subtitles,
  Trash2,
} from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import {
  exportTimestampsSrt,
  exportTimestampsTxt,
  type TimestampEntry,
} from '@/lib/audio/timestamp-exporter';
import type { ProjectRecord } from '@/types/database';

const MODE_LABELS: Record<string, string> = {
  single: 'Tunggal',
  narration: 'Narasi',
  custom_dialog: 'Custom',
};

export default function HistoryPage() {
  const router = useRouter();
  const {
    seriesList,
    playProject,
    requestLoadProjectInStudio,
    historyRefreshNonce,
    bumpHistoryRefresh,
  } = useVoxStudio();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Server-side filters
  const [search, setSearch] = useState('');
  const [seriesFilter, setSeriesFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [includeSpeakerSrt, setIncludeSpeakerSrt] = useState(true);

  // Inline rename
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  // Confirm delete modal
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const LIMIT = 12;

  const fetchProjects = useCallback(
    async (nextOffset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams({
          limit: String(LIMIT),
          offset: String(nextOffset),
        });
        if (search.trim()) params.set('search', search.trim());
        if (seriesFilter !== 'all') params.set('seriesId', seriesFilter);
        if (modeFilter !== 'all') params.set('mode', modeFilter);
        if (pinnedOnly) params.set('pinned', 'true');

        const res = await fetch(`/api/projects?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          projects: ProjectRecord[];
          total: number;
          hasMore: boolean;
        };
        setProjects((prev) =>
          append ? [...prev, ...(data.projects ?? [])] : data.projects ?? []
        );
        setTotal(data.total ?? 0);
        setHasMore(Boolean(data.hasMore));
        setOffset(nextOffset);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, seriesFilter, modeFilter, pinnedOnly]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchProjects(0, false);
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchProjects, historyRefreshNonce]);

  const handleTogglePin = async (project: ProjectRecord) => {
    const nextPinned = !project.is_pinned;
    setProjects((prev) =>
      prev.map((p) => (p.id === project.id ? { ...p, is_pinned: nextPinned } : p))
    );
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_pinned: nextPinned }),
      });
      if (!res.ok) throw new Error();
      bumpHistoryRefresh();
      showToast({
        type: 'success',
        title: nextPinned ? 'Versi dikunci (Pinned)' : 'Kunci versi dilepas',
      });
    } catch {
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, is_pinned: !nextPinned } : p))
      );
      showToast({ type: 'error', title: 'Gagal memperbarui status Pin' });
    }
  };

  const handleSaveRename = async (project: ProjectRecord) => {
    const trimmed = editingTitle.trim();
    setEditingId(null);
    if (!trimmed || trimmed === project.title) return;

    const oldTitle = project.title;
    setProjects((prev) =>
      prev.map((p) => (p.id === project.id ? { ...p, title: trimmed } : p))
    );
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed }),
      });
      if (!res.ok) throw new Error();
      showToast({ type: 'success', title: 'Judul proyek diperbarui' });
    } catch {
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, title: oldTitle } : p))
      );
      showToast({ type: 'error', title: 'Gagal mengganti judul' });
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/projects/${deleteTarget.id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus riwayat.');
      }
      setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      setTotal((t) => Math.max(0, t - 1));
      setDeleteTarget(null);
      bumpHistoryRefresh();
      showToast({ type: 'success', title: 'Riwayat audio dihapus' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Tidak dapat menghapus',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeleting(false);
    }
  };

  const fetchEntriesAndExport = async (
    project: ProjectRecord,
    action: 'copy' | 'txt' | 'srt'
  ) => {
    try {
      const res = await fetch(`/api/projects/${project.id}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('Gagal memuat data segmen.');
      const data = (await res.json()) as { project: ProjectRecord };
      const segments = data.project.segments ?? [];
      const entries: TimestampEntry[] =
        segments.length > 0
          ? segments.map((s) => ({
              orderIndex: s.order_index,
              speakerName: s.speaker_name,
              textContent: s.text_content,
              startTimeSec: Number(s.start_time_sec ?? 0),
              endTimeSec: Number(s.end_time_sec ?? 0),
            }))
          : [
              {
                orderIndex: 0,
                speakerName: 'Narator',
                textContent: data.project.raw_script,
                startTimeSec: 0,
                endTimeSec: Number(data.project.duration_sec ?? 0),
              },
            ];

      if (action === 'copy') {
        await navigator.clipboard.writeText(exportTimestampsTxt(entries));
        showToast({ type: 'success', title: 'Timestamp disalin ke clipboard' });
        return;
      }

      const content =
        action === 'srt'
          ? exportTimestampsSrt(entries, { includeSpeakerName: includeSpeakerSrt })
          : exportTimestampsTxt(entries);
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = project.title.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'voxstudio';
      a.href = url;
      a.download = `${safeName}.${action}`;
      a.click();
      URL.revokeObjectURL(url);
      showToast({ type: 'success', title: `Mengunduh ${safeName}.${action}` });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Ekspor timestamp gagal',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#111827]">Riwayat Audio</h1>
          <p className="mt-1 text-sm text-[#6B7280]">
            {total} proyek tersimpan · Pencarian, filter, dan pagination berjalan langsung di
            server.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-1.5 text-xs text-[#111827]">
          <input
            type="checkbox"
            checked={includeSpeakerSrt}
            onChange={(e) => setIncludeSpeakerSrt(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#111827]"
          />
          <span>Sertakan Nama Tokoh pada ekspor .SRT</span>
        </label>
      </div>

      {/* Filter Bar */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul proyek atau isi naskah..."
            className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2 pl-9 pr-3 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
          />
        </div>

        <select
          value={seriesFilter}
          onChange={(e) => setSeriesFilter(e.target.value)}
          className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#111827] focus:border-[#111827] focus:outline-none"
        >
          <option value="all">Semua Seri</option>
          <option value="none">Tanpa Seri</option>
          {seriesList.map((s) => (
            <option key={s.id} value={s.id}>
              Seri: {s.name}
            </option>
          ))}
        </select>

        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#111827] focus:border-[#111827] focus:outline-none"
        >
          <option value="all">Semua Mode</option>
          <option value="single">Tunggal</option>
          <option value="narration">Narasi</option>
          <option value="custom_dialog">Custom</option>
        </select>

        <button
          type="button"
          onClick={() => setPinnedOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
            pinnedOnly
              ? 'border-[#111827] bg-[#111827] text-white'
              : 'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F3F4F6]'
          }`}
        >
          <Pin className="h-3.5 w-3.5" />
          <span>Pinned</span>
        </button>
      </div>

      {/* List Riwayat */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-[#F3F4F6]" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E5E7EB] p-12 text-center">
          <History className="mx-auto h-8 w-8 text-[#9CA3AF]" />
          <p className="mt-3 text-sm font-semibold text-[#111827]">
            Belum ada riwayat audio ditemukan
          </p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Buat audio di Studio TTS atau ubah filter pencarian Anda.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {projects.map((project) => (
            <div
              key={project.id}
              className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-[#D1D5DB]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {editingId === project.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onBlur={() => void handleSaveRename(project)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSaveRename(project);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="rounded-lg border border-[#111827] px-2 py-0.5 text-sm font-semibold text-[#111827] focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(project.id);
                          setEditingTitle(project.title);
                        }}
                        className="group inline-flex items-center gap-1.5 text-left text-sm font-semibold text-[#111827] hover:underline"
                      >
                        <span>{project.title}</span>
                        <Pencil className="h-3 w-3 text-[#9CA3AF] opacity-0 transition group-hover:opacity-100" />
                      </button>
                    )}

                    <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-[#111827]">
                      {MODE_LABELS[project.mode] ?? project.mode}
                    </span>

                    {project.series?.name && (
                      <span className="rounded-full border border-[#E5E7EB] px-2 py-0.5 text-[11px] text-[#6B7280]">
                        {project.series.name}
                      </span>
                    )}

                    {project.is_pinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#111827] px-2 py-0.5 text-[10px] font-medium text-white">
                        <Pin className="h-2.5 w-2.5 fill-current" />
                        Pinned
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#6B7280]">
                    {project.raw_script}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6B7280]">
                    <span>{new Date(project.created_at).toLocaleString('id-ID')}</span>
                    <span>·</span>
                    <span>Model: {project.model_id}</span>
                    <span>·</span>
                    <span>Durasi: {Number(project.duration_sec ?? 0).toFixed(1)}d</span>
                    <span>·</span>
                    <span>
                      {project.billed_chars.toLocaleString('id-ID')} /{' '}
                      {project.total_chars.toLocaleString('id-ID')} char ditagih
                    </span>
                    <span>·</span>
                    <span>Est. US${Number(project.estimated_cost_usd ?? 0).toFixed(4)}</span>
                  </div>
                </div>

                {/* Tombol Aksi */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void playProject(project, true)}
                    disabled={project.status !== 'completed'}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#111827] px-3 text-xs font-medium text-white transition hover:bg-[#1F2937] disabled:bg-[#D1D5DB]"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>Putar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      requestLoadProjectInStudio(project);
                      router.push('/studio');
                    }}
                    title="Muat ulang naskah ke Studio"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB]"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void fetchEntriesAndExport(project, 'copy')}
                    title="Copy Timestamp (.TXT)"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Copy</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void fetchEntriesAndExport(project, 'srt')}
                    title="Download Subtitle .SRT"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB]"
                  >
                    <Subtitles className="h-3.5 w-3.5" />
                    <span>.SRT</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void fetchEntriesAndExport(project, 'txt')}
                    title="Download Timeline .TXT"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>.TXT</span>
                  </button>

                  {project.signed_audio_url && (
                    <a
                      href={project.signed_audio_url}
                      download={`${project.title.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'voxstudio'}.mp3`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Download MP3"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>MP3</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleTogglePin(project)}
                    title={project.is_pinned ? 'Lepas Pin' : 'Pin / Kunci Versi'}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                      project.is_pinned
                        ? 'border-[#111827] bg-[#111827] text-white'
                        : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(project)}
                    disabled={project.is_pinned}
                    title={
                      project.is_pinned
                        ? 'Lepas Pin dulu sebelum menghapus'
                        : 'Hapus riwayat'
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#9CA3AF] transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-35"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {hasMore && (
            <button
              type="button"
              onClick={() => void fetchProjects(offset + LIMIT, true)}
              disabled={loadingMore}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white py-2.5 text-sm font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Muat Lebih Banyak</span>
            </button>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Hapus "${deleteTarget?.title}"?`}
        description="File MP3 final dan seluruh catatan timestamp proyek ini akan dihapus permanen."
        confirmLabel="Ya, Hapus Permanen"
        destructive
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
