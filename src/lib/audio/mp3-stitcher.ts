/**
 * Native Node.js MP3 Buffer Stitcher (100% Tanpa FFmpeg — Kompatibel Vercel Serverless)
 * Dikunci untuk format seragam: MPEG-1 Layer 3, 44.1kHz, 128kbps (`mp3_44100_128`).
 */

const MPEG1_LAYER3_BITRATES = [
  0, 32000, 40000, 48000, 56000, 64000, 80000, 96000, 112000, 128000, 160000, 192000,
  224000, 256000, 320000, 0,
];

const MPEG1_SAMPLE_RATES = [44100, 48000, 32000, 0];

// 1152 samples / 44100 Hz = 0.026122448979591838 detik (~26.1224ms per frame)
export const MP3_44100_FRAME_DURATION_SEC = 1152 / 44100;
export const MP3_44100_FRAME_DURATION_MS = MP3_44100_FRAME_DURATION_SEC * 1000;

export interface ParsedMp3Audio {
  framesBuffer: Buffer;
  frameCount: number;
  durationSec: number;
}

export interface StitchInputItem {
  buffer: Buffer;
  pauseAfterMs: number;
}

export interface StitchedTiming {
  index: number;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  pauseDurationSec: number;
}

export interface StitchMp3Result {
  buffer: Buffer;
  totalDurationSec: number;
  timings: StitchedTiming[];
}

/**
 * Menghitung ukuran header ID3v2 di awal buffer (jika ada).
 */
function getId3v2Size(buf: Buffer): number {
  if (buf.length < 10) return 0;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    // Synchsafe 28-bit integer pada byte 6..9
    const size =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    const hasFooter = (buf[5] & 0x10) !== 0;
    return 10 + size + (hasFooter ? 10 : 0);
  }
  return 0;
}

/**
 * Menentukan batas akhir audio sebelum tag ID3v1 (128 byte "TAG") atau APEv2.
 */
function getAudioEndOffset(buf: Buffer): number {
  let end = buf.length;
  if (end >= 128) {
    const tagStart = end - 128;
    if (buf[tagStart] === 0x54 && buf[tagStart + 1] === 0x41 && buf[tagStart + 2] === 0x47) {
      end = tagStart;
    }
  }
  // Cek APEv2 footer ("APETAGEX")
  if (end >= 32) {
    const apeFooterStart = end - 32;
    if (buf.subarray(apeFooterStart, apeFooterStart + 8).toString('ascii') === 'APETAGEX') {
      const apeSize = buf.readUInt32LE(apeFooterStart + 12);
      const flags = buf.readUInt32LE(apeFooterStart + 20);
      const hasHeader = (flags & 0x80000000) !== 0;
      const totalApe = apeSize + (hasHeader ? 32 : 0);
      if (totalApe <= end) {
        end -= totalApe;
      }
    }
  }
  return end;
}

interface FrameHeaderInfo {
  frameLength: number;
  sampleRate: number;
  samplesPerFrame: number;
  isMono: boolean;
}

function parseMpegFrameHeader(buf: Buffer, offset: number): FrameHeaderInfo | null {
  if (offset + 4 > buf.length) return null;

  const b0 = buf[offset];
  const b1 = buf[offset + 1];
  const b2 = buf[offset + 2];
  const b3 = buf[offset + 3];

  // Sync word 11-bit: 0xFF diikuti 0xE0
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

  const versionBits = (b1 >> 3) & 0x03; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
  const layerBits = (b1 >> 1) & 0x03; // 1 = Layer III (MP3)
  if (versionBits === 1 || layerBits !== 1) return null;

  const bitrateIdx = (b2 >> 4) & 0x0f;
  const sampleRateIdx = (b2 >> 2) & 0x03;
  const padding = (b2 >> 1) & 0x01;
  const channelMode = (b3 >> 6) & 0x03; // 3 = mono

  if (bitrateIdx === 0 || bitrateIdx === 15 || sampleRateIdx === 3) return null;

  if (versionBits === 3) {
    const bitrate = MPEG1_LAYER3_BITRATES[bitrateIdx];
    const sampleRate = MPEG1_SAMPLE_RATES[sampleRateIdx];
    if (!bitrate || !sampleRate) return null;
    const frameLength = Math.floor((144 * bitrate) / sampleRate) + padding;
    if (frameLength < 24 || offset + frameLength > buf.length) return null;
    return {
      frameLength,
      sampleRate,
      samplesPerFrame: 1152,
      isMono: channelMode === 3,
    };
  }

  // Fallback MPEG-2 / 2.5 Layer III (jarang terjadi karena kita kunci mp3_44100_128)
  const mpeg2Bitrates = [
    0, 8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 80000, 96000, 112000, 128000,
    144000, 160000, 0,
  ];
  const mpeg2SampleRates =
    versionBits === 2 ? [22050, 24000, 16000, 0] : [11025, 12000, 8000, 0];
  const bitrate = mpeg2Bitrates[bitrateIdx];
  const sampleRate = mpeg2SampleRates[sampleRateIdx];
  if (!bitrate || !sampleRate) return null;
  const frameLength = Math.floor((72 * bitrate) / sampleRate) + padding;
  if (frameLength < 16 || offset + frameLength > buf.length) return null;

  return {
    frameLength,
    sampleRate,
    samplesPerFrame: 576,
    isMono: channelMode === 3,
  };
}

/**
 * Mengecek apakah sebuah frame adalah metadata VBR/info (Xing, Info, atau VBRI)
 * yang wajib dibuang agar tidak menyebabkan klik/pop atau durasi meleset saat disambung.
 */
function isMetadataFrame(frame: Buffer): boolean {
  const ascii = frame.subarray(0, Math.min(frame.length, 64)).toString('ascii');
  return ascii.includes('Xing') || ascii.includes('Info') || ascii.includes('VBRI');
}

/**
 * Membersihkan buffer MP3 dari header ID3v2, tag ID3v1/APE, serta frame Xing/Info/VBRI,
 * lalu menghitung jumlah frame valid dan durasi presisi.
 */
export function stripAndMeasureMp3(rawBuffer: Buffer): ParsedMp3Audio {
  const startOffset = getId3v2Size(rawBuffer);
  const endOffset = getAudioEndOffset(rawBuffer);
  const cleanFrames: Buffer[] = [];

  let offset = startOffset;
  let frameCount = 0;
  let durationSec = 0;

  while (offset + 4 <= endOffset) {
    const header = parseMpegFrameHeader(rawBuffer, offset);
    if (!header || offset + header.frameLength > endOffset) {
      offset += 1;
      continue;
    }

    const frameSlice = rawBuffer.subarray(offset, offset + header.frameLength);
    if (!isMetadataFrame(frameSlice)) {
      cleanFrames.push(frameSlice);
      frameCount += 1;
      durationSec += header.samplesPerFrame / header.sampleRate;
    }

    offset += header.frameLength;
  }

  // Fallback aman jika buffer tidak standar
  if (cleanFrames.length === 0) {
    const sliced = rawBuffer.subarray(startOffset, endOffset);
    return {
      framesBuffer: sliced,
      frameCount: 0,
      durationSec: Number((sliced.length / 16000).toFixed(3)),
    };
  }

  return {
    framesBuffer: Buffer.concat(cleanFrames),
    frameCount,
    durationSec,
  };
}

/**
 * Membuat 1 frame MP3 hening valid (MPEG-1 Layer 3, 44.1kHz, 128kbps, Joint Stereo, 417 byte).
 * Durasi tepat 1152 / 44100 = 26.122449 ms.
 */
let cachedSilentFrame: Buffer | null = null;

export function getSilentMp3Frame(): Buffer {
  if (cachedSilentFrame) return cachedSilentFrame;

  const frame = Buffer.alloc(417, 0);
  // 0xFF 0xFB = Sync + MPEG-1 + Layer 3 + No CRC
  // 0x90      = Bitrate index 9 (128kbps) + Sample rate index 0 (44.1kHz) + Padding 0 + Private 0
  // 0x64      = Joint Stereo + Mode ext + Original
  frame[0] = 0xff;
  frame[1] = 0xfb;
  frame[2] = 0x90;
  frame[3] = 0x64;
  // Side info (32 byte) tetap nol (part2_3_length = 0 -> dekoder menghasilkan 1152 sampel hening sempurna)
  cachedSilentFrame = frame;
  return frame;
}

/**
 * Menghasilkan buffer keheningan MP3 presisi untuk durasi tertentu (0 - 3000ms).
 */
export function createSilenceMp3Buffer(pauseMs: number): {
  buffer: Buffer;
  durationSec: number;
} {
  const clampedMs = Math.min(3000, Math.max(0, Math.round(pauseMs)));
  if (clampedMs <= 0) {
    return { buffer: Buffer.alloc(0), durationSec: 0 };
  }

  const frameCount = Math.round(clampedMs / MP3_44100_FRAME_DURATION_MS);
  if (frameCount <= 0) {
    return { buffer: Buffer.alloc(0), durationSec: 0 };
  }

  const singleFrame = getSilentMp3Frame();
  const frames: Buffer[] = new Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    frames[i] = singleFrame;
  }

  return {
    buffer: Buffer.concat(frames),
    durationSec: frameCount * MP3_44100_FRAME_DURATION_SEC,
  };
}

/**
 * Menggabungkan serangkaian buffer MP3 + jeda hening antar segmen menjadi 1 MP3 final utuh
 * sekaligus mencatat koordinat start_time_sec & end_time_sec akumulatif secara presisi.
 */
export function stitchMp3Buffers(items: StitchInputItem[]): StitchMp3Result {
  const parts: Buffer[] = [];
  const timings: StitchedTiming[] = [];
  let cursorSec = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const parsed = stripAndMeasureMp3(item.buffer);

    const startTimeSec = Number(cursorSec.toFixed(3));
    const endTimeSec = Number((cursorSec + parsed.durationSec).toFixed(3));
    parts.push(parsed.framesBuffer);
    cursorSec += parsed.durationSec;

    let pauseDurationSec = 0;
    const isLast = i === items.length - 1;
    if (!isLast && item.pauseAfterMs > 0) {
      const silence = createSilenceMp3Buffer(item.pauseAfterMs);
      if (silence.buffer.length > 0) {
        parts.push(silence.buffer);
        pauseDurationSec = silence.durationSec;
        cursorSec += silence.durationSec;
      }
    }

    timings.push({
      index: i,
      startTimeSec,
      endTimeSec,
      durationSec: Number(parsed.durationSec.toFixed(3)),
      pauseDurationSec: Number(pauseDurationSec.toFixed(3)),
    });
  }

  return {
    buffer: Buffer.concat(parts),
    totalDurationSec: Number(cursorSec.toFixed(2)),
    timings,
  };
}
