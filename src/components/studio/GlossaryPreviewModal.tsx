'use client';

import React from 'react';
import { BookOpen, X } from 'lucide-react';
import type { GlossaryMatch } from '@/lib/script/glossary';

export interface SegmentGlossaryPreview {
  orderIndex: number;
  speakerName: string;
  originalText: string;
  processedText: string;
  matches: GlossaryMatch[];
}

interface GlossaryPreviewModalProps {
  open: boolean;
  items: SegmentGlossaryPreview[];
  useGlossary: boolean;
  onClose: () => void;
}

export function GlossaryPreviewModal({
  open,
  items,
  useGlossary,
  onClose,
}: GlossaryPreviewModalProps) {
  if (!open) return null;

  const totalReplacements = items.reduce(
    (acc, item) => acc + item.matches.reduce((mAcc, m) => mAcc + m.count, 0),
    0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-[#111827]" />
            <div>
              <h3 className="text-sm font-semibold text-[#111827]">
                Pratinjau Teks Terolah (Kamus Pelafalan)
              </h3>
              <p className="text-xs text-[#6B7280]">
                {useGlossary
                  ? `${totalReplacements} penggantian aktif diterapkan hanya saat dikirim ke API TTS. Naskah asli & ekspor .SRT/.TXT tetap utuh.`
                  : 'Kamus Pelafalan sedang nonaktif — teks dikirim persis seperti aslinya.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {items.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#6B7280]">
              Belum ada teks di editor.
            </p>
          ) : (
            items.map((item) => {
              const changed = item.originalText !== item.processedText;
              return (
                <div
                  key={item.orderIndex}
                  className={`rounded-xl border p-3.5 ${
                    changed
                      ? 'border-[#111827]/20 bg-[#F9FAFB]'
                      : 'border-[#E5E7EB] bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-[#111827] px-2.5 py-0.5 text-[11px] font-medium text-white">
                      #{item.orderIndex + 1} · {item.speakerName}
                    </span>
                    {item.matches.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {item.matches.map((m) => (
                          <span
                            key={`${m.ruleId}-${m.sourceTerm}`}
                            className="rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] text-[#111827]"
                          >
                            {m.sourceTerm} → <strong>{m.replacementText}</strong> ({m.scope})
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#9CA3AF]">Tidak ada perubahan</span>
                    )}
                  </div>

                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9CA3AF]">
                        Naskah Asli (Editor & Subtitle)
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#6B7280]">
                        {item.originalText}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#111827]">
                        Teks Dikirim ke TTS
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#111827]">
                        {item.processedText}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
