'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Loader2,
  Pin,
  Play,
  Search,
} from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import type { ProjectRecord } from '@/types/database';

const MODE_LABELS: Record<string, string> = {
  single: 'Tunggal',
  narration: 'Narasi',
  custom_dialog: 'Custom',
};

interface StudioHistoryPanelProps {
  onLoadIntoEditor: (project: ProjectRecord) => void;
}

export function StudioHistoryPanel({ onLoadIntoEditor }: StudioHistoryPanelProps) {
  const { playProject, historyRefreshNonce, bumpHistoryRefresh } = useVoxStudio();
  const { showToast } = useToast();

  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [search, setSearch] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const LIMIT = 10;

  const fetchPage = useCallback(
    async (nextOffset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          limit: String(LIMIT),
          offset: String(nextOffset),
        });
        if (search.trim()) params.set('search', search.trim());
        if (pinnedOnly) params.set('pinned', 'true');

        const res = await fetch(`/api/projects?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          projects: ProjectRecord[];
          hasMore: boolean;
        };
        setProjects((prev) =>
          append ? [...prev, ...(data.projects ?? [])] : data.projects ?? []
        );
        setHasMore(Boolean(data.hasMore));
        setOffset(nextOffset);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, pinnedOnly]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchPage(0, false);
    }, 220);
    return () => clearTimeout(timer);
  }, [fetchPage, historyRefreshNonce]);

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
    } catch {
      setProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, is_pinned: !nextPinned } : p))
      );
      showToast({ type: 'error', title: 'Gagal mengubah Pin' });
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-[#E5E7EB] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari riwayat audio..."
            className="w-full rounded-lg border border-[#E5E7EB] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setPinnedOnly((v) => !v)}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            pinnedOnly
              ? 'border-[#111827] bg-[#111827] text-white'
              : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Pin className="h-3 w-3" />
          <span>Hanya yang di-Pin</span>
        </button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-[#F3F4F6]" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E5E7EB] p-6 text-center">
            <p className="text-xs font-medium text-[#111827]">Belum ada riwayat audio</p>
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Hasil audio yang Anda buat akan muncul otomatis di sini.
            </p>
          </div>
        ) : (
          <>
            {projects.map((project) => (
              <div
                key={project.id}
                className="rounded-xl border border-[#E5E7EB] bg-white p-3 transition hover:border-[#D1D5DB] hover:bg-[#F9FAFB]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#111827]">
                      {project.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#6B7280]">
                      {project.raw_script}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTogglePin(project)}
                    title={project.is_pinned ? 'Lepas Pin' : 'Pin versi'}
                    className={`rounded-lg p-1 transition ${
                      project.is_pinned
                        ? 'text-[#111827]'
                        : 'text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#111827]'
                    }`}
                  >
                    <Pin className={`h-3.5 w-3.5 ${project.is_pinned ? 'fill-current' : ''}`} />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 text-[10px] text-[#6B7280]">
                    <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 font-medium text-[#111827]">
                      {MODE_LABELS[project.mode] ?? project.mode}
                    </span>
                    <span>{Number(project.duration_sec ?? 0).toFixed(1)}d</span>
                    <span>·</span>
                    <span>{project.total_chars} char</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onLoadIntoEditor(project)}
                      title="Muat naskah ke editor"
                      className="rounded-lg p-1.5 text-[#6B7280] transition hover:bg-[#E5E7EB]/60 hover:text-[#111827]"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void playProject(project, true)}
                      disabled={project.status !== 'completed'}
                      title="Putar audio"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[#111827] text-white transition hover:bg-[#1F2937] disabled:bg-[#D1D5DB]"
                    >
                      <Play className="ml-0.5 h-3 w-3 fill-current" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {hasMore && (
              <button
                type="button"
                onClick={() => void fetchPage(offset + LIMIT, true)}
                disabled={loadingMore}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white py-2 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Muat Lebih Banyak</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
