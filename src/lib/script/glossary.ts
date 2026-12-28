import type { GlossaryRuleRecord } from '@/types/database';

export interface GlossaryMatch {
  ruleId: string;
  scope: 'series' | 'global';
  sourceTerm: string;
  replacementText: string;
  count: number;
}

export interface GlossaryApplyResult {
  originalText: string;
  processedText: string;
  matches: GlossaryMatch[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Membangun pola pencocokan kata utuh yang aman untuk kata dengan titik/simbol (seperti "Next.js").
 */
function buildWholeWordRegex(term: string, isCaseSensitive: boolean): RegExp {
  const escaped = escapeRegExp(term.trim());
  const flags = isCaseSensitive ? 'g' : 'gi';
  // Gunakan batas non-alfanumerik agar istilah seperti "Next.js" atau "C++" tetap cocok akurat
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, `${flags}u`);
}

/**
 * Terapkan Kamus Pelafalan secara non-destruktif:
 * 1. Aturan Seri aktif diterapkan lebih dulu.
 * 2. Diikuti aturan Global (series_id === null) yang berstatus aktif.
 * 3. Mengurutkan term yang lebih panjang lebih dulu agar tidak terpotong parsial.
 */
export function applyPronunciationGlossary(
  text: string,
  rules: GlossaryRuleRecord[],
  activeSeriesId?: string | null
): GlossaryApplyResult {
  if (!text || rules.length === 0) {
    return {
      originalText: text,
      processedText: text,
      matches: [],
    };
  }

  const activeRules = rules.filter(
    (r) =>
      r.is_active &&
      r.source_term.trim().length > 0 &&
      (r.series_id === null || (activeSeriesId && r.series_id === activeSeriesId))
  );

  const seriesRules = activeRules
    .filter((r) => activeSeriesId && r.series_id === activeSeriesId)
    .sort((a, b) => b.source_term.length - a.source_term.length);

  const globalRules = activeRules
    .filter((r) => r.series_id === null)
    .sort((a, b) => b.source_term.length - a.source_term.length);

  const orderedRules = [...seriesRules, ...globalRules];

  // Proteksi tag [audio tag] dan <break ... /> agar tidak tersentuh aturan kamus
  const placeholders: string[] = [];
  let working = text.replace(/(\[[^\]\n]{1,40}\]|<break\b[^>]*\/?>)/gi, (tag) => {
    const token = `__VOXTAG_${placeholders.length}__`;
    placeholders.push(tag);
    return token;
  });

  const matches: GlossaryMatch[] = [];

  for (const rule of orderedRules) {
    const regex = buildWholeWordRegex(rule.source_term, rule.is_case_sensitive);
    let count = 0;

    working = working.replace(regex, () => {
      count += 1;
      return rule.replacement_text;
    });

    if (count > 0) {
      matches.push({
        ruleId: rule.id,
        scope: rule.series_id ? 'series' : 'global',
        sourceTerm: rule.source_term,
        replacementText: rule.replacement_text,
        count,
      });
    }
  }

  // Kembalikan tag yang diproteksi
  const processedText = working.replace(/__VOXTAG_(\d+)__/g, (_, indexStr: string) => {
    return placeholders[Number(indexStr)] ?? '';
  });

  return {
    originalText: text,
    processedText,
    matches,
  };
}
