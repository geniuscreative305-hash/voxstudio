'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AudioWaveform,
  BookOpen,
  History,
  KeyRound,
  LogOut,
  Menu,
  Mic,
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
  { href: '/studio', label: 'Studio TTS', icon: AudioWaveform },
  { href: '/series', label: 'Seri & Tokoh', icon: Users },
  { href: '/glossary', label: 'Kamus Pelafalan', icon: BookOpen },
  { href: '/voices', label: 'Suara Favorit', icon: Star },
  { href: '/history', label: 'Riwayat Audio', icon: History },
  { href: '/settings', label: 'Pengaturan API Key', icon: KeyRound },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    userEmail,
    subscription,
    subscriptionLoading,
    hasKeyForProvider,
  } = useVoxStudio();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const hasElevenKey = hasKeyForProvider('elevenlabs');
  const hasGeminiKey = hasKeyForProvider('gemini');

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

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#F9FAFB]">
      <div>
        {/* Brand Header */}
        <div className="flex h-14 items-center justify-between border-b border-[#E5E7EB] px-4">
          <Link href="/studio" className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#111827] text-white">
              <Mic className="h-4 w-4" />
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-[#111827]">
              VoxStudio
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] lg:hidden"
            aria-label="Tutup menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Navigation — Strictly PRD Menus Only */}
        <nav className="space-y-1 p-3" aria-label="Menu utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150 ${
                  active
                    ? 'bg-[#FFFFFF] text-[#111827] shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-[#E5E7EB]'
                    : 'text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-[#111827]' : 'text-[#6B7280]'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Quota & License Status Card + Account */}
      <div className="space-y-2.5 border-t border-[#E5E7EB] p-3">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          {subscriptionLoading ? (
            <div className="space-y-2">
              <div className="h-3.5 w-24 animate-pulse rounded bg-[#F3F4F6]" />
              <div className="h-2 w-full animate-pulse rounded bg-[#F3F4F6]" />
              <div className="h-3 w-32 animate-pulse rounded bg-[#F3F4F6]" />
            </div>
          ) : subscription && subscription.isValid ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                  Kuota ElevenLabs
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    subscription.isPaid
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-[#F3F4F6] text-[#111827]'
                  }`}
                >
                  {subscription.isPaid ? (
                    <ShieldCheck className="h-3 w-3" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  {subscription.tier.toUpperCase()}
                </span>
              </div>

              <div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-[#111827]">
                    {subscription.remainingChars.toLocaleString('id-ID')}
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    / {subscription.characterLimit.toLocaleString('id-ID')} char
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F3F4F6]">
                  <div
                    className="h-full rounded-full bg-[#111827] transition-all"
                    style={{ width: `${quotaUsedPct}%` }}
                  />
                </div>
              </div>

              <p
                className={`text-[11px] leading-snug ${
                  subscription.isPaid ? 'text-emerald-700' : 'text-[#6B7280]'
                }`}
              >
                {subscription.isPaid
                  ? 'Commercial License Aktif (hindari fitur beta untuk produksi komersial).'
                  : 'Nonkomersial - Cantumkan elevenlabs.io atau 11.ai saat publikasi.'}
              </p>

              {hasGeminiKey && (
                <div className="flex items-center gap-1.5 border-t border-[#E5E7EB] pt-2 text-[11px] font-medium text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Google Gemini TTS juga aktif</span>
                </div>
              )}
            </div>
          ) : hasGeminiKey ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                  Google Gemini TTS
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <ShieldCheck className="h-3 w-3" />
                  AKTIF
                </span>
              </div>
              <p className="text-[11px] leading-snug text-[#6B7280]">
                API Key Gemini terhubung. Anda juga dapat menambahkan ElevenLabs di Pengaturan.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#111827]">
                {hasElevenKey ? 'Koneksi API belum terverifikasi' : 'API Key belum diatur'}
              </p>
              <p className="text-[11px] leading-snug text-[#6B7280]">
                Hubungkan API Key ElevenLabs atau Google Gemini TTS untuk mulai membuat audio.
              </p>
              <Link
                href="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex w-full items-center justify-center rounded-lg bg-[#111827] px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#1F2937]"
              >
                Atur API Key
              </Link>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#111827]">{userEmail}</p>
            <p className="text-[11px] text-[#6B7280]">Akun Pribadi</p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Keluar"
            className="rounded-lg p-1.5 text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-[#111827]">
      {/* Desktop Sidebar (240px) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] border-r border-[#E5E7EB] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#E5E7EB] bg-white px-4 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg p-1.5 text-[#111827] hover:bg-[#F3F4F6]"
          aria-label="Buka menu navigasi"
        >
          <Menu className="h-5 w-5" />
          <span className="text-sm font-semibold">VoxStudio</span>
        </button>
        <Link
          href="/settings"
          className="rounded-full border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1 text-[11px] font-medium text-[#111827]"
        >
          {subscription?.isValid
            ? `${subscription.remainingChars.toLocaleString('id-ID')} char`
            : 'Setup API Key'}
        </Link>
      </header>

      {/* Mobile Slide-In Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-[260px] border-r border-[#E5E7EB] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area (padded bottom for Sticky Audio Player) */}
      <main className="min-h-screen pb-[96px] lg:pl-[240px] lg:pb-[76px]">
        {children}
      </main>

      {/* Persistent Sticky Audio Player */}
      <StickyAudioPlayer />
    </div>
  );
}
