import type { CatalogVoice, ProviderSubscriptionInfo } from '@/types/database';
import { OPENAI_MODELS } from '../catalog';
import type {
  SynthesizeSpeechParams,
  SynthesizeSpeechResult,
  TTSModelDefinition,
  TTSProviderAdapter,
} from '../types';

export class OpenAIProvider implements TTSProviderAdapter {
  readonly id = 'openai' as const;
  readonly displayName = 'OpenAI TTS';
  readonly isAvailable = false;

  getModels(): TTSModelDefinition[] {
    return OPENAI_MODELS;
  }

  async validateKey(_apiKey: string): Promise<ProviderSubscriptionInfo> {
    throw new Error('Adapter OpenAI TTS belum diaktifkan pada tahap MVP.');
  }

  async listVoices(_apiKey: string): Promise<CatalogVoice[]> {
    return [];
  }

  async synthesizeSpeech(_params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult> {
    throw new Error('Adapter OpenAI TTS belum diaktifkan pada tahap MVP.');
  }
}
