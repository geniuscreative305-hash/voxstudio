export type ProviderId = 'elevenlabs' | 'openai' | 'gemini';

export type ProjectMode = 'single' | 'narration' | 'custom_dialog';

export type RenderMethod = 'dialogue_api' | 'per_segment_cache';

export type ProjectStatus = 'draft' | 'rendering' | 'completed' | 'failed';

export type UnlabeledBehavior = 'merge' | 'warn';

export interface VoiceSettings {
  speed: number;
  stability: number;
  similarity_boost: number;
  style: number;
  language_code: string;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  speed: 1.0,
  stability: 0.5,
  similarity_boost: 0.75,
  style: 0.0,
  language_code: 'id',
};

export interface UserProviderKeyRecord {
  id: string;
  user_id: string;
  provider: ProviderId;
  key_hint: string;
  plan_tier: string | null;
  is_valid: boolean;
  last_checked_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProviderSubscriptionInfo {
  provider: ProviderId;
  isValid: boolean;
  tier: string;
  isPaid: boolean;
  characterCount: number;
  characterLimit: number;
  remainingChars: number;
  nextResetUnix?: number | null;
  licenseBadge: string;
  licenseHint: string;
}

export interface CatalogVoice {
  voice_id: string;
  name: string;
  provider: ProviderId;
  preview_url: string | null;
  category?: string;
  labels: Record<string, string>;
}

export interface FavoriteVoiceRecord {
  id: string;
  user_id: string;
  provider: ProviderId;
  voice_id: string;
  voice_name: string;
  preview_url: string | null;
  labels_json: Record<string, string>;
  created_at: string;
}

export interface SeriesRecord {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  default_provider: ProviderId;
  default_model_id: string | null;
  created_at: string;
  updated_at: string;
  characters?: SeriesCharacterRecord[];
}

export interface SeriesCharacterRecord {
  id: string;
  series_id: string;
  user_id: string;
  character_name: string;
  is_narrator: boolean;
  color_hex: string;
  provider: ProviderId;
  voice_id: string;
  voice_name: string;
  model_id: string;
  voice_settings: VoiceSettings;
  created_at: string;
  updated_at: string;
}

export interface GlossaryRuleRecord {
  id: string;
  user_id: string;
  series_id: string | null;
  source_term: string;
  replacement_text: string;
  is_case_sensitive: boolean;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectRecord {
  id: string;
  user_id: string;
  series_id: string | null;
  title: string;
  mode: ProjectMode;
  render_method: RenderMethod;
  provider: ProviderId;
  model_id: string;
  raw_script: string;
  use_glossary: boolean;
  default_pause_ms: number;
  final_audio_path: string | null;
  total_chars: number;
  billed_chars: number;
  estimated_cost_usd: number;
  duration_sec: number;
  is_pinned: boolean;
  status: ProjectStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  series?: { id: string; name: string } | null;
  signed_audio_url?: string | null;
  segments?: ProjectSegmentRecord[];
}

export interface ProjectSegmentRecord {
  id: string;
  project_id: string;
  user_id: string;
  order_index: number;
  chunk_group: number;
  speaker_name: string;
  text_content: string;
  processed_text: string;
  voice_id: string;
  voice_name: string | null;
  voice_settings: VoiceSettings;
  pause_after_ms: number;
  content_hash: string;
  segment_audio_path: string | null;
  start_time_sec: number;
  end_time_sec: number;
  duration_sec: number;
  cache_expires_at: string | null;
  status: string;
  created_at: string;
}

export interface ParsedSegment {
  orderIndex: number;
  speakerName: string;
  isNarrator: boolean;
  textContent: string;
  sourceTimestamp?: string;
  styleInstruction?: string;
  pauseAfterMs: number;
  mergedContinuation?: boolean;
  hasWarning?: boolean;
  warningMessage?: string;
}

export interface CharacterCastState {
  characterName: string;
  isNarrator: boolean;
  colorHex: string;
  voiceId: string;
  voiceName: string;
  modelId: string;
  voiceSettings: VoiceSettings;
  lineCount: number;
  charCount: number;
}
