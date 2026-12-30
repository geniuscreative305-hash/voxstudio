import type { ProviderId } from '@/types/database';
import type { TTSModelDefinition } from './types';

export const ELEVENLABS_MODELS: TTSModelDefinition[] = [
  {
    id: 'eleven_v4',
    provider: 'elevenlabs',
    name: 'Eleven v4',
    badge: 'V4',
    description:
      'Rekomendasi kualitas puncak. Dukung Bahasa Indonesia & Sunda, Text to Dialogue, serta audio tags.',
    maxChars: 100_000,
    pricePer1kCharsUsd: 0.08,
    supportsDialogue: true,
    supportsAudioTags: true,
    supportsSpeed: true,
    supportsSundanese: true,
    recommendedFor: 'quality',
  },
  {
    id: 'eleven_v4_turbo',
    provider: 'elevenlabs',
    name: 'Eleven v4 Turbo',
    badge: 'V4T',
    description:
      'Rekomendasi hemat & draf cepat. Dukung Bahasa Indonesia & Sunda, Text to Dialogue, serta audio tags.',
    maxChars: 100_000,
    pricePer1kCharsUsd: 0.04,
    supportsDialogue: true,
    supportsAudioTags: true,
    supportsSpeed: true,
    supportsSundanese: true,
    recommendedFor: 'budget',
  },
  {
    id: 'eleven_v3',
    provider: 'elevenlabs',
    name: 'Eleven v3',
    badge: 'V3',
    description:
      'Ekspresif dengan audio tags ([laughs], [whispers], [sighs], [curious]). Slider Speed otomatis nonaktif.',
    maxChars: 5_000,
    pricePer1kCharsUsd: 0.08,
    supportsDialogue: true,
    supportsAudioTags: true,
    supportsSpeed: false,
    supportsSundanese: false,
  },
  {
    id: 'eleven_multilingual_v2',
    provider: 'elevenlabs',
    name: 'Eleven Multilingual v2',
    badge: 'V2',
    description:
      'Stabil untuk narasi Bahasa Indonesia panjang. Tidak mendukung audio tags kurung siku.',
    maxChars: 10_000,
    pricePer1kCharsUsd: 0.08,
    supportsDialogue: false,
    supportsAudioTags: false,
    supportsSpeed: true,
    supportsSundanese: false,
    warnOnAudioTags: true,
  },
  {
    id: 'eleven_flash_v2_5',
    provider: 'elevenlabs',
    name: 'Eleven Flash v2.5',
    badge: 'F2.5',
    description: 'Sangat cepat & ekonomis untuk Bahasa Indonesia dengan batas hingga 40.000 karakter.',
    maxChars: 40_000,
    pricePer1kCharsUsd: 0.04,
    supportsDialogue: false,
    supportsAudioTags: false,
    supportsSpeed: true,
    supportsSundanese: false,
    warnOnAudioTags: true,
  },
];

export const OPENAI_MODELS: TTSModelDefinition[] = [
  {
    id: 'gpt-4o-mini-tts',
    provider: 'openai',
    name: 'OpenAI GPT-4o Mini TTS (Segera Hadir)',
    badge: 'OA',
    description: 'Adapter modular siap diaktifkan pada rilis pasca-MVP.',
    maxChars: 4_096,
    pricePer1kCharsUsd: 0.015,
    supportsDialogue: false,
    supportsAudioTags: false,
    supportsSpeed: true,
    supportsSundanese: false,
  },
];

export const GEMINI_MODELS: TTSModelDefinition[] = [
  {
    id: 'gemini-2.5-flash-preview-tts',
    provider: 'gemini',
    name: 'Gemini 2.5 Flash TTS',
    badge: 'G2.5F',
    description:
      'Cepat, hemat, dan mendukung Free Tier Google AI Studio. Bahasa Indonesia & multi-karakter.',
    maxChars: 8_000,
    pricePer1kCharsUsd: 0.01,
    supportsDialogue: true,
    supportsAudioTags: false,
    supportsSpeed: false,
    supportsSundanese: true,
    recommendedFor: 'budget',
  },
  {
    id: 'gemini-2.5-pro-preview-tts',
    provider: 'gemini',
    name: 'Gemini 2.5 Pro TTS',
    badge: 'G2.5P',
    description:
      'Kualitas intonasi dan artikulasi tertinggi dari keluarga Google Gemini TTS.',
    maxChars: 8_000,
    pricePer1kCharsUsd: 0.02,
    supportsDialogue: true,
    supportsAudioTags: false,
    supportsSpeed: false,
    supportsSundanese: true,
    recommendedFor: 'quality',
  },
];

export const ALL_MODELS: TTSModelDefinition[] = [
  ...ELEVENLABS_MODELS,
  ...OPENAI_MODELS,
  ...GEMINI_MODELS,
];

export function getModelsByProvider(provider: ProviderId): TTSModelDefinition[] {
  return ALL_MODELS.filter((m) => m.provider === provider);
}

export function getModelDefinition(modelId: string): TTSModelDefinition {
  return (
    ALL_MODELS.find((m) => m.id === modelId) ??
    ELEVENLABS_MODELS[0]
  );
}

export function estimateCostUsd(billedChars: number, modelId: string): number {
  const model = getModelDefinition(modelId);
  if (billedChars <= 0) return 0;
  return Number(((billedChars / 1000) * model.pricePer1kCharsUsd).toFixed(4));
}

export const SUPPORTED_LANGUAGES = [
  { code: 'id', label: 'Indonesian (Bahasa Indonesia)', v4Only: false },
  { code: 'su', label: 'Sundanese (Bahasa Sunda — v4)', v4Only: true },
  { code: 'auto', label: 'Auto Detect', v4Only: false },
  { code: 'en', label: 'English', v4Only: false },
  { code: 'ms', label: 'Malay (Bahasa Melayu)', v4Only: false },
] as const;

export const QUICK_AUDIO_TAGS = [
  { tag: '[laughs]', label: 'Tertawa' },
  { tag: '[whispers]', label: 'Berbisik' },
  { tag: '[sighs]', label: 'Menghela napas' },
  { tag: '[curious]', label: 'Penasaran' },
  { tag: '[excited]', label: 'Antusias' },
  { tag: '[calm]', label: 'Tenang' },
] as const;

export const QUICK_BREAK_TAGS = [
  { tag: '<break time="0.5s" />', label: 'Jeda 0.5d' },
  { tag: '<break time="1.0s" />', label: 'Jeda 1d' },
  { tag: '<break time="2.0s" />', label: 'Jeda 2d' },
  { tag: '<break time="3.0s" />', label: 'Jeda 3d (Maks)' },
] as const;

export const AUDIO_TAG_REGEX = /\[(?:laughs|whispers|sighs|curious|excited|calm|sad|angry|giggles|gasps|chuckles|pause|sarcastic|cheerful|nervous|tired|shouting|[a-zA-Z\s]{2,24})\]/i;

/**
 * Mengecek apakah sebuah suara ElevenLabs diblokir untuk akun Free via API
 * (ElevenLabs Free hanya mengizinkan kategori 'premade' melalui API; Voice Library/professional/cloned diblokir).
 */
export function isVoiceBlockedOnFreeApi(
  voice: { provider: ProviderId; category?: string } | undefined | null,
  isFreeElevenLabsPlan: boolean
): boolean {
  if (!isFreeElevenLabsPlan || !voice || voice.provider !== 'elevenlabs') {
    return false;
  }
  const cat = (voice.category ?? '').toLowerCase().trim();
  if (!cat) return false;
  return cat !== 'premade';
}
