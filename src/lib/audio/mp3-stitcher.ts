import { Mp3Encoder } from '@breezystack/lamejs';

/**
 * Native Node.js MP3 Buffer Stitcher (100% Tanpa FFmpeg — Kompatibel Vercel Serverless)
 * Dikunci untuk format seragam: MPEG-1 Layer 3, 44.1kHz, 128kbps (`mp3_44100_128`).
 * Menggunakan frame hening asli hasil encoder LAME dengan mode channel identik segmen input.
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
  isMono: boolean;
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

function getId3v2Size(buf: Buffer): number {
  if (buf.length < 10) return 0;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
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

function getAudioEndOffset(buf: Buffer): number {
  let end = buf.length;
  if (end >= 128) {
    const tagStart = end - 128;
    if (buf[tagStart] === 0x54 && buf[tagStart + 1] === 0x41 && buf[tagStart + 2] === 0x47) {
      end = tagStart;
    }
  }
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

function isMetadataFrame(frame: Buffer): boolean {
  const ascii = frame.subarray(0, Math.min(frame.length, 64)).toString('ascii');
  return ascii.includes('Xing') || ascii.includes('Info') || ascii.includes('VBRI');
}

/**
 * Membersihkan buffer MP3 dari header ID3v2, tag ID3v1/APE, serta frame Xing/Info/VBRI,
 * lalu menghitung jumlah frame valid, durasi presisi, dan mode channel (mono/stereo).
 */
export function stripAndMeasureMp3(rawBuffer: Buffer): ParsedMp3Audio {
  const startOffset = getId3v2Size(rawBuffer);
  const endOffset = getAudioEndOffset(rawBuffer);
  const cleanFrames: Buffer[] = [];

  let offset = startOffset;
  let frameCount = 0;
  let durationSec = 0;
  let detectedIsMono: boolean | null = null;

  while (offset + 4 <= endOffset) {
    const header = parseMpegFrameHeader(rawBuffer, offset);
    if (!header || offset + header.frameLength > endOffset) {
      offset += 1;
      continue;
    }

    const frameSlice = rawBuffer.subarray(offset, offset + header.frameLength);
    if (!isMetadataFrame(frameSlice)) {
      if (detectedIsMono === null) {
        detectedIsMono = header.isMono;
      }
      cleanFrames.push(frameSlice);
      frameCount += 1;
      durationSec += header.samplesPerFrame / header.sampleRate;
    }

    offset += header.frameLength;
  }

  if (cleanFrames.length === 0) {
    const sliced = rawBuffer.subarray(startOffset, endOffset);
    return {
      framesBuffer: sliced,
      frameCount: 0,
      durationSec: Number((sliced.length / 16000).toFixed(3)),
      isMono: true,
    };
  }

  return {
    framesBuffer: Buffer.concat(cleanFrames),
    frameCount,
    durationSec,
    isMono: detectedIsMono ?? true,
  };
}

/**
 * Membuat buffer keheningan MP3 100% valid hasil encoder LAME (MPEG-1 Layer 3, 44.1kHz, 128kbps)
 * dengan mode channel (mono atau stereo) identik agar dekoder Chrome/Safari tidak pernah berhenti di sambungan.
 */
const silentChunkCache = new Map<string, { buffer: Buffer; durationSec: number }>();

export function createSilenceMp3Buffer(
  pauseMs: number,
  isMono = true
): {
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

  const cacheKey = `${isMono ? 'm' : 's'}_${frameCount}`;
  const cached = silentChunkCache.get(cacheKey);
  if (cached) return cached;

  const channels = isMono ? 1 : 2;
  const encoder = new Mp3Encoder(channels, 44100, 128);
  const zeroFrame = new Int16Array(1152);
  const encodedParts: Buffer[] = [];

  for (let i = 0; i < frameCount; i++) {
    const encoded = isMono
      ? encoder.encodeBuffer(zeroFrame)
      : encoder.encodeBuffer(zeroFrame, zeroFrame);
    if (encoded.length > 0) {
      encodedParts.push(Buffer.from(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    encodedParts.push(Buffer.from(flushed));
  }

  const rawSilent = Buffer.concat(encodedParts);
  const parsedSilent = stripAndMeasureMp3(rawSilent);
  const result = {
    buffer: parsedSilent.framesBuffer,
    durationSec: parsedSilent.durationSec,
  };

  if (silentChunkCache.size < 64) {
    silentChunkCache.set(cacheKey, result);
  }
  return result;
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
      const silence = createSilenceMp3Buffer(item.pauseAfterMs, parsed.isMono);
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
