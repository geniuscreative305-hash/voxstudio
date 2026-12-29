'use client';

import React, { useMemo, useState } from 'react';
import { BookOpen, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { applyPronunciationGlossary } from '@/lib/script/glossary';
import type { GlossaryRuleRecord } from '@/types/database';

export default function GlossaryPage() {
  const { glossaryRules, glossaryLoading, setGlossaryRules, seriesList } = useVoxStudio();
  const { showToast } = useToast();

  // Form tambah aturan
  const [scopeSeriesId, setScopeSeriesId] = useState<string>('');
  const [sourceTerm, setSourceTerm] = useState('');
  const [replacementText, setReplacementText] = useState('');
  const [isCaseSensitive, setIsCaseSensitive] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Filter & live test
  const [search, setSearch] = useState('');
  const [filterScope, setFilterScope] = useState<string>('all');
  const [testSentence, setTestSentence] = useState(
    'Anak-anak Cantilan sedang belajar Next.js dan mengecek data PDDikti.'
  );
  const [testSeriesId, setTestSeriesId] = useState<string>('');

  // Confirm delete
  const [deleteTarget, setDeleteTarget] = useState<GlossaryRuleRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const seriesNameMap = useMemo(
    () => new Map(seriesList.map((s) => [s.id, s.name])),
    [seriesList]
  );

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return glossaryRules.filter((r) => {
      if (filterScope === 'global' && r.series_id !== null) return false;
      if (filterScope !== 'all' && filterScope !== 'global' && r.series_id !== filterScope) {
        return false;
      }
      if (q) {
        const hay = `${r.source_term} ${r.replacement_text} ${r.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [glossaryRules, search, filterScope]);

  const liveTestResult = useMemo(
    () => applyPronunciationGlossary(testSentence, glossaryRules, testSeriesId || null),
    [testSentence, glossaryRules, testSeriesId]
  );

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceTerm.trim() || !replacementText.trim()) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/glossary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          series_id: scopeSeriesId || null,
          source_term: sourceTerm.trim(),
          replacement_text: replacementText.trim(),
          is_case_sensitive: isCaseSensitive,
          is_active: true,
          notes: notes.trim() || null,
        }),
      });
      const data = (await res.json()) as { rule?: GlossaryRuleRecord; error?: string };
      if (!res.ok || !data.rule) {
        throw new Error(data.error || 'Gagal menambah aturan kamus.');
      }
      setGlossaryRules((prev) => [data.rule!, ...prev]);
      setSourceTerm('');
      setReplacementText('');
      setNotes('');
      showToast({
        type: 'success',
        title: 'Aturan pelafalan ditambahkan',
        description: `"${data.rule.source_term}" → "${data.rule.replacement_text}"`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan aturan',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Optimistic UI toggle aktif/nonaktif aturan kamus
  const handleToggleActive = async (rule: GlossaryRuleRecord) => {
    const nextActive = !rule.is_active;
    setGlossaryRules((prev) =>
      prev.map((r) => (r.id === rule.id ? { ...r, is_active: nextActive } : r))
    );
    try {
      const res = await fetch(`/api/glossary/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setGlossaryRules((prev) =>
        prev.map((r) => (r.id === rule.id ? { ...r, is_active: !nextActive } : r))
      );
      showToast({ type: 'error', title: 'Gagal mengubah status aturan' });
    }
  };

  const handleDeleteRule = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/glossary/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus aturan.');
      setGlossaryRules((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast({ type: 'success', title: 'Aturan pelafalan dihapus' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menghapus aturan',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight text-[#111827]">
          Kamus Pelafalan (Pronunciation Glossary)
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          Berjalan otomatis di tahap preprocessing TTS tanpa mengubah naskah asli maupun hasil
          ekspor subtitle .SRT/.TXT. Prioritas: Aturan Seri aktif → Aturan Global.
        </p>
      </div>

      {/* Form Tambah Aturan */}
      <form
        onSubmit={(e) => void handleCreateRule(e)}
        className="mb-6 rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
      >
        <h2 className="text-sm font-semibold text-[#111827]">Tambah Aturan Pelafalan Baru</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">
              Kata Sumber (Di Naskah)
            </label>
            <input
              type="text"
              required
              value={sourceTerm}
              onChange={(e) => setSourceTerm(e.target.value)}
              placeholder="Contoh: Cantilan / Next.js"
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">
              Ejaan Pelafalan (Ke TTS)
            </label>
            <input
              type="text"
              required
              value={replacementText}
              onChange={(e) => setReplacementText(e.target.value)}
              placeholder="Contoh: Can-ti-lan / Neks Jey Es"
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">Cakupan</label>
            <select
              value={scopeSeriesId}
              onChange={(e) => setScopeSeriesId(e.target.value)}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#111827] focus:outline-none"
            >
              <option value="">Global (Semua Proyek)</option>
              {seriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  Seri: {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#111827]">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Mis. istilah lokal / singkatan"
              className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#111827]">
            <input
              type="checkbox"
              checked={isCaseSensitive}
              onChange={(e) => setIsCaseSensitive(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#111827]"
            />
            <span>Case-sensitive (bedakan huruf besar/kecil)</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Simpan Aturan</span>
          </button>
        </div>
      </form>

      {/* Simulasi Uji Cepat Kamus */}
      <div className="mb-6 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#111827]">
            Uji Langsung Hasil Preprocessing Kamus
          </p>
          <select
            value={testSeriesId}
            onChange={(e) => setTestSeriesId(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs text-[#111827]"
          >
            <option value="">Uji aturan Global saja</option>
            {seriesList.map((s) => (
              <option key={s.id} value={s.id}>
                Uji Seri: {s.name} + Global
              </option>
            ))}
          </select>
        </div>
        <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
          <textarea
            rows={2}
            value={testSentence}
            onChange={(e) => setTestSentence(e.target.value)}
            className="w-full rounded-lg border border-[#E5E7EB] bg-white p-2.5 text-xs leading-relaxed text-[#111827] focus:border-[#111827] focus:outline-none"
          />
          <div className="rounded-lg border border-[#E5E7EB] bg-white p-2.5 text-xs leading-relaxed text-[#111827]">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">
              Hasil ke API TTS ({liveTestResult.matches.length} aturan cocok):
            </p>
            <p className="mt-1">{liveTestResult.processedText}</p>
          </div>
        </div>
      </div>

      {/* Filter & Daftar Aturan */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E5E7EB] p-3.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kata sumber atau ejaan pelafalan..."
              className="w-full rounded-lg border border-[#E5E7EB] bg-white py-1.5 pl-9 pr-3 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <select
            value={filterScope}
            onChange={(e) => setFilterScope(e.target.value)}
            className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-sm text-[#111827] focus:border-[#111827] focus:outline-none"
          >
            <option value="all">Semua Cakupan</option>
            <option value="global">Global</option>
            {seriesList.map((s) => (
              <option key={s.id} value={s.id}>
                Seri: {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="divide-y divide-[#E5E7EB]">
          {glossaryLoading ? (
            <div className="space-y-2 p-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-[#F3F4F6]" />
              ))}
            </div>
          ) : filteredRules.length === 0 ? (
            <div className="p-10 text-center">
              <BookOpen className="mx-auto h-7 w-7 text-[#9CA3AF]" />
              <p className="mt-2 text-sm font-medium text-[#111827]">
                Belum ada aturan kamus pelafalan
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Tambahkan kata lokal, nama tokoh, atau singkatan agar selalu dilafalkan akurat.
              </p>
            </div>
          ) : (
            filteredRules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-[#F9FAFB]"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#111827]">
                      {rule.source_term}
                    </span>
                    <span className="text-xs text-[#9CA3AF]">→</span>
                    <span className="rounded-md bg-[#F3F4F6] px-2 py-0.5 text-sm font-medium text-[#111827]">
                      {rule.replacement_text}
                    </span>
                    <span className="rounded-full border border-[#E5E7EB] px-2 py-0.5 text-[11px] text-[#6B7280]">
                      {rule.series_id
                        ? `Seri: ${seriesNameMap.get(rule.series_id) ?? 'Seri'}`
                        : 'Global'}
                    </span>
                    {rule.is_case_sensitive && (
                      <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-medium text-[#6B7280]">
                        Aa
                      </span>
                    )}
                  </div>
                  {rule.notes && (
                    <p className="mt-0.5 text-xs text-[#6B7280]">{rule.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(rule)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      rule.is_active
                        ? 'bg-[#111827] text-white'
                        : 'bg-[#F3F4F6] text-[#6B7280]'
                    }`}
                  >
                    {rule.is_active ? 'Aktif' : 'Nonaktif'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(rule)}
                    className="rounded-lg p-1.5 text-[#9CA3AF] transition hover:bg-red-50 hover:text-red-600"
                    title="Hapus aturan"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Hapus aturan "${deleteTarget?.source_term}"?`}
        description="Penghapusan aturan akan mengubah content_hash segmen terdampak pada render berikutnya."
        confirmLabel="Ya, Hapus"
        destructive
        loading={deleting}
        onConfirm={handleDeleteRule}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
