import type {
  CatalogVoice,
  ProviderId,
  ProviderSubscriptionInfo,
  VoiceSettings,
} from '@/types/database';

export interface TTSModelDefinition {
  id: string;
  provider: ProviderId;
  name: string;
  badge?: string;
  description: string;
  maxChars: number;
  pricePer1kCharsUsd: number;
  supportsDialogue: boolean;
  supportsAudioTags: boolean;
  supportsSpeed: boolean;
  supportsSundanese: boolean;
  warnOnAudioTags?: boolean;
  recommendedFor?: 'quality' | 'budget';
}

export interface SynthesizeSpeechParams {
  apiKey: string;
  voiceId: string;
  modelId: string;
  text: string;
  styleInstruction?: string;
  voiceSettings: VoiceSettings;
}

export interface SynthesizeSpeechResult {
  audioBuffer: Buffer;
  contentType: 'audio/mpeg';
  durationHintSec?: number;
}

export interface DialogueInputTurn {
  voiceId: string;
  text: string;
  styleInstruction?: string;
}

export interface SynthesizeDialogueParams {
  apiKey: string;
  modelId: string;
  inputs: DialogueInputTurn[];
  voiceSettings?: VoiceSettings;
}

export interface DialogueSegmentTimestamp {
  inputIndex: number;
  startTimeSec: number;
  endTimeSec: number;
}

export interface SynthesizeDialogueResult {
  audioBuffer: Buffer;
  contentType: 'audio/mpeg';
  segmentTimestamps?: DialogueSegmentTimestamp[];
}

export interface TTSProviderAdapter {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly isAvailable: boolean;
  validateKey(apiKey: string): Promise<ProviderSubscriptionInfo>;
  listVoices(apiKey: string): Promise<CatalogVoice[]>;
  getModels(): TTSModelDefinition[];
  synthesizeSpeech(params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult>;
  synthesizeDialogue?(params: SynthesizeDialogueParams): Promise<SynthesizeDialogueResult>;
}
