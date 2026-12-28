import type { CatalogVoice, ProviderSubscriptionInfo } from '@/types/database';
import { GEMINI_MODELS } from '../catalog';
import type {
  SynthesizeSpeechParams,
  SynthesizeSpeechResult,
  TTSModelDefinition,
  TTSProviderAdapter,
} from '../types';

export class GeminiProvider implements TTSProviderAdapter {
  readonly id = 'gemini' as const;
  readonly displayName = 'Google Gemini TTS';
  readonly isAvailable = false;

  getModels(): TTSModelDefinition[] {
    return GEMINI_MODELS;
  }

  async validateKey(_apiKey: string): Promise<ProviderSubscriptionInfo> {
    throw new Error('Adapter Google Gemini TTS belum diaktifkan pada tahap MVP.');
  }

  async listVoices(_apiKey: string): Promise<CatalogVoice[]> {
    return [];
  }

  async synthesizeSpeech(_params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult> {
    throw new Error('Adapter Google Gemini TTS belum diaktifkan pada tahap MVP.');
  }
}
