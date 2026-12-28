export interface TimestampEntry {
  orderIndex: number;
  speakerName: string;
  textContent: string;
  startTimeSec: number;
  endTimeSec: number;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function pad3(n: number): string {
  return String(Math.floor(n)).padStart(3, '0');
}

/**
 * Format MM:SS.cc untuk catatan timeline .TXT (contoh: 00:04.20)
 */
export function formatTxtTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe - Math.floor(safe)) * 100);
  return `${pad2(mins)}:${pad2(secs)}.${pad2(centis)}`;
}

/**
 * Format standar SubRip HH:MM:SS,mmm untuk .SRT (contoh: 00:00:04,200)
 */
export function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000);
  if (millis >= 1000) {
    return formatSrtTime(Math.floor(safe) + 1);
  }
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)},${pad3(millis)}`;
}

/**
 * Menghapus audio tags kurung siku dan SSML break dari ekspor subtitle agar bersih untuk penonton.
 */
function cleanTextForSubtitle(rawText: string): string {
  return rawText
    .replace(/<break\b[^>]*\/?>/gi, ' ')
    .replace(/\[(?:laughs|whispers|sighs|curious|excited|calm|sad|angry|giggles|gasps|chuckles|pause|sarcastic|cheerful|nervous|tired|shouting)\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Memecah teks panjang menjadi baris subtitle rapi (maks 2 baris, ~42 karakter/baris).
 */
function wrapSubtitleLines(text: string, maxCharsPerLine = 42): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Ekspor Format .TXT (Timeline Pembicara):
 * [00:00.00 - 00:04.20] Narator: Pagi itu, aku dan teman-teman...
 */
export function exportTimestampsTxt(entries: TimestampEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.orderIndex - b.orderIndex);
  return sorted
    .map((entry) => {
      const start = formatTxtTime(entry.startTimeSec);
      const end = formatTxtTime(entry.endTimeSec);
      const clean = cleanTextForSubtitle(entry.textContent) || entry.textContent;
      return `[${start} - ${end}] ${entry.speakerName}: ${clean}`;
    })
    .join('\n');
}

/**
 * Ekspor Format .SRT (SubRip Subtitle) dengan opsi sertakan nama tokoh
 * dan pemecahan cue/baris otomatis untuk video editor & Remotion.
 */
export function exportTimestampsSrt(
  entries: TimestampEntry[],
  options?: { includeSpeakerName?: boolean; maxCharsPerLine?: number }
): string {
  const includeSpeaker = options?.includeSpeakerName ?? true;
  const maxCharsPerLine = options?.maxCharsPerLine ?? 42;
  const sorted = [...entries].sort((a, b) => a.orderIndex - b.orderIndex);

  const cues: string[] = [];
  let cueIndex = 1;

  for (const entry of sorted) {
    const clean = cleanTextForSubtitle(entry.textContent) || entry.textContent;
    const prefix = includeSpeaker ? `${entry.speakerName}: ` : '';
    const fullText = `${prefix}${clean}`.trim();
    const wrappedLines = wrapSubtitleLines(fullText, maxCharsPerLine);

    if (wrappedLines.length <= 2) {
      cues.push(
        `${cueIndex}\n${formatSrtTime(entry.startTimeSec)} --> ${formatSrtTime(
          Math.max(entry.endTimeSec, entry.startTimeSec + 0.1)
        )}\n${wrappedLines.join('\n')}`
      );
      cueIndex += 1;
      continue;
    }

    // Jika lebih dari 2 baris, bagi proporsional menjadi blok 2 baris agar rapi di video
    const blocks: string[][] = [];
    for (let i = 0; i < wrappedLines.length; i += 2) {
      blocks.push(wrappedLines.slice(i, i + 2));
    }

    const totalBlockChars = blocks.reduce(
      (acc, block) => acc + block.join(' ').length,
      0
    );
    const totalDur = Math.max(0.2, entry.endTimeSec - entry.startTimeSec);
    let cursor = entry.startTimeSec;

    for (let b = 0; b < blocks.length; b++) {
      const blockText = blocks[b].join('\n');
      const ratio =
        totalBlockChars > 0
          ? blocks[b].join(' ').length / totalBlockChars
          : 1 / blocks.length;
      const blockEnd =
        b === blocks.length - 1 ? entry.endTimeSec : cursor + totalDur * ratio;

      cues.push(
        `${cueIndex}\n${formatSrtTime(cursor)} --> ${formatSrtTime(
          Math.max(blockEnd, cursor + 0.1)
        )}\n${blockText}`
      );
      cueIndex += 1;
      cursor = blockEnd;
    }
  }

  return cues.join('\n\n') + (cues.length > 0 ? '\n' : '');
}
