'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import type { ProviderSubscriptionInfo } from '@/types/database';

export default function SettingsPage() {
  const {
    keys,
    subscription,
    subscriptionLoading,
    refreshKeysAndQuota,
    refreshVoices,
  } = useVoxStudio();
  const { showToast } = useToast();

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingKey, setDeletingKey] = useState(false);
  const [cleaningCache, setCleaningCache] = useState(false);

  const elevenKey = keys.find((k) => k.provider === 'elevenlabs');

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) return;

    setSaving(true);
    try {
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'elevenlabs',
          apiKey: apiKeyInput.trim(),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        subscription?: ProviderSubscriptionInfo;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan API Key.');
      }

      setApiKeyInput('');
      await Promise.all([refreshKeysAndQuota('elevenlabs'), refreshVoices(true)]);
      showToast({
        type: 'success',
        title: 'API Key berhasil dienkripsi & disimpan',
        description: data.subscription
          ? `Paket ${data.subscription.tier.toUpperCase()} · Sisa ${data.subscription.remainingChars.toLocaleString('id-ID')} karakter.`
          : undefined,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan API Key',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const res = await fetch('/api/keys/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'elevenlabs',
          ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        }),
      });
      const data = (await res.json()) as {
        connected?: boolean;
        subscription?: ProviderSubscriptionInfo;
        error?: string;
      };
      if (!res.ok || !data.connected) {
        throw new Error(data.error || 'Koneksi ke ElevenLabs gagal.');
      }
      await refreshKeysAndQuota('elevenlabs');
      showToast({
        type: 'success',
        title: 'Koneksi ElevenLabs valid',
        description: data.subscription
          ? `Sisa kuota: ${data.subscription.remainingChars.toLocaleString('id-ID')} / ${data.subscription.characterLimit.toLocaleString('id-ID')} karakter.`
          : undefined,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Test Connection gagal',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleDeleteKey = async () => {
    setDeletingKey(true);
    try {
      const res = await fetch('/api/keys?provider=elevenlabs', { method: 'DELETE' });
      if (!res.ok) throw new Error('Gagal menghapus API Key.');
      await refreshKeysAndQuota('elevenlabs');
      setDeleteModalOpen(false);
      showToast({ type: 'success', title: 'API Key ElevenLabs dihapus' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menghapus API Key',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingKey(false);
    }
  };

  const handleCleanupCache = async () => {
    setCleaningCache(true);
    try {
      const res = await fetch('/api/cron/cleanup-segments', { method: 'POST' });
      const data = (await res.json()) as {
        removedFiles?: number;
        clearedRows?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Gagal membersihkan cache.');
      showToast({
        type: 'success',
        title: 'Pembersihan cache segmen selesai',
        description: `${data.removedFiles ?? 0} file segmen kedaluwarsa dihapus. File MP3 final & proyek ter-pin tetap aman.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal membersihkan cache',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCleaningCache(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 lg:px-8">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#111827]">
          Pengaturan API Key (BYOK) & Storage
        </h1>
        <p className="mt-1 text-sm text-[#6B7280]">
          API Key Anda dienkripsi di server menggunakan AES-256-GCM dan tidak pernah disimpan
          dalam plain-text maupun dikirim kembali ke browser.
        </p>
      </div>

      {/* ElevenLabs BYOK Card */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111827] text-white">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#111827]">ElevenLabs (Utama)</h2>
              <p className="text-xs text-[#6B7280]">
                Mendukung Eleven v4, v4 Turbo, v3, Multilingual v2, Flash v2.5, & Text to Dialogue.
              </p>
            </div>
          </div>

          {elevenKey && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                elevenKey.is_valid
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {elevenKey.is_valid ? 'Terverifikasi' : 'Perlu cek ulang'}
            </span>
          )}
        </div>

        {/* Status Key Tersimpan (Masked Only) */}
        {elevenKey && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5">
            <div>
              <p className="text-xs text-[#6B7280]">API Key tersimpan (terenkripsi AES-256-GCM)</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827]">
                {elevenKey.key_hint}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTestConnection()}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6] disabled:opacity-50"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Test Connection</span>
              </button>

              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus Key</span>
              </button>
            </div>
          </div>
        )}

        {/* Info Kuota & Indikator Lisensi */}
        {!subscriptionLoading && subscription && subscription.isValid && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#E5E7EB] p-3.5">
              <p className="text-xs text-[#6B7280]">Sisa Kuota Karakter</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-[#111827]">
                {subscription.remainingChars.toLocaleString('id-ID')}
                <span className="ml-1 text-xs font-normal text-[#6B7280]">
                  / {subscription.characterLimit.toLocaleString('id-ID')}
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] p-3.5">
              <div className="flex items-center gap-1.5">
                {subscription.isPaid ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#111827]" />
                )}
                <p className="text-xs font-semibold text-[#111827]">
                  {subscription.licenseBadge}
                </p>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                {subscription.licenseHint}
              </p>
            </div>
          </div>
        )}

        {/* Form Simpan / Ganti Key */}
        <form onSubmit={(e) => void handleSaveKey(e)} className="mt-5 space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">
              {elevenKey ? 'Ganti API Key ElevenLabs' : 'Masukkan API Key ElevenLabs'}
            </label>
            <input
              type="password"
              required
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="sk_..."
              autoComplete="off"
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saving || !apiKeyInput.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1F2937] disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{elevenKey ? 'Enkripsi & Ganti Key' : 'Enkripsi & Simpan Key'}</span>
            </button>

            {apiKeyInput.trim() && (
              <button
                type="button"
                onClick={() => void handleTestConnection()}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
              >
                {testing && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Uji Sebelum Simpan</span>
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Multi-Provider Modular Readiness */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#111827]">OpenAI TTS</h3>
            <span className="rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 text-[10px] font-medium text-[#6B7280]">
              Adapter Modular Siap
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280]">
            Kontrak adapter sudah disiapkan di <code>lib/tts/providers/openai.ts</code> untuk
            aktivasi pasca-MVP.
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#111827]">Google Gemini TTS</h3>
            <span className="rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 text-[10px] font-medium text-[#6B7280]">
              Adapter Modular Siap
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280]">
            Kontrak adapter sudah disiapkan di <code>lib/tts/providers/gemini.ts</code> untuk
            aktivasi pasca-MVP.
          </p>
        </div>
      </div>

      {/* Smart Segment Cache Cleanup */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Auto-Clean Cache Segmen (TTL 7 Hari)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
              Cache potongan segmen di folder <code>segments/</code> dibersihkan otomatis harian
              oleh Vercel Cron setelah 7 hari. File MP3 final di <code>finals/</code> dan proyek
              yang di-Pin tidak akan pernah tersentuh.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCleanupCache()}
            disabled={cleaningCache}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
          >
            {cleaningCache ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            <span>Bersihkan Cache Segmen</span>
          </button>
        </div>
      </div>

      <ConfirmModal
        open={deleteModalOpen}
        title="Hapus API Key ElevenLabs?"
        description="Anda tidak akan bisa merender audio baru sampai menyimpan API Key lagi. Riwayat audio yang sudah jadi tetap aman."
        confirmLabel="Ya, Hapus Key"
        destructive
        loading={deletingKey}
        onConfirm={handleDeleteKey}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}
