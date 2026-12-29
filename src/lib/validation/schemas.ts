import { z } from 'zod';

export const providerSchema = z.enum(['elevenlabs', 'openai', 'gemini']);

export const projectModeSchema = z.enum(['single', 'narration', 'custom_dialog']);

export const renderMethodSchema = z.enum(['dialogue_api', 'per_segment_cache']);

export const voiceSettingsSchema = z.object({
  speed: z.number().min(0.7).max(1.2).default(1.0),
  stability: z.number().min(0).max(1).default(0.5),
  similarity_boost: z.number().min(0).max(1).default(0.75),
  style: z.number().min(0).max(1).default(0.0),
  language_code: z.string().min(2).max(10).default('id'),
});

export const saveKeySchema = z.object({
  provider: providerSchema.default('elevenlabs'),
  apiKey: z.string().trim().min(10, 'API Key terlalu pendek.').max(300),
});

export const deleteKeySchema = z.object({
  provider: providerSchema.default('elevenlabs'),
});

export const testKeySchema = z.object({
  provider: providerSchema.default('elevenlabs'),
  apiKey: z.string().trim().min(10).max(300).optional(),
});

export const favoriteVoiceCreateSchema = z.object({
  provider: providerSchema.default('elevenlabs'),
  voice_id: z.string().trim().min(1).max(120),
  voice_name: z.string().trim().min(1).max(160),
  preview_url: z.string().url().nullable().optional(),
  labels_json: z.record(z.string()).optional().default({}),
});

export const favoriteVoiceDeleteSchema = z.object({
  provider: providerSchema.default('elevenlabs'),
  voice_id: z.string().trim().min(1).max(120),
});

export const seriesCreateSchema = z.object({
  name: z.string().trim().min(1, 'Nama seri wajib diisi.').max(120),
  description: z.string().trim().max(500).nullable().optional(),
  default_provider: providerSchema.default('elevenlabs'),
  default_model_id: z.string().trim().min(1).max(80).default('eleven_v4'),
});

export const seriesUpdateSchema = seriesCreateSchema.partial();

export const seriesCharacterItemSchema = z.object({
  character_name: z.string().trim().min(1).max(80),
  is_narrator: z.boolean().default(false),
  color_hex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default('#111827'),
  provider: providerSchema.default('elevenlabs'),
  voice_id: z.string().trim().min(1).max(120),
  voice_name: z.string().trim().min(1).max(160),
  model_id: z.string().trim().min(1).max(80).default('eleven_v4'),
  voice_settings: voiceSettingsSchema.default({
    speed: 1.0,
    stability: 0.5,
    similarity_boost: 0.75,
    style: 0.0,
    language_code: 'id',
  }),
});

export const seriesCharactersBulkSchema = z.object({
  characters: z.array(seriesCharacterItemSchema).min(1).max(50),
});

export const glossaryCreateSchema = z.object({
  series_id: z.string().uuid().nullable().optional(),
  source_term: z.string().trim().min(1, 'Kata sumber wajib diisi.').max(120),
  replacement_text: z.string().trim().min(1, 'Ejaan pelafalan wajib diisi.').max(200),
  is_case_sensitive: z.boolean().default(false),
  is_active: z.boolean().default(true),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const glossaryUpdateSchema = glossaryCreateSchema.partial();

export const projectPatchSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  is_pinned: z.boolean().optional(),
});

export const renderSegmentInputSchema = z.object({
  orderIndex: z.number().int().min(0),
  speakerName: z.string().trim().min(1).max(80),
  textContent: z.string().trim().min(1).max(100_000),
  styleInstruction: z.string().trim().max(240).optional(),
  voiceId: z.string().trim().min(1).max(120),
  voiceName: z.string().trim().max(160).optional(),
  voiceSettings: voiceSettingsSchema,
  pauseAfterMs: z.number().int().min(0).max(3000).default(400),
});

export const generateAudioSchema = z.object({
  projectId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(180),
  seriesId: z.string().uuid().nullable().optional(),
  mode: projectModeSchema,
  renderMethod: renderMethodSchema,
  provider: providerSchema.default('elevenlabs'),
  modelId: z.string().trim().min(1).max(80),
  rawScript: z.string().trim().min(1).max(100_000),
  useGlossary: z.boolean().default(true),
  defaultPauseMs: z.number().int().min(0).max(3000).default(400),
  segments: z.array(renderSegmentInputSchema).min(1).max(500),
});

export const previewSegmentSchema = z.object({
  seriesId: z.string().uuid().nullable().optional(),
  provider: providerSchema.default('elevenlabs'),
  modelId: z.string().trim().min(1).max(80),
  voiceId: z.string().trim().min(1).max(120),
  textContent: z.string().trim().min(1).max(5_000),
  styleInstruction: z.string().trim().max(240).optional(),
  useGlossary: z.boolean().default(true),
  voiceSettings: voiceSettingsSchema,
});

export const cacheCheckSchema = z.object({
  seriesId: z.string().uuid().nullable().optional(),
  provider: providerSchema.default('elevenlabs'),
  modelId: z.string().trim().min(1).max(80),
  useGlossary: z.boolean().default(true),
  segments: z
    .array(
      z.object({
        orderIndex: z.number().int().min(0),
        textContent: z.string().trim().min(1),
        styleInstruction: z.string().trim().max(240).optional(),
        voiceId: z.string().trim().min(1),
        voiceSettings: voiceSettingsSchema,
      })
    )
    .max(500),
});
