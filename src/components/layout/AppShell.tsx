'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AudioWaveform,
  BookOpen,
  History,
  KeyRound,
  LogOut,
  Mic,
  MoreHorizontal,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { StickyAudioPlayer } from './StickyAudioPlayer';
import { createClient } from '@/lib/supabase/client';

const NAV_ITEMS = [
  { href: '/studio', label: 'Studio TTS', shortLabel: 'Studio', icon: AudioWaveform },
  { href: '/series', label: 'Seri & Tokoh', shortLabel: 'Seri', icon: Users },
  { href: '/glossary', label: 'Kamus Pelafalan', shortLabel: 'Kamus', icon: BookOpen },
  { href: '/voices', label: 'Suara Favorit', shortLabel: 'Suara', icon: Star },
  { href: '/history', label: 'Riwayat Audio', shortLabel: 'Riwayat', icon: History },
  { href: '/settings', label: 'Pengaturan API Key', shortLabel: 'API Key', icon: KeyRound },
] as const;

// 4 Tab utama + 1 tab "Lainnya" = 5 tab maksimal sesuai standar Android/iOS ui-ux-pro-max
const MOBILE_PRIMARY_TABS = [
  { href: '/studio', label: 'Studio', icon: AudioWaveform },
  { href: '/series', label: 'Seri', icon: Users },
  { href: '/glossary', label: 'Kamus', icon: BookOpen },
  { href: '/history', label: 'Riwayat', icon: History },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    userEmail,
    subscription,
    subscriptionLoading,
    hasKeyForProvider,
    activePlayer,
  } = useVoxStudio();
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  const hasElevenKey = hasKeyForProvider('elevenlabs');
  const hasGeminiKey = hasKeyForProvider('gemini');
  const hasActiveMobilePlayer = Boolean(activePlayer.project);

  // Prefetch seluruh 6 rute utama agar perpindahan antar menu 0ms instan
  useEffect(() => {
    for (const item of NAV_ITEMS) {
      router.prefetch(item.href);
    }
  }, [router]);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const quotaUsedPct =
    subscription && subscription.characterLimit > 0
      ? Math.min(
          100,
          Math.round((subscription.characterCount / subscription.characterLimit) * 100)
        )
      : 0;

  const isMoreRouteActive =
    pathname.startsWith('/voices') || pathname.startsWith('/settings');

  const quotaCard = (
    <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {subscriptionLoading ? (
        <div className="space-y-2">
          <div className="h-3.5 w-24 animate-pulse rounded bg-[#F1F5F9]" />
          <div className="h-2 w-full animate-pulse rounded bg-[#F1F5F9]" />
          <div className="h-3 w-32 animate-pulse rounded bg-[#F1F5F9]" />
        </div>
      ) : subscription && subscription.isValid ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              Kuota ElevenLabs
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                subscription.isPaid
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70'
                  : 'bg-[#EFF6FF] text-[#1D4ED8] ring-1 ring-[#BFDBFE]'
              }`}
            >
              {subscription.isPaid ? (
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3 w-3" aria-hidden="true" />
              )}
              {subscription.tier.toUpperCase()}
            </span>
          </div>

          <div>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-semibold tabular-nums text-[#0F172A]">
                {subscription.remainingChars.toLocaleString('id-ID')}
              </span>
              <span className="text-[11px] tabular-nums text-[#64748B]">
                / {subscription.characterLimit.toLocaleString('id-ID')} char
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#0F172A] transition-all duration-300"
                style={{ width: `${quotaUsedPct}%` }}
              />
            </div>
          </div>

          <p
            className={`text-[11px] leading-snug ${
              subscription.isPaid ? 'text-emerald-700' : 'text-[#64748B]'
            }`}
          >
            {subscription.isPaid
              ? 'Commercial License Aktif (hindari fitur beta untuk produksi komersial).'
              : 'Nonkomersial - Cantumkan elevenlabs.io atau 11.ai saat publikasi.'}
          </p>

          {hasGeminiKey && (
            <div className="flex items-center gap-1.5 border-t border-[#E2E8F0] pt-2 text-[11px] font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Google Gemini TTS juga aktif</span>
            </div>
          )}
        </div>
      ) : hasGeminiKey ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              Google Gemini TTS
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              AKTIF
            </span>
          </div>
          <p className="text-[11px] leading-snug text-[#64748B]">
            API Key Gemini terhubung. Anda juga dapat menambahkan ElevenLabs di Pengaturan.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#0F172A]">
            {hasElevenKey ? 'Koneksi API belum terverifikasi' : 'API Key belum diatur'}
          </p>
          <p className="text-[11px] leading-snug text-[#64748B]">
            Hubungkan API Key ElevenLabs atau Google Gemini TTS untuk mulai membuat audio.
          </p>
          <Link
            href="/settings"
            prefetch
            onClick={() => setMoreSheetOpen(false)}
            className="inline-flex min-h-[36px] w-full items-center justify-center rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#1D4ED8]"
          >
            Atur API Key
          </Link>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-[#0F172A]">
      {/* Desktop Sidebar (248px — Classic Porcelain + Cobalt Accent) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-[#E2E8F0] bg-[#F8FAFC] lg:block">
        <div className="flex h-full flex-col justify-between">
          <div>
            {/* Brand Header */}
            <div className="flex h-14 items-center justify-between border-b border-[#E2E8F0] bg-white/80 px-4 backdrop-blur-xs">
              <Link href="/studio" prefetch className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#0F172A] to-[#2563EB] text-white shadow-xs">
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <span className="block text-[15px] font-bold tracking-tight text-[#0F172A]">
                    VoxStudio
                  </span>
                  <span className="block text-[10px] font-medium leading-none text-[#64748B]">
                    AI Voice Studio
                  </span>
                </div>
              </Link>
            </div>

            {/* Primary Navigation */}
            <nav className="space-y-1 p-3" aria-label="Menu utama">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-[#EFF6FF] text-[#1D4ED8] ring-1 ring-[#BFDBFE]/80'
                        : 'text-[#475569] hover:bg-white hover:text-[#0F172A]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[#2563EB]' : 'text-[#64748B]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2.5 border-t border-[#E2E8F0] p-3">
            {quotaCard}
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-[#0F172A]">{userEmail}</p>
                <p className="text-[11px] text-[#64748B]">Akun Pribadi</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                title="Keluar"
                aria-label="Keluar dari akun"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-white hover:text-[#0F172A]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header (Ringkas + Safe-Area Top) */}
      <header className="pt-safe sticky top-0 z-20 flex h-13 items-center justify-between border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur-md lg:hidden">
        <Link href="/studio" prefetch className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#0F172A] to-[#2563EB] text-white">
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <span className="text-[15px] font-bold tracking-tight text-[#0F172A]">VoxStudio</span>
        </Link>

        <div className="flex items-center gap-1.5">
          {hasGeminiKey && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
              Gemini
            </span>
          )}
          <Link
            href="/settings"
            prefetch
            className="inline-flex min-h-[34px] items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[11px] font-semibold text-[#0F172A] active:bg-[#EFF6FF]"
          >
            {subscription?.isValid
              ? `${subscription.remainingChars.toLocaleString('id-ID')} char`
              : hasGeminiKey
                ? 'API Aktif'
                : 'Setup API'}
          </Link>
        </div>
      </header>

      {/* Main Content Area — Safe bottom padding agar tidak tertutup Mini-Player + Bottom Tab Bar */}
      <main
        className={`min-h-screen lg:pl-[248px] lg:pb-[78px] ${
          hasActiveMobilePlayer ? 'pb-[148px]' : 'pb-[84px]'
        }`}
      >
        {children}
      </main>

      {/* Sticky Audio Player (Desktop Full Bar / Mobile Compact Mini-Player) */}
      <StickyAudioPlayer />

      {/* Mobile Bottom Tab Bar — 5 Tab Utama di Zona Jempol (Android & iOS) */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2E8F0] bg-white/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-5 px-1 py-1">
          {MOBILE_PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                prefetch
                onClick={() => setMoreSheetOpen(false)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-[#2563EB]'
                    : 'text-[#64748B] active:bg-[#F8FAFC] active:text-[#0F172A]'
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-[#EFF6FF]' : ''
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span className="leading-none">{tab.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreSheetOpen((v) => !v)}
            aria-expanded={moreSheetOpen}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium transition-colors ${
              moreSheetOpen || isMoreRouteActive
                ? 'text-[#2563EB]'
                : 'text-[#64748B] active:bg-[#F8FAFC] active:text-[#0F172A]'
            }`}
          >
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                moreSheetOpen || isMoreRouteActive ? 'bg-[#EFF6FF]' : ''
              }`}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span className="leading-none">Lainnya</span>
          </button>
        </div>
      </nav>

      {/* Mobile Bottom Sheet "Lainnya" (Suara Favorit, Pengaturan API Key, Kuota, Keluar) */}
      {moreSheetOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[1px]"
            onClick={() => setMoreSheetOpen(false)}
          />
          <div className="pb-safe fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl border-t border-[#E2E8F0] bg-[#F8FAFC] p-4 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#CBD5E1]" />
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-[#0F172A]">Menu & Akun</p>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                aria-label="Tutup menu"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#64748B] hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/voices"
                prefetch
                onClick={() => setMoreSheetOpen(false)}
                className={`flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                  pathname.startsWith('/voices')
                    ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'border-[#E2E8F0] bg-white text-[#0F172A]'
                }`}
              >
                <Star className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                <span>Suara Favorit</span>
              </Link>

              <Link
                href="/settings"
                prefetch
                onClick={() => setMoreSheetOpen(false)}
                className={`flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                  pathname.startsWith('/settings')
                    ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                    : 'border-[#E2E8F0] bg-white text-[#0F172A]'
                }`}
              >
                <KeyRound className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                <span>API Key</span>
              </Link>
            </div>

            <div className="mt-3">{quotaCard}</div>

            <div className="mt-3 flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#0F172A]">{userEmail}</p>
                <p className="text-[11px] text-[#64748B]">Akun Pribadi</p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-medium text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
