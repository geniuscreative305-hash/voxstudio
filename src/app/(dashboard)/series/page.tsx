'use client';

import React, { useState } from 'react';
import {
  ChevronRight,
  Loader2,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { VoicePickerModal } from '@/components/studio/VoicePickerModal';
import { getModelsByProvider } from '@/lib/tts/catalog';
import { CHARACTER_COLORS } from '@/lib/script/parser';
import {
  DEFAULT_VOICE_SETTINGS,
  type CatalogVoice,
  type ProviderId,
  type SeriesCharacterRecord,
  type SeriesRecord,
} from '@/types/database';

export default function SeriesPage() {
  const { seriesList, seriesLoading, setSeriesList, refreshSeries } = useVoxStudio();
  const { showToast } = useToast();

  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newProvider, setNewProvider] = useState<ProviderId>('elevenlabs');
  const [newModel, setNewModel] = useState('eleven_v4');
  const [creatingSeries, setCreatingSeries] = useState(false);

  // Add character form
  const [charName, setCharName] = useState('');
  const [charIsNarrator, setCharIsNarrator] = useState(false);
  const [charColor, setCharColor] = useState<string>(CHARACTER_COLORS[1]);
  const [charVoice, setCharVoice] = useState<CatalogVoice | null>(null);
  const [voicePickerOpen, setVoicePickerOpen] = useState(false);
  const [savingChar, setSavingChar] = useState(false);

  // Confirm delete modal
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'series'; item: SeriesRecord }
    | { kind: 'character'; seriesId: string; item: SeriesCharacterRecord }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const activeSeries =
    seriesList.find((s) => s.id === selectedSeriesId) ?? seriesList[0] ?? null;

  const handleCreateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreatingSeries(true);
    try {
      const res = await fetch('/api/series', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || null,
          default_provider: newProvider,
          default_model_id: newModel,
        }),
      });
      const data = (await res.json()) as { series?: SeriesRecord; error?: string };
      if (!res.ok || !data.series) {
        throw new Error(data.error || 'Gagal membuat seri.');
      }
      setSeriesList((prev) => [data.series!, ...prev]);
      setSelectedSeriesId(data.series.id);
      setNewName('');
      setNewDesc('');
      showToast({ type: 'success', title: `Seri "${data.series.name}" dibuat` });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal membuat seri',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCreatingSeries(false);
    }
  };

  const handleAddCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSeries) return;
    if (!charName.trim() || !charVoice) {
      showToast({
        type: 'error',
        title: 'Lengkapi nama tokoh dan pilihan suara',
      });
      return;
    }

    setSavingChar(true);
    try {
      const res = await fetch(`/api/series/${activeSeries.id}/characters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          character_name: charName.trim(),
          is_narrator: charIsNarrator,
          color_hex: charIsNarrator ? '#111827' : charColor,
          provider: activeSeries.default_provider || 'elevenlabs',
          voice_id: charVoice.voice_id,
          voice_name: charVoice.name,
          model_id: activeSeries.default_model_id || 'eleven_v4',
          voice_settings: DEFAULT_VOICE_SETTINGS,
        }),
      });
      const data = (await res.json()) as {
        characters?: SeriesCharacterRecord[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan tokoh.');
      }
      await refreshSeries();
      setCharName('');
      setCharIsNarrator(false);
      setCharVoice(null);
      showToast({ type: 'success', title: 'Tokoh tersimpan di seri' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan tokoh',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingChar(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'series') {
        const res = await fetch(`/api/series/${deleteTarget.item.id}`, {
          method: 'DELETE',
        });
        if (!res.ok) throw new Error('Gagal menghapus seri.');
        setSeriesList((prev) => prev.filter((s) => s.id !== deleteTarget.item.id));
        if (selectedSeriesId === deleteTarget.item.id) setSelectedSeriesId('');
        showToast({ type: 'success', title: 'Seri berhasil dihapus' });
      } else {
        const res = await fetch(
          `/api/series/${deleteTarget.seriesId}/characters?characterId=${encodeURIComponent(
            deleteTarget.item.id
          )}`,
          { method: 'DELETE' }
        );
        if (!res.ok) throw new Error('Gagal menghapus tokoh.');
        await refreshSeries();
        showToast({ type: 'success', title: 'Tokoh dihapus dari seri' });
      }
      setDeleteTarget(null);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menghapus',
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
          Seri & Casting Tokoh
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          Simpan pasangan Tokoh + Suara + Model agar konsisten di seluruh episode.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Kolom Kiri: Buat Seri & Daftar Seri */}
        <div className="space-y-4 lg:col-span-4">
          <form
            onSubmit={(e) => void handleCreateSeries(e)}
            className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
          >
            <h2 className="text-sm font-semibold text-[#111827]">Buat Seri Baru</h2>
            <div className="mt-3 space-y-3">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Seri Cantilan"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Deskripsi singkat (opsional)"
                className="w-full rounded-lg border border-[#E5E7EB] px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
              />
              <select
                value={newProvider}
                onChange={(e) => {
                  const p = e.target.value as ProviderId;
                  setNewProvider(p);
                  const first = getModelsByProvider(p)[0];
                  if (first) setNewModel(first.id);
                }}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#111827] focus:outline-none"
              >
                <option value="elevenlabs">Provider: ElevenLabs</option>
                <option value="gemini">Provider: Google Gemini TTS</option>
              </select>
              <select
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#111827] focus:outline-none"
              >
                {getModelsByProvider(newProvider).map((m) => (
                  <option key={m.id} value={m.id}>
                    Default: {m.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={creatingSeries}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {creatingSeries ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>Tambah Seri</span>
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {seriesLoading ? (
              [1, 2].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-xl bg-[#F3F4F6]" />
              ))
            ) : seriesList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E5E7EB] p-5 text-center text-xs text-[#6B7280]">
                Belum ada seri. Buat seri pertama Anda di atas.
              </div>
            ) : (
              seriesList.map((s) => {
                const isSelected = activeSeries?.id === s.id;
                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedSeriesId(s.id)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition ${
                      isSelected
                        ? 'border-[#111827] bg-[#F9FAFB]'
                        : 'border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#111827]">{s.name}</p>
                      <p className="mt-0.5 text-xs text-[#6B7280]">
                        {(s.characters ?? []).length} tokoh tersimpan ·{' '}
                        {s.default_model_id || 'eleven_v4'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget({ kind: 'series', item: s });
                      }}
                      title="Hapus seri"
                      className="rounded-lg p-1.5 text-[#9CA3AF] transition hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Kolom Kanan: Detail Casting Tokoh */}
        <div className="lg:col-span-8">
          {!activeSeries ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] p-12 text-center">
              <Users className="h-8 w-8 text-[#9CA3AF]" />
              <p className="mt-3 text-sm font-medium text-[#111827]">
                Pilih atau buat Seri terlebih dahulu
              </p>
              <p className="mt-1 text-xs text-[#6B7280]">
                Casting tokoh yang tersimpan akan otomatis terisi di Studio TTS.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[#111827]">
                      {activeSeries.name}
                    </h2>
                    {activeSeries.description && (
                      <p className="mt-0.5 text-xs text-[#6B7280]">
                        {activeSeries.description}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-[#F3F4F6] px-2.5 py-1 text-xs font-medium text-[#111827]">
                    Model default: {activeSeries.default_model_id || 'eleven_v4'}
                  </span>
                </div>

                {/* Form Tambah / Update Tokoh */}
                <form
                  onSubmit={(e) => void handleAddCharacter(e)}
                  className="mt-5 grid gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 sm:grid-cols-2"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#111827]">
                      Nama Tokoh
                    </label>
                    <input
                      type="text"
                      required
                      value={charName}
                      onChange={(e) => setCharName(e.target.value)}
                      placeholder="Contoh: Narator, Dede, Fikri"
                      className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#111827]">
                      Suara Pengisi
                    </label>
                    <button
                      type="button"
                      onClick={() => setVoicePickerOpen(true)}
                      className="flex w-full items-center justify-between rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-left text-sm transition hover:bg-[#F3F4F6]"
                    >
                      <span
                        className={`truncate ${
                          charVoice ? 'font-medium text-[#111827]' : 'text-[#9CA3AF]'
                        }`}
                      >
                        {charVoice ? charVoice.name : 'Pilih dari katalog / favorit...'}
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#9CA3AF]" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#111827]">
                      <input
                        type="checkbox"
                        checked={charIsNarrator}
                        onChange={(e) => {
                          setCharIsNarrator(e.target.checked);
                          if (e.target.checked && !charName.trim()) {
                            setCharName('Narator');
                          }
                        }}
                        className="h-3.5 w-3.5 accent-[#111827]"
                      />
                      <span>Tandai sebagai Narator</span>
                    </label>

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-[#6B7280]">Warna badge:</span>
                      {CHARACTER_COLORS.slice(0, 7).map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setCharColor(hex)}
                          className={`h-5 w-5 rounded-full transition ${
                            charColor === hex ? 'ring-2 ring-[#111827] ring-offset-1' : ''
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Pilih warna ${hex}`}
                        />
                      ))}
                    </div>

                    <button
                      type="submit"
                      disabled={savingChar}
                      className="ml-auto inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1D4ED8] disabled:opacity-50"
                    >
                      {savingChar ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" />
                      )}
                      <span>Simpan Tokoh</span>
                    </button>
                  </div>
                </form>

                {/* Daftar Tokoh Tersimpan */}
                <div className="mt-5">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#6B7280]">
                    Daftar Tokoh ({(activeSeries.characters ?? []).length})
                  </h3>

                  {(activeSeries.characters ?? []).length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#E5E7EB] p-6 text-center text-xs text-[#6B7280]">
                      Belum ada tokoh di seri ini. Tambahkan tokoh di form atas atau simpan
                      langsung dari Studio TTS.
                    </p>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {(activeSeries.characters ?? []).map((ch) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white p-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: ch.color_hex || '#111827' }}
                              />
                              <p className="truncate text-sm font-semibold text-[#111827]">
                                {ch.character_name}
                              </p>
                              {ch.is_narrator && (
                                <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-medium text-[#6B7280]">
                                  Narator
                                </span>
                              )}
                            </div>
                            <p className="mt-1 truncate text-xs text-[#6B7280]">
                              Suara: <strong className="text-[#111827]">{ch.voice_name}</strong>
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                kind: 'character',
                                seriesId: activeSeries.id,
                                item: ch,
                              })
                            }
                            className="rounded-lg p-1.5 text-[#9CA3AF] transition hover:bg-red-50 hover:text-red-600"
                            title="Hapus tokoh"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <VoicePickerModal
        open={voicePickerOpen}
        provider={activeSeries?.default_provider || 'elevenlabs'}
        title="Pilih Suara untuk Tokoh Seri"
        selectedVoiceId={charVoice?.voice_id}
        onSelect={(voice) => setCharVoice(voice)}
        onClose={() => setVoicePickerOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'series'
            ? `Hapus Seri "${deleteTarget.item.name}"?`
            : `Hapus Tokoh "${deleteTarget?.item.character_name}"?`
        }
        description={
          deleteTarget?.kind === 'series'
            ? 'Semua casting tokoh dan aturan kamus pelafalan khusus seri ini juga akan terhapus. Riwayat audio tetap aman.'
            : 'Tokoh ini akan dihapus dari daftar casting seri.'
        }
        confirmLabel="Ya, Hapus"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
