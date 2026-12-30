import type {
  ParsedSegment,
  ProjectMode,
  UnlabeledBehavior,
} from '@/types/database';

export const CHARACTER_COLORS = [
  '#0F172A', // Deep Slate Navy (Narator)
  '#2563EB', // Royal Cobalt
  '#059669', // Studio Emerald
  '#D97706', // Warm Amber
  '#7C3AED', // Classic Violet
  '#DC2626', // Crimson
  '#0891B2', // Ocean Teal
  '#DB2777', // Berry Rose
  '#4F46E5', // Deep Indigo
  '#65A30D', // Olive Green
] as const;

export const NARRATOR_NAME = 'Narator';

export interface DetectedSpeaker {
  name: string;
  normalizedKey: string;
  isNarrator: boolean;
  colorHex: string;
  lineCount: number;
  charCount: number;
}

export interface ParseScriptResult {
  segments: ParsedSegment[];
  speakers: DetectedSpeaker[];
  hasWarnings: boolean;
  warningCount: number;
  totalChars: number;
}

const URL_START_REGEX = /^https?:\/\//i;
const TIME_COLON_REGEX = /\d:\d/;
// Awalan timestamp skrip seperti [00:01], [01:28], [00:01:28], atau (00:01)
const LEADING_TIMESTAMP_REGEX = /^[\[(](\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)[\])]\s*/;
// Baris catatan efek suara / musik murni seperti "[SFX: CRUUUT! ...]" atau "[02:52] [OUTRO: Musik...]"
const PURE_SFX_LINE_REGEX =
  /^[\[(]\s*(?:sfx|bgm|intro|outro|musik|music|sound effect|efek suara)\s*[:\-].*[\])]$/i;

export function isPureSfxStageLine(line: string): boolean {
  let working = line.trim();
  if (!working) return false;
  const tsMatch = working.match(LEADING_TIMESTAMP_REGEX);
  if (tsMatch) {
    working = working.slice(tsMatch[0].length).trim();
  }
  return PURE_SFX_LINE_REGEX.test(working);
}

export interface ExtractedSpeakerLine {
  speaker: string;
  text: string;
  sourceTimestamp?: string;
  styleInstruction?: string;
}

/**
 * Deteksi label tokoh valid di awal baris, termasuk format sutradara:
 * - "Dede: Ayo main!"
 * - "[Fikri]: Boleh!"
 * - "[00:01] Roky (Narator, tenang, pelan): Di sekolah, semua orang mengira aku lemah."
 * - "Andi (mengejek, tertawa sinis): Hahaha! Jalan pakai mata dong!"
 * Tetap menolak kalimat biasa seperti "Jam 10:30 kita berangkat" atau "https://contoh.id".
 */
export function extractSpeakerLabel(line: string): ExtractedSpeakerLine | null {
  let working = line.trim();
  if (!working || URL_START_REGEX.test(working)) return null;

  // 1. Ambil awalan timestamp opsional [00:01] agar tidak mengganggu pencarian titik dua label tokoh
  let sourceTimestamp: string | undefined;
  const tsMatch = working.match(LEADING_TIMESTAMP_REGEX);
  if (tsMatch) {
    sourceTimestamp = tsMatch[1];
    working = working.slice(tsMatch[0].length).trim();
  }

  if (!working || URL_START_REGEX.test(working)) return null;

  const colonIdx = working.indexOf(':');
  // Izinkan header lebih panjang jika memuat arahan ekspresi dalam tanda kurung (...)
  if (colonIdx <= 0 || colonIdx > 140) return null;

  // Cek apakah titik dua bagian dari jam (angka sebelum & sesudah titik dua, mis. "Jam 10:30")
  const aroundColon = working.slice(Math.max(0, colonIdx - 1), colonIdx + 2);
  if (TIME_COLON_REGEX.test(aroundColon)) {
    return null;
  }

  let rawLabel = working.slice(0, colonIdx).trim();
  let rest = working.slice(colonIdx + 1).trim();

  if (!rawLabel || !rest) return null;

  // 2. Pisahkan arahan ekspresi/gaya opsional dalam tanda kurung di belakang nama tokoh:
  //    Contoh: "Roky (Narator, tenang, pelan)" -> speaker="Roky", styleInstruction="Narator, tenang, pelan"
  let styleInstruction: string | undefined;
  const styleMatch = rawLabel.match(/^(.+?)\s*\(([^()]{1,120})\)\s*$/);
  if (styleMatch) {
    rawLabel = styleMatch[1].trim();
    styleInstruction = styleMatch[2].trim();
  }

  // Dukung variasi [Nama]: dialog
  if (rawLabel.startsWith('[') && rawLabel.endsWith(']')) {
    rawLabel = rawLabel.slice(1, -1).trim();
  }

  if (!rawLabel || rawLabel.length > 36) return null;

  // Tolak jika label murni angka atau terlalu banyak kata (> 4 kata bukan nama tokoh)
  if (/^\d+$/.test(rawLabel)) return null;
  const wordCount = rawLabel.split(/\s+/).length;
  if (wordCount > 4) return null;

  // Hanya izinkan huruf, angka, spasi, titik, apostrof, tanda hubung
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9 .'-]{0,34}$/.test(rawLabel)) {
    return null;
  }

  // Tolak frasa jam seperti "Jam 10" atau "Pukul 08"
  if (/^(jam|pukul)\s+\d+$/i.test(rawLabel)) {
    return null;
  }

  rest = stripOuterQuotes(rest);

  return {
    speaker: rawLabel,
    text: rest,
    sourceTimestamp,
    styleInstruction,
  };
}

function stripOuterQuotes(text: string): string {
  const trimmed = text.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith('“') && trimmed.endsWith('”')))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function cleanScriptFormat(rawScript: string, mode: ProjectMode): string {
  const lines = rawScript.replace(/\r\n/g, '\n').split('\n');
  const cleaned: string[] = [];

  for (const rawLine of lines) {
    const collapsed = rawLine.replace(/[ \t]{2,}/g, ' ').trim();
    if (!collapsed) {
      if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '') {
        cleaned.push('');
      }
      continue;
    }

    if (mode === 'single') {
      cleaned.push(collapsed);
      continue;
    }

    const extracted = extractSpeakerLabel(collapsed);
    if (extracted) {
      const tsPrefix = extracted.sourceTimestamp ? `[${extracted.sourceTimestamp}] ` : '';
      const styleSuffix = extracted.styleInstruction ? ` (${extracted.styleInstruction})` : '';
      cleaned.push(`${tsPrefix}${extracted.speaker}${styleSuffix}: ${extracted.text}`);
    } else {
      cleaned.push(stripOuterQuotes(collapsed));
    }
  }

  return cleaned.join('\n').trim();
}

export function parseScript(params: {
  rawScript: string;
  mode: ProjectMode;
  defaultPauseMs?: number;
  unlabeledBehavior?: UnlabeledBehavior;
}): ParseScriptResult {
  const {
    rawScript,
    mode,
    defaultPauseMs = 400,
    unlabeledBehavior = 'merge',
  } = params;

  const trimmedAll = rawScript.replace(/\r\n/g, '\n').trim();
  if (!trimmedAll) {
    return {
      segments: [],
      speakers: [],
      hasWarnings: false,
      warningCount: 0,
      totalChars: 0,
    };
  }

  const segments: ParsedSegment[] = [];

  if (mode === 'single') {
    segments.push({
      orderIndex: 0,
      speakerName: NARRATOR_NAME,
      isNarrator: true,
      textContent: trimmedAll,
      pauseAfterMs: 0,
    });
  } else {
    const lines = trimmedAll
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const canonicalNameMap = new Map<string, string>();
    const resolveCanonical = (name: string): string => {
      const key = name.toLowerCase();
      if (key === 'narator' || key === 'narrator') {
        canonicalNameMap.set(key, NARRATOR_NAME);
        return NARRATOR_NAME;
      }
      const existing = canonicalNameMap.get(key);
      if (existing) return existing;
      canonicalNameMap.set(key, name);
      return name;
    };

    for (const line of lines) {
      // Lewati baris catatan SFX murni seperti "[01:27] [SFX: CRUUUT! ...]" agar tidak ikut dibacakan tokoh
      if (isPureSfxStageLine(line)) {
        continue;
      }

      const extracted = extractSpeakerLabel(line);

      if (mode === 'narration') {
        if (extracted) {
          const speaker = resolveCanonical(extracted.speaker);
          segments.push({
            orderIndex: segments.length,
            speakerName: speaker,
            isNarrator: speaker === NARRATOR_NAME,
            textContent: extracted.text,
            sourceTimestamp: extracted.sourceTimestamp,
            styleInstruction: extracted.styleInstruction,
            pauseAfterMs: defaultPauseMs,
          });
        } else {
          segments.push({
            orderIndex: segments.length,
            speakerName: NARRATOR_NAME,
            isNarrator: true,
            textContent: line,
            pauseAfterMs: defaultPauseMs,
          });
        }
      } else {
        // Mode Custom (custom_dialog)
        if (extracted) {
          const speaker = resolveCanonical(extracted.speaker);
          segments.push({
            orderIndex: segments.length,
            speakerName: speaker,
            isNarrator: speaker === NARRATOR_NAME,
            textContent: extracted.text,
            sourceTimestamp: extracted.sourceTimestamp,
            styleInstruction: extracted.styleInstruction,
            pauseAfterMs: defaultPauseMs,
          });
        } else if (unlabeledBehavior === 'merge' && segments.length > 0) {
          const prev = segments[segments.length - 1];
          prev.textContent = `${prev.textContent} ${line}`;
          prev.mergedContinuation = true;
        } else {
          segments.push({
            orderIndex: segments.length,
            speakerName: 'Tanpa Label',
            isNarrator: false,
            textContent: line,
            pauseAfterMs: defaultPauseMs,
            hasWarning: true,
            warningMessage:
              segments.length === 0
                ? 'Baris pertama belum memiliki label "Nama: dialog".'
                : 'Baris belum memiliki label "Nama: dialog".',
          });
        }
      }
    }
  }

  const speakerMap = new Map<string, DetectedSpeaker>();
  let colorCursor = 1;
  let totalChars = 0;
  let warningCount = 0;

  segments.forEach((seg, idx) => {
    seg.orderIndex = idx;
    if (idx === segments.length - 1) {
      seg.pauseAfterMs = 0;
    }
    totalChars += seg.textContent.length;
    if (seg.hasWarning) {
      warningCount += 1;
      return;
    }

    const key = seg.speakerName.toLowerCase();
    const existing = speakerMap.get(key);
    if (existing) {
      existing.lineCount += 1;
      existing.charCount += seg.textContent.length;
    } else {
      const colorHex = seg.isNarrator
        ? CHARACTER_COLORS[0]
        : CHARACTER_COLORS[colorCursor++ % CHARACTER_COLORS.length];
      speakerMap.set(key, {
        name: seg.speakerName,
        normalizedKey: key,
        isNarrator: seg.isNarrator,
        colorHex,
        lineCount: 1,
        charCount: seg.textContent.length,
      });
    }
  });

  const speakers = Array.from(speakerMap.values()).sort((a, b) => {
    if (a.isNarrator && !b.isNarrator) return -1;
    if (!a.isNarrator && b.isNarrator) return 1;
    return 0;
  });

  return {
    segments,
    speakers,
    hasWarnings: warningCount > 0,
    warningCount,
    totalChars,
  };
}

export interface ChunkableSegment {
  orderIndex: number;
  voiceId: string;
  processedText: string;
}

export interface DialogueChunk<T extends ChunkableSegment> {
  chunkIndex: number;
  segments: T[];
  totalChars: number;
  uniqueVoiceCount: number;
}

export function chunkDialogueSegments<T extends ChunkableSegment>(
  segments: T[],
  maxChars = 2000,
  maxVoices = 10
): DialogueChunk<T>[] {
  const chunks: DialogueChunk<T>[] = [];
  let current: T[] = [];
  let currentChars = 0;
  let currentVoices = new Set<string>();

  const flush = () => {
    if (current.length === 0) return;
    chunks.push({
      chunkIndex: chunks.length,
      segments: current,
      totalChars: currentChars,
      uniqueVoiceCount: currentVoices.size,
    });
    current = [];
    currentChars = 0;
    currentVoices = new Set<string>();
  };

  for (const seg of segments) {
    const segLen = seg.processedText.length;
    const wouldExceedChars = current.length > 0 && currentChars + segLen > maxChars;
    const wouldExceedVoices =
      current.length > 0 &&
      !currentVoices.has(seg.voiceId) &&
      currentVoices.size + 1 > maxVoices;

    if (wouldExceedChars || wouldExceedVoices) {
      flush();
    }

    current.push(seg);
    currentChars += segLen;
    currentVoices.add(seg.voiceId);
  }

  flush();
  return chunks;
}

export const QUICK_START_SAMPLES = {
  narration: {
    label: 'Contoh Narasi + Dialog',
    mode: 'narration' as ProjectMode,
    title: 'Petak Umpet di Cantilan',
    script: `Pagi itu angin sejuk berhembus di halaman belakang rumah Mang Riri. Matahari baru saja naik ketika anak-anak mulai berkumpul.

Dede: Ayo, kita main petak umpet sebelum jam 10:30!
Fikri: Boleh. Tapi siapa yang jaga duluan nih?
Dede (antusias, tertawa): Kamu aja ya, Fikri! Hitung sampai sepuluh yang bener, jangan baru sepuluh udah nyari.
Mang Riri (hangat, menasihati): Hati-hati ya anak-anak, jangan lari ke dekat kolam.

Mendengar pesan Mang Riri, mereka mengangguk kompak lalu segera berlari mencari tempat persembunyian terbaik.`,
  },
  custom_dialog: {
    label: 'Contoh Dialog + Ekspresi',
    mode: 'custom_dialog' as ProjectMode,
    title: 'Si Pendiam tapi Kuat',
    script: `[00:01] Roky (Narator, tenang, pelan): Di sekolah, semua orang mengira aku lemah.
[00:07] Andi (mengejek, tertawa sinis): Hahaha! Jalan pakai mata dong, penakut!
[00:12] Dimas (kesal, nada tinggi): Eh, keterlaluan banget kamu, Di!
[00:18] Roky (pelan, menenangkan): Udah, Dim. Biarin aja.`,
  },
  single: {
    label: 'Contoh VO Tunggal',
    mode: 'single' as ProjectMode,
    title: 'Voiceover Intro Konten',
    script: `Selamat datang kembali di saluran cerita harian kita. Pada episode hari ini, kita akan menelusuri sebuah kisah sederhana tentang persahabatan, ketekunan, dan bagaimana langkah kecil yang konsisten mampu membawa perubahan besar.`,
  },
} as const;
