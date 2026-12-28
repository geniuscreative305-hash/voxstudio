import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { ToastProvider } from '@/components/ui/ToastProvider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'VoxStudio — AI Voice Studio Multi-Mode & Multi-Karakter',
  description:
    'Produksi voiceover tunggal, narasi storytelling, dan dialog multi-karakter dengan konsistensi suara antarepisode, kamus pelafalan, dan ekspor timestamp siap pakai.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={inter.variable}>
      <body className="min-h-screen bg-white text-[#111827] antialiased selection:bg-[#111827] selection:text-white">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
