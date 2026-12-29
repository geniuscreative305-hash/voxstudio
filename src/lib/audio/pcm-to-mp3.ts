import { Mp3Encoder } from '@breezystack/lamejs';

const TARGET_SAMPLE_RATE = 44100;
const TARGET_KBPS = 128;
const CHUNK_SAMPLES = 1152;

/**
 * Ekstrak sample rate dari mimeType Gemini (contoh: "audio/L16;codec=pcm;rate=24000" -> 24000).
 */
export function parsePcmSampleRate(mimeType?: string | null): number {
  if (!mimeType) return 24000;
  const match = mimeType.match(/rate=(\d+)/i);
  if (match) {
    const rate = Number(match[1]);
    if (Number.isFinite(rate) && rate >= 8000 && rate <= 96000) {
      return rate;
    }
  }
  return 24000;
}

/**
 * Resample PCM 16-bit mono dari sourceRate (mis. 24000Hz) ke 44100Hz dengan interpolasi linear
 * agar 100% seragam dengan format mp3_44100_128 milik VoxStudio.
 */
function resampleMonoInt16(
  input: Int16Array,
  sourceRate: number,
  targetRate: number
): Int16Array {
  if (sourceRate === targetRate || input.length === 0) {
    return input;
  }

  const ratio = sourceRate / targetRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcPos = i * ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcPos - idx0;
    const sample = input[idx0] + (input[idx1] - input[idx0]) * frac;
    output[i] = Math.max(-32768, Math.min(32767, Math.round(sample)));
  }

  return output;
}

/**
 * Konversi raw PCM 16-bit signed little-endian mono (output Google Gemini TTS)
 * menjadi MP3 MPEG-1 Layer 3 44.1kHz 128kbps murni di Node.js tanpa FFmpeg.
 */
export function pcmToMp3Buffer(pcmBuffer: Buffer, sourceSampleRate = 24000): Buffer {
  const sampleCount = Math.floor(pcmBuffer.length / 2);
  if (sampleCount <= 0) {
    return Buffer.alloc(0);
  }

  const monoSamples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    monoSamples[i] = pcmBuffer.readInt16LE(i * 2);
  }

  const resampled = resampleMonoInt16(monoSamples, sourceSampleRate, TARGET_SAMPLE_RATE);

  // Encode sebagai stereo identik (2 channel, 44.1kHz, 128kbps) agar selaras 100% dengan frame hening mp3-stitcher
  const encoder = new Mp3Encoder(2, TARGET_SAMPLE_RATE, TARGET_KBPS);
  const mp3Parts: Buffer[] = [];

  for (let i = 0; i < resampled.length; i += CHUNK_SAMPLES) {
    const slice = resampled.subarray(i, Math.min(i + CHUNK_SAMPLES, resampled.length));
    const encoded = encoder.encodeBuffer(slice, slice);
    if (encoded.length > 0) {
      mp3Parts.push(Buffer.from(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(Buffer.from(flushed));
  }

  return Buffer.concat(mp3Parts);
}
