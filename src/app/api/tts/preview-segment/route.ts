import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { computeSegmentContentHash } from '@/lib/crypto/api-key';
import { applyPronunciationGlossary } from '@/lib/script/glossary';
import { stripAndMeasureMp3 } from '@/lib/audio/mp3-stitcher';
import { resolveUserProviderApiKey } from '@/lib/tts/key-resolver';
import { getTTSProvider } from '@/lib/tts/registry';
import { previewSegmentSchema } from '@/lib/validation/schemas';
import type { GlossaryRuleRecord } from '@/types/database';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const parsed = previewSegmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Parameter preview tidak valid.' },
      { status: 400 }
    );
  }

  const {
    seriesId,
    provider,
    modelId,
    voiceId,
    textContent,
    styleInstruction,
    useGlossary,
    voiceSettings,
  } = parsed.data;

  const adapter = getTTSProvider(provider);
  if (!adapter.isAvailable) {
    return NextResponse.json(
      { error: `Provider ${adapter.displayName} belum aktif di tahap MVP.` },
      { status: 400 }
    );
  }

  let glossaryRules: GlossaryRuleRecord[] = [];
  if (useGlossary) {
    const { data } = await supabase
      .from('pronunciation_glossary')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_active', true);
    glossaryRules = (data ?? []) as GlossaryRuleRecord[];
  }

  const applied = useGlossary
    ? applyPronunciationGlossary(textContent, glossaryRules, seriesId)
    : { processedText: textContent };

  const contentHash = computeSegmentContentHash({
    processedText: applied.processedText,
    provider,
    modelId,
    voiceId,
    voiceSettings,
    styleInstruction,
  });

  const segmentPath = `${user.id}/segments/${contentHash}.mp3`;
  const nowIso = new Date().toISOString();

  // Cek apakah sudah ada cache segmen valid di Supabase Storage
  const { data: existingCache } = await supabase
    .from('project_segments')
    .select('segment_audio_path, duration_sec')
    .eq('user_id', user.id)
    .eq('content_hash', contentHash)
    .not('segment_audio_path', 'is', null)
    .gt('cache_expires_at', nowIso)
    .limit(1)
    .maybeSingle();

  if (existingCache?.segment_audio_path) {
    const { data: signed } = await supabase.storage
      .from('audio-files')
      .createSignedUrl(existingCache.segment_audio_path, 900);

    if (signed?.signedUrl) {
      return NextResponse.json({
        audioUrl: signed.signedUrl,
        cacheHit: true,
        durationSec: Number(existingCache.duration_sec ?? 0),
        processedText: applied.processedText,
        contentHash,
      });
    }
  }

  // Generate 1 baris baru via API provider dan simpan ke cache segmen 7 hari
  let apiKey: string;
  try {
    apiKey = await resolveUserProviderApiKey(supabase, user.id, provider);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'API Key belum tersimpan.' },
      { status: 400 }
    );
  }

  try {
    const synth = await adapter.synthesizeSpeech({
      apiKey,
      voiceId,
      modelId,
      text: applied.processedText,
      styleInstruction,
      voiceSettings,
    });

    const measured = stripAndMeasureMp3(synth.audioBuffer);

    const { error: uploadErr } = await supabase.storage
      .from('audio-files')
      .upload(segmentPath, synth.audioBuffer, {
        contentType: 'audio/mpeg',
        upsert: true,
      });

    if (uploadErr) {
      throw new Error(`Gagal menyimpan cache preview: ${uploadErr.message}`);
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from('audio-files')
      .createSignedUrl(segmentPath, 900);

    if (signErr || !signed?.signedUrl) {
      throw new Error('Gagal membuat Signed URL audio preview.');
    }

    return NextResponse.json({
      audioUrl: signed.signedUrl,
      cacheHit: false,
      durationSec: Number(measured.durationSec.toFixed(2)),
      processedText: applied.processedText,
      contentHash,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Gagal membuat preview 1 baris.',
      },
      { status: 500 }
    );
  }
}
