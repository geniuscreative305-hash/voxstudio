'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function UnauthorizedPage() {
  const router = useRouter();

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F9FAFB] px-4">
      <div className="w-full max-w-md rounded-xl border border-[#E5E7EB] bg-white p-6 text-center shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-base font-semibold text-[#111827]">
          Akses Mode Pribadi (Whitelist)
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#6B7280]">
          Email akun Anda belum terdaftar di variabel lingkungan{' '}
          <code className="rounded bg-[#F3F4F6] px-1.5 py-0.5 text-xs text-[#111827]">
            ALLOWED_EMAILS
          </code>
          . VoxStudio saat ini dibatasi untuk penggunaan produksi pribadi.
        </p>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#111827] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1F2937]"
        >
          Keluar & Ganti Akun
        </button>
      </div>
    </div>
  );
}
