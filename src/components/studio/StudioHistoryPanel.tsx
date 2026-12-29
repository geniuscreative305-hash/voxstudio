'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Loader2, Pin, Play, Search } from 'lucide-react';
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
  const {
    recentProjects,
    recentProjectsTotal,
    recentProjectsLoading,
    playProject,
    patchCachedProject,
    historyRefreshNonce,
    bumpHistoryRefresh,
  } = useVoxStudio();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const isDefaultView = !search.trim() && !pinnedOnly;

  const [filteredProjects, setFilteredProjects] = useState<ProjectRecord[]>(recentProjects);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(recentProjectsTotal > recentProjects.length);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const LIMIT = 10;

  // Sinkron instan 0ms saat default view
  useEffect(() => {
    if (isDefaultView) {
      setFilteredProjects(recentProjects);
      setHasMore(recentProjectsTotal > recentProjects.length);
      setOffset(0);
    }
  }, [isDefaultView, recentProjects, recentProjectsTotal]);

  const fetchPage = useCallback(
    async (nextOffset: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else if (!isDefaultView || recentProjects.length === 0) setLoading(true);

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
        setFilteredProjects((prev) =>
          append ? [...prev, ...(data.projects ?? [])] : data.projects ?? []
        );
        setHasMore(Boolean(data.hasMore));
        setOffset(nextOffset);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, pinnedOnly, isDefaultView, recentProjects.length]
  );

  useEffect(() => {
    // Jika default view & cache sudah tersedia, tidak perlu fetch ulang saat tab dibuka
    if (isDefaultView && recentProjects.length > 0 && historyRefreshNonce === 0) {
      return;
    }
    const timer = setTimeout(() => {
      void fetchPage(0, false);
    }, isDefaultView ? 50 : 220);
    return () => clearTimeout(timer);
  }, [fetchPage, historyRefreshNonce, isDefaultView, recentProjects.length]);

  const handleTogglePin = async (project: ProjectRecord) => {
    const nextPinned = !project.is_pinned;
    setFilteredProjects((prev) =>
      prev.map((p) => (p.id === project.id ? { ...p, is_pinned: nextPinned } : p))
    );
    patchCachedProject(project.id, { is_pinned: nextPinned });
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_pinned: nextPinned }),
      });
      if (!res.ok) throw new Error();
      bumpHistoryRefresh();
    } catch {
      setFilteredProjects((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, is_pinned: !nextPinned } : p))
      );
      patchCachedProject(project.id, { is_pinned: !nextPinned });
      showToast({ type: 'error', title: 'Gagal mengubah Pin' });
    }
  };

  const showSkeleton = loading || (isDefaultView && recentProjectsLoading && filteredProjects.length === 0);

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari riwayat audio..."
            className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2 pl-8 pr-2.5 text-xs text-[#0F172A] placeholder-[#94A3B8] focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => setPinnedOnly((v) => !v)}
          className={`inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
            pinnedOnly
              ? 'border-[#2563EB] bg-[#2563EB] text-white'
              : 'border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <Pin className="h-3 w-3" />
          <span>Hanya yang di-Pin</span>
        </button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {showSkeleton ? (
          <div className="space-y-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-[#F1F5F9]" />
            ))}
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] p-6 text-center">
            <p className="text-xs font-semibold text-[#0F172A]">Belum ada riwayat audio</p>
            <p className="mt-1 text-[11px] text-[#64748B]">
              Hasil audio yang Anda buat akan muncul otomatis di sini.
            </p>
          </div>
        ) : (
          <>
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                className="rounded-xl border border-[#E2E8F0] bg-white p-3 transition hover:border-[#BFDBFE] hover:bg-[#F8FAFC]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#0F172A]">
                      {project.title}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#64748B]">
                      {project.raw_script}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTogglePin(project)}
                    title={project.is_pinned ? 'Lepas Pin' : 'Pin versi'}
                    className={`rounded-lg p-1.5 transition ${
                      project.is_pinned
                        ? 'text-[#2563EB]'
                        : 'text-[#94A3B8] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                    }`}
                  >
                    <Pin className={`h-3.5 w-3.5 ${project.is_pinned ? 'fill-current' : ''}`} />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 text-[10px] text-[#64748B]">
                    <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 font-medium text-[#1D4ED8]">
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
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void playProject(project, true)}
                      disabled={project.status !== 'completed'}
                      title="Putar audio"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2563EB] text-white transition hover:bg-[#1D4ED8] disabled:bg-[#CBD5E1]"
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
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white py-2 text-xs font-medium text-[#0F172A] transition hover:bg-[#F8FAFC] disabled:opacity-50"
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
