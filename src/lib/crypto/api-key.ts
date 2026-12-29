import crypto from 'node:crypto';
import type { ProviderId, VoiceSettings } from '@/types/database';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getEncryptionKeyBuffer(): Buffer {
  const secret = process.env.ENCRYPTION_SECRET?.trim();
  if (!secret || !/^[0-9a-fA-F]{64}$/.test(secret)) {
    throw new Error(
      'ENCRYPTION_SECRET belum dikonfigurasi dengan benar (harus 64 karakter hex acak di .env.local).'
    );
  }
  return Buffer.from(secret, 'hex');
}

export function maskApiKey(plainKey: string): string {
  const trimmed = plainKey.trim();
  if (trimmed.length <= 8) {
    return '••••••••';
  }
  const prefix = trimmed.slice(0, 3);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••••••${suffix}`;
}

export function encryptApiKey(plainKey: string): {
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyHint: string;
} {
  const trimmed = plainKey.trim();
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedKey: encrypted.toString('base64'),
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    keyHint: maskApiKey(trimmed),
  };
}

export function decryptApiKey(encryptedKey: string, ivHex: string, authTagHex: string): string {
  const key = getEncryptionKeyBuffer();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const encrypted = Buffer.from(encryptedKey, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export function computeSegmentContentHash(params: {
  processedText: string;
  provider: ProviderId;
  modelId: string;
  voiceId: string;
  voiceSettings: VoiceSettings;
  styleInstruction?: string;
}): string {
  const payload: Record<string, unknown> = {
    processedText: params.processedText.trim(),
    provider: params.provider,
    modelId: params.modelId,
    voiceId: params.voiceId,
    voiceSettings: {
      speed: Number(params.voiceSettings.speed.toFixed(2)),
      stability: Number(params.voiceSettings.stability.toFixed(2)),
      similarity_boost: Number(params.voiceSettings.similarity_boost.toFixed(2)),
      style: Number(params.voiceSettings.style.toFixed(2)),
      language_code: params.voiceSettings.language_code || 'id',
    },
  };

  if (params.styleInstruction?.trim()) {
    payload.styleInstruction = params.styleInstruction.trim().toLowerCase();
  }

  const canonical = stableStringify(payload);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}
