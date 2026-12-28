import type { ProviderId } from '@/types/database';
import { ElevenLabsProvider } from './providers/elevenlabs';
import { GeminiProvider } from './providers/gemini';
import { OpenAIProvider } from './providers/openai';
import type { TTSProviderAdapter } from './types';

const registry: Record<ProviderId, TTSProviderAdapter> = {
  elevenlabs: new ElevenLabsProvider(),
  openai: new OpenAIProvider(),
  gemini: new GeminiProvider(),
};

export function getTTSProvider(provider: ProviderId): TTSProviderAdapter {
  const adapter = registry[provider];
  if (!adapter) {
    throw new Error(`Provider TTS tidak dikenal: ${provider}`);
  }
  return adapter;
}

export function listTTSProviders(): Array<{
  id: ProviderId;
  displayName: string;
  isAvailable: boolean;
}> {
  return Object.values(registry).map((adapter) => ({
    id: adapter.id,
    displayName: adapter.displayName,
    isAvailable: adapter.isAvailable,
  }));
}
