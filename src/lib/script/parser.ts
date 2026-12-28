import type {
  ParsedSegment,
  ProjectMode,
  UnlabeledBehavior,
} from '@/types/database';

export const CHARACTER_COLORS = [
  '#111827', // Narator / Charcoal
  '#2563EB', // Royal Blue
  '#059669', // Emerald
  '#D97706', // Amber
  '#7C3AED', // Violet
  '#DC2626', // Crimson
  '#0891B2', // Cyan
  '#DB2777', // Pink
  '#4F46E5', // Indigo
  '#65A30D', // Lime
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

/**
 * Deteksi label tokoh valid di awal baris.
 * Contoh valid: "Dede: Ayo main!", "Mang Riri: Sebentar ya.", "[Fikri]: Boleh!"
 * Contoh BUKAN label: "Jam 10:30 kita berangkat", "10:30 pagi", "https://contoh.id"
 */
export function extractSpeakerLabel(line: string): {
  speaker: string;
  text: string;
} | null {
  const trimmed = line.trim();
  if (!trimmed || URL_START_REGEX.test(trimmed)) return null;

  const colonIdx = trimmed.indexOf(':');
  if (colonIdx <= 0 || colonIdx > 36) return null;

  // Cek apakah titik dua bagian dari jam (angka sebelum & sesudah titik dua, mis. "Jam 10:30")
  const aroundColon = trimmed.slice(Math.max(0, colonIdx - 1), colonIdx + 2);
  if (TIME_COLON_REGEX.test(aroundColon)) {
    return null;
  }

  let rawLabel = trimmed.slice(0, colonIdx).trim();
  let rest = trimmed.slice(colonIdx + 1).trim();

  // Dukung variasi [Nama]: dialog
  if (rawLabel.startsWith('[') && rawLabel.endsWith(']')) {
    rawLabel = rawLabel.slice(1, -1).trim();
  }

  if (!rawLabel || !rest) return null;

  // Tolak jika label murni angka atau terlalu banyak kata (> 4 kata bukan nama tokoh)
  if (/^\d+$/.test(rawLabel)) return null;
  const wordCount = rawLabel.split(/\s+/).length;
  if (wordCount > 4) return null;

  // Hanya izinkan huruf, angka, spasi, titik, apostrof, tanda hubung
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9 .'-]{0,34}$/.test(rawLabel)) {
    return null;
  }

  // Tolak frasa pengantar kalimat umum yang bukan tokoh (mis. "Catatan:", "Jam 10")
  if (/^(jam|pukul)\s+\d+$/i.test(rawLabel)) {
    return null;
  }

  // Hapus tanda kutip pembungkus luar jika rapi berpasangan
  rest = stripOuterQuotes(rest);

  return {
    speaker: rawLabel,
    text: rest,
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
      cleaned.push(`${extracted.speaker}: ${extracted.text}`);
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

    // Kanonisasi nama tokoh agar "Dede" dan "dede" selalu memakai ejaan pertama yang muncul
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
      const extracted = extractSpeakerLabel(line);

      if (mode === 'narration') {
        if (extracted) {
          const speaker = resolveCanonical(extracted.speaker);
          segments.push({
            orderIndex: segments.length,
            speakerName: speaker,
            isNarrator: speaker === NARRATOR_NAME,
            textContent: extracted.text,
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

  // Re-index order dan bangun daftar tokoh unik ter-deduplikasi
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

  // Pastikan Narator berada paling atas jika ada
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

/**
 * Auto-Chunking Adegan untuk ElevenLabs Text to Dialogue API:
 * Memecah naskah bersih pada batas baris dialog agar tiap adegan aman:
 * - Maksimal 2.000 karakter
 * - Maksimal 10 voice_id unik
 */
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
Dede: [laughs] Kamu aja ya, Fikri! Hitung sampai sepuluh yang bener, jangan baru sepuluh udah nyari.
Mang Riri: Hati-hati ya anak-anak, jangan lari ke dekat kolam.

Mendengar pesan Mang Riri, mereka mengangguk kompak lalu segera berlari mencari tempat persembunyian terbaik.`,
  },
  custom_dialog: {
    label: 'Contoh Dialog 2 Orang',
    mode: 'custom_dialog' as ProjectMode,
    title: 'Obrolan Santai Kopi Sore',
    script: `Saya: Hai, apa kabar bro? Lama banget nggak kelihatan.
Dia: Hai bro, alhamdulillah baik! Lagi sibuk bikin serial animasi baru nih.
Saya: [curious] Wah, serius? Pakai pengisi suara berapa orang tuh?
Dia: Lumayan banyak, ada lima karakter. Makanya sekarang pakai VoxStudio biar suaranya selalu konsisten tiap episode.`,
  },
  single: {
    label: 'Contoh VO Tunggal',
    mode: 'single' as ProjectMode,
    title: 'Voiceover Intro Konten',
    script: `Selamat datang kembali di saluran cerita harian kita. Pada episode hari ini, kita akan menelusuri sebuah kisah sederhana tentang persahabatan, ketekunan, dan bagaimana langkah kecil yang konsisten mampu membawa perubahan besar.`,
  },
} as const;
