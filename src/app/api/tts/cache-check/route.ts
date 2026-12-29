import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { computeSegmentContentHash } from '@/lib/crypto/api-key';
import { applyPronunciationGlossary } from '@/lib/script/glossary';
import { estimateCostUsd } from '@/lib/tts/catalog';
import { cacheCheckSchema } from '@/lib/validation/schemas';
import type { GlossaryRuleRecord } from '@/types/database';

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

  const parsed = cacheCheckSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Parameter cek cache tidak valid.' }, { status: 400 });
  }

  const { seriesId, provider, modelId, useGlossary, segments } = parsed.data;
  if (segments.length === 0) {
    return NextResponse.json({
      totalChars: 0,
      cachedChars: 0,
      newChars: 0,
      cachedSegmentIndexes: [],
      estimatedCostUsd: 0,
    });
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

  const computed = segments.map((seg) => {
    const applied = useGlossary
      ? applyPronunciationGlossary(seg.textContent, glossaryRules, seriesId)
      : { processedText: seg.textContent };
    const hash = computeSegmentContentHash({
      processedText: applied.processedText,
      provider,
      modelId,
      voiceId: seg.voiceId,
      voiceSettings: seg.voiceSettings,
      styleInstruction: seg.styleInstruction,
    });
    return {
      orderIndex: seg.orderIndex,
      charCount: applied.processedText.length,
      hash,
    };
  });

  const uniqueHashes = Array.from(new Set(computed.map((c) => c.hash)));
  const nowIso = new Date().toISOString();

  const { data: cachedRows } = await supabase
    .from('project_segments')
    .select('content_hash')
    .eq('user_id', user.id)
    .in('content_hash', uniqueHashes)
    .not('segment_audio_path', 'is', null)
    .gt('cache_expires_at', nowIso);

  const cachedHashSet = new Set((cachedRows ?? []).map((r) => r.content_hash));

  let totalChars = 0;
  let cachedChars = 0;
  const cachedSegmentIndexes: number[] = [];

  for (const item of computed) {
    totalChars += item.charCount;
    if (cachedHashSet.has(item.hash)) {
      cachedChars += item.charCount;
      cachedSegmentIndexes.push(item.orderIndex);
    }
  }

  const newChars = Math.max(0, totalChars - cachedChars);

  return NextResponse.json({
    totalChars,
    cachedChars,
    newChars,
    cachedSegmentIndexes,
    estimatedCostUsd: estimateCostUsd(newChars, modelId),
  });
}
