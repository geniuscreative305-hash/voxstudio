import type {
  CatalogVoice,
  ProviderSubscriptionInfo,
} from '@/types/database';
import { ELEVENLABS_MODELS, getModelDefinition } from '../catalog';
import type {
  DialogueSegmentTimestamp,
  SynthesizeDialogueParams,
  SynthesizeDialogueResult,
  SynthesizeSpeechParams,
  SynthesizeSpeechResult,
  TTSModelDefinition,
  TTSProviderAdapter,
} from '../types';

const ELEVENLABS_BASE = 'https://api.elevenlabs.io/v1';
const OUTPUT_FORMAT = 'mp3_44100_128';

interface ElevenLabsSubscriptionResponse {
  tier?: string;
  character_count?: number;
  character_limit?: number;
  next_character_count_reset_unix?: number;
  status?: string;
}

interface ElevenLabsVoicesResponse {
  voices?: Array<{
    voice_id: string;
    name: string;
    preview_url?: string | null;
    category?: string;
    labels?: Record<string, string>;
  }>;
}

interface ElevenLabsDialogueTimestampResponse {
  audio_base64?: string;
  voice_segments?: Array<{
    dialogue_input_index?: number;
    start_time_seconds?: number;
    end_time_seconds?: number;
  }>;
  alignment?: {
    character_start_times_seconds?: number[];
    character_end_times_seconds?: number[];
  };
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      detail?: { message?: string; status?: string } | string;
      message?: string;
    };
    if (typeof data.detail === 'string') return data.detail;
    if (data.detail?.message) return data.detail.message;
    if (data.message) return data.message;
  } catch {
    // ignore JSON parse failure
  }
  return `ElevenLabs API error (${response.status} ${response.statusText})`;
}

/**
 * Petakan kata kunci arahan ekspresi Indonesia ke audio tags resmi ElevenLabs v3/v4
 * tanpa pernah membacakan label ekspresinya secara harfiah.
 */
function enrichTextWithElevenLabsTags(
  text: string,
  styleInstruction: string | undefined,
  supportsAudioTags: boolean
): string {
  if (!supportsAudioTags || !styleInstruction?.trim()) return text;
  if (/\[[a-zA-Z\s]{2,24}\]/.test(text)) return text;

  const lower = styleInstruction.toLowerCase();
  const tags: string[] = [];
  if (/(tertawa|ketawa|tawa|sinis)/.test(lower)) tags.push('[laughs]');
  else if (/(berbisik|bisik)/.test(lower)) tags.push('[whispers]');
  else if (/(menghela|lelah|pasrah)/.test(lower)) tags.push('[sighs]');
  else if (/(heran|penasaran)/.test(lower)) tags.push('[curious]');
  else if (/(antusias|semangat)/.test(lower)) tags.push('[excited]');
  else if (/(tenang|lembut|teduh)/.test(lower)) tags.push('[calm]');

  return tags.length > 0 ? `${tags[0]} ${text}` : text;
}

export class ElevenLabsProvider implements TTSProviderAdapter {
  readonly id = 'elevenlabs' as const;
  readonly displayName = 'ElevenLabs';
  readonly isAvailable = true;

  getModels(): TTSModelDefinition[] {
    return ELEVENLABS_MODELS;
  }

  async validateKey(apiKey: string): Promise<ProviderSubscriptionInfo> {
    const response = await fetch(`${ELEVENLABS_BASE}/user/subscription`, {
      method: 'GET',
      headers: {
        'xi-api-key': apiKey,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      const errMsg = await parseErrorMessage(response);
      throw new Error(errMsg);
    }

    const data = (await response.json()) as ElevenLabsSubscriptionResponse;
    const tier = (data.tier || 'free').toLowerCase();
    const isPaid = tier !== 'free' && tier !== 'trial';
    const characterCount = Number(data.character_count ?? 0);
    const characterLimit = Number(data.character_limit ?? 0);
    const remainingChars = Math.max(0, characterLimit - characterCount);

    return {
      provider: 'elevenlabs',
      isValid: true,
      tier,
      isPaid,
      characterCount,
      characterLimit,
      remainingChars,
      nextResetUnix: data.next_character_count_reset_unix ?? null,
      licenseBadge: isPaid ? 'Commercial License Aktif' : 'Paket Free (Nonkomersial)',
      licenseHint: isPaid
        ? 'Commercial License Aktif — hindari fitur beta untuk produksi komersial.'
        : 'Nonkomersial - Cantumkan elevenlabs.io atau 11.ai saat publikasi.',
    };
  }

  async listVoices(apiKey: string): Promise<CatalogVoice[]> {
    const response = await fetch(`${ELEVENLABS_BASE}/voices`, {
      method: 'GET',
      headers: {
        'xi-api-key': apiKey,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      const errMsg = await parseErrorMessage(response);
      throw new Error(errMsg);
    }

    const data = (await response.json()) as ElevenLabsVoicesResponse;
    return (data.voices ?? []).map((voice) => ({
      voice_id: voice.voice_id,
      name: voice.name,
      provider: 'elevenlabs',
      preview_url: voice.preview_url ?? null,
      category: voice.category ?? 'premade',
      labels: voice.labels ?? {},
    }));
  }

  async synthesizeSpeech(params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult> {
    const model = getModelDefinition(params.modelId);
    const voiceSettingsPayload: Record<string, number | boolean> = {
      stability: clamp(params.voiceSettings.stability, 0, 1),
      similarity_boost: clamp(params.voiceSettings.similarity_boost, 0, 1),
      style: clamp(params.voiceSettings.style, 0, 1),
    };

    // Eleven v3 wajib menonaktifkan parameter speed
    if (model.supportsSpeed) {
      voiceSettingsPayload.speed = clamp(params.voiceSettings.speed, 0.7, 1.2);
    }

    const enrichedText = enrichTextWithElevenLabsTags(
      params.text,
      params.styleInstruction,
      model.supportsAudioTags
    );

    const body: Record<string, unknown> = {
      text: enrichedText,
      model_id: params.modelId,
      voice_settings: voiceSettingsPayload,
    };

    const lang = params.voiceSettings.language_code;
    if (lang && lang !== 'auto') {
      // Bahasa Sunda ('su') khusus keluarga v4
      if (lang !== 'su' || model.supportsSundanese) {
        body.language_code = lang;
      }
    }

    const url = `${ELEVENLABS_BASE}/text-to-speech/${encodeURIComponent(
      params.voiceId
    )}?output_format=${OUTPUT_FORMAT}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'xi-api-key': params.apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errMsg = await parseErrorMessage(response);
      throw new Error(errMsg);
    }

    const arrayBuffer = await response.arrayBuffer();
    return {
      audioBuffer: Buffer.from(arrayBuffer),
      contentType: 'audio/mpeg',
    };
  }

  async synthesizeDialogue(
    params: SynthesizeDialogueParams
  ): Promise<SynthesizeDialogueResult> {
    const model = getModelDefinition(params.modelId);
    const payload: Record<string, unknown> = {
      model_id: params.modelId,
      inputs: params.inputs.map((turn) => ({
        voice_id: turn.voiceId,
        text: enrichTextWithElevenLabsTags(
          turn.text,
          turn.styleInstruction,
          model.supportsAudioTags
        ),
      })),
    };

    if (params.voiceSettings) {
      const settings: Record<string, number> = {
        stability: clamp(params.voiceSettings.stability, 0, 1),
      };
      if (model.supportsSpeed) {
        settings.speed = clamp(params.voiceSettings.speed, 0.7, 1.2);
      }
      payload.settings = settings;
    }

    // Coba endpoint Text to Dialogue with Timestamps lebih dulu untuk koordinat per segmen
    const withTimestampsUrl = `${ELEVENLABS_BASE}/text-to-dialogue/with-timestamps?output_format=${OUTPUT_FORMAT}`;
    const tsResponse = await fetch(withTimestampsUrl, {
      method: 'POST',
      headers: {
        'xi-api-key': params.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (tsResponse.ok) {
      const data = (await tsResponse.json()) as ElevenLabsDialogueTimestampResponse;
      if (data.audio_base64) {
        const audioBuffer = Buffer.from(data.audio_base64, 'base64');
        const segmentTimestamps = extractDialogueTimestamps(data, params.inputs.length);
        return {
          audioBuffer,
          contentType: 'audio/mpeg',
          segmentTimestamps,
        };
      }
    }

    // Fallback ke endpoint standar POST /v1/text-to-dialogue (raw MP3)
    const standardUrl = `${ELEVENLABS_BASE}/text-to-dialogue?output_format=${OUTPUT_FORMAT}`;
    const stdResponse = await fetch(standardUrl, {
      method: 'POST',
      headers: {
        'xi-api-key': params.apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify(payload),
    });

    if (!stdResponse.ok) {
      const errMsg = await parseErrorMessage(stdResponse);
      throw new Error(errMsg);
    }

    const arrayBuffer = await stdResponse.arrayBuffer();
    return {
      audioBuffer: Buffer.from(arrayBuffer),
      contentType: 'audio/mpeg',
    };
  }
}

function extractDialogueTimestamps(
  data: ElevenLabsDialogueTimestampResponse,
  expectedCount: number
): DialogueSegmentTimestamp[] | undefined {
  if (Array.isArray(data.voice_segments) && data.voice_segments.length > 0) {
    const grouped = new Map<number, { start: number; end: number }>();

    for (const seg of data.voice_segments) {
      const idx =
        typeof seg.dialogue_input_index === 'number' ? seg.dialogue_input_index : -1;
      const start = Number(seg.start_time_seconds ?? 0);
      const end = Number(seg.end_time_seconds ?? start);
      if (idx < 0 || idx >= expectedCount) continue;

      const existing = grouped.get(idx);
      if (!existing) {
        grouped.set(idx, { start, end });
      } else {
        existing.start = Math.min(existing.start, start);
        existing.end = Math.max(existing.end, end);
      }
    }

    if (grouped.size > 0) {
      return Array.from(grouped.entries())
        .sort(([a], [b]) => a - b)
        .map(([inputIndex, range]) => ({
          inputIndex,
          startTimeSec: range.start,
          endTimeSec: range.end,
        }));
    }
  }

  return undefined;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
