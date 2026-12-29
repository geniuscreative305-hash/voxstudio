import { parsePcmSampleRate, pcmToMp3Buffer } from '@/lib/audio/pcm-to-mp3';
import type { CatalogVoice, ProviderSubscriptionInfo } from '@/types/database';
import { GEMINI_MODELS } from '../catalog';
import type {
  SynthesizeDialogueParams,
  SynthesizeDialogueResult,
  SynthesizeSpeechParams,
  SynthesizeSpeechResult,
  TTSModelDefinition,
  TTSProviderAdapter,
} from '../types';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * 30 Suara Resmi Prebuilt Google Gemini TTS (2.5 Flash TTS / 2.5 Pro TTS)
 */
export const GEMINI_PREBUILT_VOICES: CatalogVoice[] = [
  { voice_id: 'Zephyr', name: 'Zephyr', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Bright', language: 'multilingual' } },
  { voice_id: 'Puck', name: 'Puck', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Upbeat', language: 'multilingual' } },
  { voice_id: 'Charon', name: 'Charon', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Informative', language: 'multilingual' } },
  { voice_id: 'Kore', name: 'Kore', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Firm', language: 'multilingual' } },
  { voice_id: 'Fenrir', name: 'Fenrir', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Excitable', language: 'multilingual' } },
  { voice_id: 'Leda', name: 'Leda', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Youthful', language: 'multilingual' } },
  { voice_id: 'Orus', name: 'Orus', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Firm', language: 'multilingual' } },
  { voice_id: 'Aoede', name: 'Aoede', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Breezy', language: 'multilingual' } },
  { voice_id: 'Callirrhoe', name: 'Callirrhoe', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Easy-going', language: 'multilingual' } },
  { voice_id: 'Autonoe', name: 'Autonoe', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Bright', language: 'multilingual' } },
  { voice_id: 'Enceladus', name: 'Enceladus', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Breathy', language: 'multilingual' } },
  { voice_id: 'Iapetus', name: 'Iapetus', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Clear', language: 'multilingual' } },
  { voice_id: 'Umbriel', name: 'Umbriel', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Easy-going', language: 'multilingual' } },
  { voice_id: 'Algieba', name: 'Algieba', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Smooth', language: 'multilingual' } },
  { voice_id: 'Despina', name: 'Despina', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Smooth', language: 'multilingual' } },
  { voice_id: 'Erinome', name: 'Erinome', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Clear', language: 'multilingual' } },
  { voice_id: 'Algenib', name: 'Algenib', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Gravelly', language: 'multilingual' } },
  { voice_id: 'Rasalgethi', name: 'Rasalgethi', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Informative', language: 'multilingual' } },
  { voice_id: 'Laomedeia', name: 'Laomedeia', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Upbeat', language: 'multilingual' } },
  { voice_id: 'Achernar', name: 'Achernar', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Soft', language: 'multilingual' } },
  { voice_id: 'Alnilam', name: 'Alnilam', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Firm', language: 'multilingual' } },
  { voice_id: 'Schedar', name: 'Schedar', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Even', language: 'multilingual' } },
  { voice_id: 'Gacrux', name: 'Gacrux', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Mature', language: 'multilingual' } },
  { voice_id: 'Pulcherrima', name: 'Pulcherrima', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Forward', language: 'multilingual' } },
  { voice_id: 'Achird', name: 'Achird', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Friendly', language: 'multilingual' } },
  { voice_id: 'Zubenelgenubi', name: 'Zubenelgenubi', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Casual', language: 'multilingual' } },
  { voice_id: 'Vindemiatrix', name: 'Vindemiatrix', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Gentle', language: 'multilingual' } },
  { voice_id: 'Sadachbia', name: 'Sadachbia', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Lively', language: 'multilingual' } },
  { voice_id: 'Sadaltager', name: 'Sadaltager', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'male', descriptive: 'Knowledgeable', language: 'multilingual' } },
  { voice_id: 'Sulafat', name: 'Sulafat', provider: 'gemini', preview_url: null, category: 'prebuilt', labels: { gender: 'female', descriptive: 'Warm', language: 'multilingual' } },
];

interface GeminiErrorPayload {
  error?: {
    message?: string;
    status?: string;
    code?: number;
  };
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

async function parseGeminiError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as GeminiErrorPayload;
    if (data.error?.message) return data.error.message;
  } catch {
    // ignore JSON error
  }
  return `Gemini API error (${response.status} ${response.statusText})`;
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postGeminiGenerate(
  apiKey: string,
  modelId: string,
  body: Record<string, unknown>
): Promise<Buffer> {
  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(
    modelId
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  let lastError = 'Gagal menghubungi Google Gemini TTS.';

  // Retry halus hingga 2 kali untuk menghadapi rate limit 429 / 503 di Free Tier
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (response.ok) {
      const data = (await response.json()) as GeminiGenerateResponse;
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find((p) => p.inlineData?.data);

      if (!audioPart?.inlineData?.data) {
        throw new Error(
          'Gemini tidak mengembalikan data audio. Pastikan teks valid dan tidak terblokir filter konten.'
        );
      }

      const rawPcm = Buffer.from(audioPart.inlineData.data, 'base64');
      const mime = audioPart.inlineData.mimeType ?? 'audio/L16;codec=pcm;rate=24000';

      // Jika suatu saat Google langsung mengembalikan audio/mpeg, kembalikan langsung
      if (mime.toLowerCase().includes('mpeg') || mime.toLowerCase().includes('mp3')) {
        return rawPcm;
      }

      const sampleRate = parsePcmSampleRate(mime);
      return pcmToMp3Buffer(rawPcm, sampleRate);
    }

    lastError = await parseGeminiError(response);

    if ((response.status === 429 || response.status === 503) && attempt < 2) {
      await sleep((attempt + 1) * 2500);
      continue;
    }

    throw new Error(lastError);
  }

  throw new Error(lastError);
}

/**
 * Bersihkan SSML <break> karena Gemini TTS tidak mendukung tag SSML XML mentah.
 */
function sanitizeTextForGemini(text: string): string {
  return text
    .replace(/<break\b[^>]*\/?>/gi, ' ... ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export class GeminiProvider implements TTSProviderAdapter {
  readonly id = 'gemini' as const;
  readonly displayName = 'Google Gemini TTS';
  readonly isAvailable = true;

  getModels(): TTSModelDefinition[] {
    return GEMINI_MODELS;
  }

  async validateKey(apiKey: string): Promise<ProviderSubscriptionInfo> {
    const response = await fetch(
      `${GEMINI_API_BASE}/models?key=${encodeURIComponent(apiKey)}&pageSize=20`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      }
    );

    if (!response.ok) {
      const msg = await parseGeminiError(response);
      throw new Error(msg);
    }

    return {
      provider: 'gemini',
      isValid: true,
      tier: 'google-ai-studio',
      isPaid: false,
      characterCount: 0,
      characterLimit: 0,
      remainingChars: 0,
      licenseBadge: 'Google AI Studio Aktif',
      licenseHint:
        'API Key Gemini valid (kuota mengikuti paket Free Tier / Billing Google AI Studio Anda).',
    };
  }

  async listVoices(_apiKey: string): Promise<CatalogVoice[]> {
    return GEMINI_PREBUILT_VOICES;
  }

  async synthesizeSpeech(params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult> {
    const cleanText = sanitizeTextForGemini(params.text);
    const style = params.styleInstruction?.trim();
    const promptText = style
      ? `Ucapkan kalimat berikut dengan gaya (${style}), tanpa membacakan arahan gayanya:\n${cleanText}`
      : cleanText;

    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: promptText }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voiceId || 'Kore',
            },
          },
        },
      },
    };

    const mp3Buffer = await postGeminiGenerate(params.apiKey, params.modelId, body);
    return {
      audioBuffer: mp3Buffer,
      contentType: 'audio/mpeg',
    };
  }

  async synthesizeDialogue(
    params: SynthesizeDialogueParams
  ): Promise<SynthesizeDialogueResult> {
    const uniqueVoices = Array.from(new Set(params.inputs.map((t) => t.voiceId)));

    // Jika hanya 1 suara unik di chunk ini, pakai single-speaker agar lebih bersih & stabil
    if (uniqueVoices.length <= 1) {
      const joined = params.inputs.map((t) => sanitizeTextForGemini(t.text)).join('\n');
      const firstStyle = params.inputs.find((t) => t.styleInstruction)?.styleInstruction;
      const single = await this.synthesizeSpeech({
        apiKey: params.apiKey,
        voiceId: uniqueVoices[0] || 'Kore',
        modelId: params.modelId,
        text: joined,
        styleInstruction: firstStyle,
        voiceSettings: params.voiceSettings ?? {
          speed: 1,
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0,
          language_code: 'id',
        },
      });
      return {
        audioBuffer: single.audioBuffer,
        contentType: 'audio/mpeg',
      };
    }

    // Native multiSpeakerVoiceConfig Gemini mendukung tepat 2 pembicara per panggilan
    const voiceToSpeaker = new Map<string, string>();
    const speakerVoiceConfigs = uniqueVoices.slice(0, 2).map((voiceName, idx) => {
      const label = `Speaker${idx + 1}`;
      voiceToSpeaker.set(voiceName, label);
      return {
        speaker: label,
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName,
          },
        },
      };
    });

    const hasStyles = params.inputs.some((t) => Boolean(t.styleInstruction?.trim()));
    const scriptLines = params.inputs.map((turn) => {
      const speakerLabel = voiceToSpeaker.get(turn.voiceId) ?? 'Speaker1';
      const clean = sanitizeTextForGemini(turn.text);
      const style = turn.styleInstruction?.trim();
      return style ? `${speakerLabel} (${style}): ${clean}` : `${speakerLabel}: ${clean}`;
    });

    const promptBody = hasStyles
      ? `Bacakan percakapan berikut sesuai arahan gaya dalam tanda kurung (jangan membacakan teks dalam tanda kurung):\n${scriptLines.join('\n')}`
      : scriptLines.join('\n');

    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: promptBody }],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs,
          },
        },
      },
    };

    const mp3Buffer = await postGeminiGenerate(params.apiKey, params.modelId, body);
    return {
      audioBuffer: mp3Buffer,
      contentType: 'audio/mpeg',
    };
  }
}
