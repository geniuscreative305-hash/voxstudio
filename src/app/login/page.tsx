'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Mic } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/components/ui/ToastProvider';

export default function LoginPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        showToast({ type: 'error', title: 'Gagal masuk', description: error.message });
        return;
      }
      router.push('/studio');
      router.refresh();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Kesalahan autentikasi',
        description: err instanceof Error ? err.message : 'Coba lagi beberapa saat.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setGoogleLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        showToast({
          type: 'error',
          title: 'Google OAuth gagal',
          description: error.message,
        });
        setGoogleLoading(false);
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Kesalahan Google OAuth',
        description: err instanceof Error ? err.message : 'Periksa konfigurasi Supabase.',
      });
      setGoogleLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F9FAFB] px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-8">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#111827] text-white">
            <Mic className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[#111827]">VoxStudio</h1>
            <p className="text-xs text-[#6B7280]">AI Voice Studio Multi-Mode & Multi-Karakter</p>
          </div>
        </div>

        <div className="mt-6">
          <h2 className="text-base font-semibold text-[#111827]">Masuk ke Studio</h2>
          <p className="mt-1 text-xs text-[#6B7280]">
            Gunakan akun email Anda atau masuk cepat dengan Google.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleGoogleLogin()}
          disabled={googleLoading || loading}
          className="mt-5 flex w-full items-center justify-center gap-2.5 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-50"
        >
          {googleLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3c-1.07.72-2.44 1.14-4.07 1.14-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.27v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.37l4-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.63l4 3.1C6.22 6.88 8.87 4.77 12 4.77z"
              />
            </svg>
          )}
          <span>Masuk dengan Google</span>
        </button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E5E7EB]" />
          <span className="text-[11px] uppercase tracking-wide text-[#9CA3AF]">atau email</span>
          <div className="h-px flex-1 bg-[#E5E7EB]" />
        </div>

        <form onSubmit={(e) => void handleEmailLogin(e)} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder-[#9CA3AF] focus:border-[#111827] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#111827] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1F2937] disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Masuk</span>
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[#6B7280]">
          Belum punya akun?{' '}
          <Link href="/register" className="font-medium text-[#111827] hover:underline">
            Daftar sekarang
          </Link>
        </p>
      </div>
    </div>
  );
}
