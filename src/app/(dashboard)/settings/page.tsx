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
import type { ProviderId, ProviderSubscriptionInfo } from '@/types/database';

export default function SettingsPage() {
  const {
    keys,
    subscription,
    subscriptionLoading,
    refreshKeysAndQuota,
    refreshVoices,
  } = useVoxStudio();
  const { showToast } = useToast();

  // State ElevenLabs
  const [elevenInput, setElevenInput] = useState('');
  const [savingEleven, setSavingEleven] = useState(false);
  const [testingEleven, setTestingEleven] = useState(false);

  // State Google Gemini TTS
  const [geminiInput, setGeminiInput] = useState('');
  const [savingGemini, setSavingGemini] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);

  // Modal hapus & cleanup
  const [deleteProviderTarget, setDeleteProviderTarget] = useState<ProviderId | null>(null);
  const [deletingKey, setDeletingKey] = useState(false);
  const [cleaningCache, setCleaningCache] = useState(false);

  const elevenKey = keys.find((k) => k.provider === 'elevenlabs');
  const geminiKey = keys.find((k) => k.provider === 'gemini');

  const handleSaveKey = async (
    e: React.FormEvent,
    provider: 'elevenlabs' | 'gemini',
    rawKey: string
  ) => {
    e.preventDefault();
    const trimmed = rawKey.trim();
    if (!trimmed) return;

    const setSaving = provider === 'elevenlabs' ? setSavingEleven : setSavingGemini;
    setSaving(true);
    try {
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, apiKey: trimmed }),
      });
      const data = (await res.json()) as {
        error?: string;
        subscription?: ProviderSubscriptionInfo;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan API Key.');
      }

      if (provider === 'elevenlabs') setElevenInput('');
      else setGeminiInput('');

      await Promise.all([
        refreshKeysAndQuota('elevenlabs'),
        refreshVoices(true, provider),
      ]);

      showToast({
        type: 'success',
        title: `API Key ${provider === 'elevenlabs' ? 'ElevenLabs' : 'Google Gemini TTS'} berhasil dienkripsi & disimpan`,
        description:
          provider === 'elevenlabs' && data.subscription
            ? `Paket ${data.subscription.tier.toUpperCase()} · Sisa ${data.subscription.remainingChars.toLocaleString('id-ID')} karakter.`
            : 'Siap dipakai di Studio TTS (tidak menimpa API Key provider lain).',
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

  const handleTestConnection = async (
    provider: 'elevenlabs' | 'gemini',
    inlineKey: string
  ) => {
    const setTesting = provider === 'elevenlabs' ? setTestingEleven : setTestingGemini;
    setTesting(true);
    try {
      const res = await fetch('/api/keys/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          ...(inlineKey.trim() ? { apiKey: inlineKey.trim() } : {}),
        }),
      });
      const data = (await res.json()) as {
        connected?: boolean;
        subscription?: ProviderSubscriptionInfo;
        error?: string;
      };
      if (!res.ok || !data.connected) {
        throw new Error(data.error || 'Koneksi API gagal.');
      }
      await refreshKeysAndQuota('elevenlabs');
      showToast({
        type: 'success',
        title:
          provider === 'elevenlabs'
            ? 'Koneksi ElevenLabs valid'
            : 'Koneksi Google Gemini TTS valid',
        description:
          provider === 'elevenlabs' && data.subscription
            ? `Sisa kuota: ${data.subscription.remainingChars.toLocaleString('id-ID')} / ${data.subscription.characterLimit.toLocaleString('id-ID')} karakter.`
            : data.subscription?.licenseHint,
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
    if (!deleteProviderTarget) return;
    setDeletingKey(true);
    try {
      const res = await fetch(`/api/keys?provider=${encodeURIComponent(deleteProviderTarget)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Gagal menghapus API Key.');
      await refreshKeysAndQuota('elevenlabs');
      setDeleteProviderTarget(null);
      showToast({
        type: 'success',
        title: `API Key ${deleteProviderTarget === 'elevenlabs' ? 'ElevenLabs' : 'Google Gemini TTS'} dihapus`,
      });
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
          Anda dapat menyimpan API Key <strong>ElevenLabs</strong> dan{' '}
          <strong>Google Gemini TTS</strong> secara bersamaan. Setiap key dienkripsi terpisah
          menggunakan AES-256-GCM di server dan tidak pernah dikirim plain-text ke browser.
        </p>
      </div>

      {/* 1. ElevenLabs BYOK Card */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111827] text-white">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#111827]">ElevenLabs (Utama)</h2>
              <p className="text-xs text-[#6B7280]">
                Eleven v4, v4 Turbo, v3, Multilingual v2, Flash v2.5, & Text to Dialogue.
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
                onClick={() => void handleTestConnection('elevenlabs', '')}
                disabled={testingEleven}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6] disabled:opacity-50"
              >
                {testingEleven ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Test Connection</span>
              </button>

              <button
                type="button"
                onClick={() => setDeleteProviderTarget('elevenlabs')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus Key</span>
              </button>
            </div>
          </div>
        )}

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

        <form
          onSubmit={(e) => void handleSaveKey(e, 'elevenlabs', elevenInput)}
          className="mt-5 space-y-3"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">
              {elevenKey ? 'Ganti API Key ElevenLabs' : 'Masukkan API Key ElevenLabs'}
            </label>
            <input
              type="password"
              required
              value={elevenInput}
              onChange={(e) => setElevenInput(e.target.value)}
              placeholder="sk_..."
              autoComplete="off"
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={savingEleven || !elevenInput.trim()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {savingEleven && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{elevenKey ? 'Enkripsi & Ganti Key' : 'Enkripsi & Simpan Key'}</span>
            </button>

            {elevenInput.trim() && (
              <button
                type="button"
                onClick={() => void handleTestConnection('elevenlabs', elevenInput)}
                disabled={testingEleven}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
              >
                {testingEleven && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Uji Sebelum Simpan</span>
              </button>
            )}
          </div>
        </form>
      </div>

      {/* 2. Google Gemini TTS BYOK Card (Aktif Berdampingan!) */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111827] text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#111827]">
                Google Gemini TTS (Google AI Studio)
              </h2>
              <p className="text-xs text-[#6B7280]">
                Gemini 2.5 Flash TTS & Pro TTS · 30 suara resmi · Konversi MP3 44.1kHz otomatis
                tanpa FFmpeg.
              </p>
            </div>
          </div>

          {geminiKey && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                geminiKey.is_valid
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {geminiKey.is_valid ? 'Terverifikasi' : 'Perlu cek ulang'}
            </span>
          )}
        </div>

        {geminiKey && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5">
            <div>
              <p className="text-xs text-[#6B7280]">
                API Key Gemini tersimpan (terenkripsi AES-256-GCM)
              </p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-[#111827]">
                {geminiKey.key_hint}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTestConnection('gemini', '')}
                disabled={testingGemini}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6] disabled:opacity-50"
              >
                {testingGemini ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Test Connection</span>
              </button>

              <button
                type="button"
                onClick={() => setDeleteProviderTarget('gemini')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus Key</span>
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => void handleSaveKey(e, 'gemini', geminiInput)}
          className="mt-5 space-y-3"
        >
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">
              {geminiKey ? 'Ganti API Key Google Gemini' : 'Masukkan API Key Google Gemini'}
            </label>
            <input
              type="password"
              required
              value={geminiInput}
              onChange={(e) => setGeminiInput(e.target.value)}
              placeholder="AIza..."
              autoComplete="off"
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-[#6B7280]">
              Dapatkan gratis di{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[#111827] underline"
              >
                aistudio.google.com/apikey
              </a>
              . Tidak akan menimpa API Key ElevenLabs Anda.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={savingGemini || !geminiInput.trim()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {savingGemini && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{geminiKey ? 'Enkripsi & Ganti Key' : 'Enkripsi & Simpan Key'}</span>
            </button>

            {geminiInput.trim() && (
              <button
                type="button"
                onClick={() => void handleTestConnection('gemini', geminiInput)}
                disabled={testingGemini}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-sm font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
              >
                {testingGemini && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Uji Sebelum Simpan</span>
              </button>
            )}
          </div>
        </form>
      </div>

      {/* 3. OpenAI Modular Readiness */}
      <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#111827]">OpenAI TTS</h3>
          <span className="rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 text-[10px] font-medium text-[#6B7280]">
            Adapter Modular Siap
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
          Kontrak adapter sudah disiapkan di <code>lib/tts/providers/openai.ts</code> untuk
          aktivasi di rilis berikutnya.
        </p>
      </div>

      {/* 4. Smart Segment Cache Cleanup */}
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
        open={Boolean(deleteProviderTarget)}
        title={`Hapus API Key ${deleteProviderTarget === 'gemini' ? 'Google Gemini TTS' : 'ElevenLabs'}?`}
        description="API Key provider lain dan seluruh riwayat audio Anda tetap aman."
        confirmLabel="Ya, Hapus Key"
        destructive
        loading={deletingKey}
        onConfirm={handleDeleteKey}
        onCancel={() => setDeleteProviderTarget(null)}
      />
    </div>
  );
}
