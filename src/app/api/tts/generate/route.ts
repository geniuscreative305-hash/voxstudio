import { getAuthenticatedContext } from '@/lib/supabase/server';
import { computeSegmentContentHash } from '@/lib/crypto/api-key';
import { applyPronunciationGlossary } from '@/lib/script/glossary';
import { chunkDialogueSegments } from '@/lib/script/parser';
import { stitchMp3Buffers } from '@/lib/audio/mp3-stitcher';
import { estimateCostUsd, getModelDefinition } from '@/lib/tts/catalog';
import { resolveUserProviderApiKey } from '@/lib/tts/key-resolver';
import { getTTSProvider } from '@/lib/tts/registry';
import { generateAudioSchema } from '@/lib/validation/schemas';
import type { GlossaryRuleRecord, VoiceSettings } from '@/types/database';

export const runtime = 'nodejs';
export const maxDuration = 300;

interface PreparedSegment {
  orderIndex: number;
  speakerName: string;
  textContent: string;
  processedText: string;
  styleInstruction?: string;
  voiceId: string;
  voiceName: string;
  voiceSettings: VoiceSettings;
  pauseAfterMs: number;
  contentHash: string;
  chunkGroup: number;
  segmentAudioPath: string | null;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  cacheExpiresAt: string | null;
  status: string;
}

function encodeSse(payload: Record<string, unknown>): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`);
}

export async function POST(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) {
    return new Response(JSON.stringify({ error: 'Akses ditolak (Whitelist).' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Payload JSON tidak valid.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const parsed = generateAudioSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({ error: parsed.error.issues[0]?.message || 'Payload render tidak valid.' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const input = parsed.data;
  const adapter = getTTSProvider(input.provider);
  if (!adapter.isAvailable) {
    return new Response(
      JSON.stringify({ error: `Provider ${adapter.displayName} belum aktif di tahap MVP.` }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const modelDef = getModelDefinition(input.modelId);
  const rawTotalChars = input.segments.reduce((acc, s) => acc + s.textContent.length, 0);
  if (rawTotalChars > modelDef.maxChars) {
    return new Response(
      JSON.stringify({
        error: `Total karakter (${rawTotalChars.toLocaleString('id-ID')}) melebihi batas model ${modelDef.name} (${modelDef.maxChars.toLocaleString('id-ID')} karakter).`,
      }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  let apiKey: string;
  try {
    apiKey = await resolveUserProviderApiKey(supabase, user.id, input.provider);
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'API Key belum tersimpan.',
      }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let createdProjectId: string | null = null;
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encodeSse(payload));
      };

      try {
        send({
          type: 'status',
          message: 'Menyiapkan naskah & Kamus Pelafalan...',
          progress: 5,
        });

        // 1. Muat aturan Kamus Pelafalan (jika aktif)
        let glossaryRules: GlossaryRuleRecord[] = [];
        if (input.useGlossary) {
          const { data } = await supabase
            .from('pronunciation_glossary')
            .select('*')
            .eq('user_id', user.id)
            .eq('is_active', true);
          glossaryRules = (data ?? []) as GlossaryRuleRecord[];
        }

        const prepared: PreparedSegment[] = input.segments.map((seg, idx) => {
          const applied = input.useGlossary
            ? applyPronunciationGlossary(seg.textContent, glossaryRules, input.seriesId)
            : { processedText: seg.textContent };

          const contentHash = computeSegmentContentHash({
            processedText: applied.processedText,
            provider: input.provider,
            modelId: input.modelId,
            voiceId: seg.voiceId,
            voiceSettings: seg.voiceSettings,
            styleInstruction: seg.styleInstruction,
          });

          return {
            orderIndex: idx,
            speakerName: seg.speakerName,
            textContent: seg.textContent,
            processedText: applied.processedText,
            styleInstruction: seg.styleInstruction,
            voiceId: seg.voiceId,
            voiceName: seg.voiceName || seg.voiceId,
            voiceSettings: seg.voiceSettings,
            pauseAfterMs: idx === input.segments.length - 1 ? 0 : seg.pauseAfterMs,
            contentHash,
            chunkGroup: 0,
            segmentAudioPath: null,
            startTimeSec: 0,
            endTimeSec: 0,
            durationSec: 0,
            cacheExpiresAt: null,
            status: 'pending',
          };
        });

        const totalProcessedChars = prepared.reduce(
          (acc, s) => acc + s.processedText.length,
          0
        );

        // 2. Selalu buat record proyek baru untuk menjaga riwayat & proteksi proyek ter-pin
        const effectiveRenderMethod =
          input.mode !== 'single' &&
          input.renderMethod === 'dialogue_api' &&
          modelDef.supportsDialogue &&
          typeof adapter.synthesizeDialogue === 'function'
            ? 'dialogue_api'
            : 'per_segment_cache';

        const { data: projectRow, error: projErr } = await supabase
          .from('projects')
          .insert({
            user_id: user.id,
            series_id: input.seriesId ?? null,
            title: input.title,
            mode: input.mode,
            render_method: effectiveRenderMethod,
            provider: input.provider,
            model_id: input.modelId,
            raw_script: input.rawScript,
            use_glossary: input.useGlossary,
            default_pause_ms: input.defaultPauseMs,
            total_chars: totalProcessedChars,
            billed_chars: 0,
            estimated_cost_usd: 0,
            duration_sec: 0,
            status: 'rendering',
          })
          .select('id')
          .single();

        if (projErr || !projectRow) {
          throw new Error(`Gagal membuat catatan proyek: ${projErr?.message}`);
        }

        createdProjectId = projectRow.id;
        let billedChars = 0;
        let cacheHitCount = 0;
        let finalBuffer: Buffer;
        let totalDurationSec = 0;
        const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

        // ---------------------------------------------------------------------
        // METODE A: NATURAL DIALOGUE (Text to Dialogue + Auto-Chunking Adegan)
        // ---------------------------------------------------------------------
        if (effectiveRenderMethod === 'dialogue_api' && adapter.synthesizeDialogue) {
          // ElevenLabs mendukung maks 10 suara/adegan; Gemini native multi-speaker maks 2 suara/adegan
          const maxVoicesPerChunk = input.provider === 'gemini' ? 2 : 10;
          const chunks = chunkDialogueSegments(prepared, 2000, maxVoicesPerChunk);
          const chunkAudioItems: Array<{
            buffer: Buffer;
            pauseAfterMs: number;
            segmentTimestamps?: Array<{
              inputIndex: number;
              startTimeSec: number;
              endTimeSec: number;
            }>;
            segments: PreparedSegment[];
          }> = [];

          for (let c = 0; c < chunks.length; c++) {
            const chunk = chunks[c];
            send({
              type: 'progress',
              current: c + 1,
              total: chunks.length,
              label: `Merender Adegan ${c + 1}/${chunks.length} (${chunk.segments.length} baris, ${chunk.uniqueVoiceCount} suara)`,
              cacheHit: false,
              progress: Math.round(10 + ((c + 0.5) / chunks.length) * 72),
            });

            const dialogueRes = await adapter.synthesizeDialogue({
              apiKey,
              modelId: input.modelId,
              inputs: chunk.segments.map((s) => ({
                voiceId: s.voiceId,
                text: s.processedText,
                styleInstruction: s.styleInstruction,
              })),
              voiceSettings: chunk.segments[0]?.voiceSettings,
            });

            billedChars += chunk.totalChars;
            const lastSeg = chunk.segments[chunk.segments.length - 1];
            chunk.segments.forEach((seg) => {
              seg.chunkGroup = c;
              seg.status = 'completed';
            });

            chunkAudioItems.push({
              buffer: dialogueRes.audioBuffer,
              pauseAfterMs: c === chunks.length - 1 ? 0 : Math.max(300, lastSeg.pauseAfterMs),
              segmentTimestamps: dialogueRes.segmentTimestamps,
              segments: chunk.segments,
            });
          }

          send({
            type: 'status',
            message: 'Menggabungkan audio MP3 & menghitung koordinat timestamp...',
            progress: 86,
          });

          const stitched = stitchMp3Buffers(
            chunkAudioItems.map((item) => ({
              buffer: item.buffer,
              pauseAfterMs: item.pauseAfterMs,
            }))
          );

          finalBuffer = stitched.buffer;
          totalDurationSec = stitched.totalDurationSec;

          // Konversi timestamp per adegan/dialog menjadi koordinat akumulatif tiap segmen
          chunkAudioItems.forEach((chunkItem, idx) => {
            const chunkTiming = stitched.timings[idx];
            const chunkOffset = chunkTiming.startTimeSec;
            const chunkDur = chunkTiming.durationSec;

            if (chunkItem.segmentTimestamps && chunkItem.segmentTimestamps.length > 0) {
              const byIdx = new Map(
                chunkItem.segmentTimestamps.map((t) => [t.inputIndex, t])
              );
              let fallbackCursor = chunkOffset;

              chunkItem.segments.forEach((seg, localIdx) => {
                const matched = byIdx.get(localIdx);
                if (matched) {
                  seg.startTimeSec = Number((chunkOffset + matched.startTimeSec).toFixed(3));
                  seg.endTimeSec = Number((chunkOffset + matched.endTimeSec).toFixed(3));
                  seg.durationSec = Number(
                    Math.max(0.05, seg.endTimeSec - seg.startTimeSec).toFixed(3)
                  );
                  fallbackCursor = seg.endTimeSec;
                } else {
                  seg.startTimeSec = Number(fallbackCursor.toFixed(3));
                  seg.endTimeSec = Number(chunkTiming.endTimeSec.toFixed(3));
                  seg.durationSec = Number(
                    Math.max(0, seg.endTimeSec - seg.startTimeSec).toFixed(3)
                  );
                }
              });
            } else {
              // Fallback proporsional berbasis jumlah karakter di dalam durasi frame MPEG adegan
              const totalChunkChars = chunkItem.segments.reduce(
                (acc, s) => acc + Math.max(1, s.processedText.length),
                0
              );
              let localCursor = chunkOffset;

              chunkItem.segments.forEach((seg, localIdx) => {
                const weight = Math.max(1, seg.processedText.length) / totalChunkChars;
                const segEnd =
                  localIdx === chunkItem.segments.length - 1
                    ? chunkTiming.endTimeSec
                    : localCursor + chunkDur * weight;
                seg.startTimeSec = Number(localCursor.toFixed(3));
                seg.endTimeSec = Number(segEnd.toFixed(3));
                seg.durationSec = Number(
                  Math.max(0.05, seg.endTimeSec - seg.startTimeSec).toFixed(3)
                );
                localCursor = segEnd;
              });
            }
          });
        } else {
          // -------------------------------------------------------------------
          // METODE B: HEMAT & PRESISI (Per-Baris + Smart Segment Cache)
          // -------------------------------------------------------------------
          const uniqueHashes = Array.from(new Set(prepared.map((s) => s.contentHash)));
          const nowIso = new Date().toISOString();

          const { data: cachedRows } = await supabase
            .from('project_segments')
            .select('content_hash, segment_audio_path')
            .eq('user_id', user.id)
            .in('content_hash', uniqueHashes)
            .not('segment_audio_path', 'is', null)
            .gt('cache_expires_at', nowIso);

          const cachedPathByHash = new Map<string, string>();
          for (const row of cachedRows ?? []) {
            if (row.segment_audio_path && !cachedPathByHash.has(row.content_hash)) {
              cachedPathByHash.set(row.content_hash, row.segment_audio_path);
            }
          }

          // Cache buffer di memori untuk hash duplikat pada naskah yang sama
          const inRunBuffers = new Map<string, Buffer>();
          const segmentBuffers: Array<{ buffer: Buffer; pauseAfterMs: number }> = [];

          for (let i = 0; i < prepared.length; i++) {
            const seg = prepared[i];
            const segmentPath = `${user.id}/segments/${seg.contentHash}.mp3`;
            let segBuf: Buffer | null = inRunBuffers.get(seg.contentHash) ?? null;
            let isCacheHit = Boolean(segBuf);

            // Coba ambil dari Storage jika ada record cache ATAU file sudah pernah dibuat via Preview 1 Baris
            if (!segBuf) {
              const candidatePath = cachedPathByHash.get(seg.contentHash) ?? segmentPath;
              const { data: downloaded, error: dlErr } = await supabase.storage
                .from('audio-files')
                .download(candidatePath);

              if (!dlErr && downloaded) {
                segBuf = Buffer.from(await downloaded.arrayBuffer());
                if (segBuf.length > 100) {
                  isCacheHit = true;
                  inRunBuffers.set(seg.contentHash, segBuf);
                } else {
                  segBuf = null;
                }
              }
            }

            send({
              type: 'progress',
              current: i + 1,
              total: prepared.length,
              label: isCacheHit
                ? `Cache Hit — ${seg.speakerName} (Baris ${i + 1}/${prepared.length})`
                : `Generating — ${seg.speakerName} (Baris ${i + 1}/${prepared.length})`,
              cacheHit: isCacheHit,
              progress: Math.round(10 + ((i + 0.5) / prepared.length) * 72),
            });

            if (isCacheHit && segBuf) {
              cacheHitCount += 1;
              seg.segmentAudioPath = segmentPath;
              seg.cacheExpiresAt = sevenDaysFromNow;
              seg.status = 'cached';
            } else {
              const synth = await adapter.synthesizeSpeech({
                apiKey,
                voiceId: seg.voiceId,
                modelId: input.modelId,
                text: seg.processedText,
                styleInstruction: seg.styleInstruction,
                voiceSettings: seg.voiceSettings,
              });

              segBuf = synth.audioBuffer;
              billedChars += seg.processedText.length;
              inRunBuffers.set(seg.contentHash, segBuf);

              // Incremental save ke Supabase Storage agar aman bila naskah panjang terputus
              const { error: upErr } = await supabase.storage
                .from('audio-files')
                .upload(segmentPath, segBuf, {
                  contentType: 'audio/mpeg',
                  upsert: true,
                });

              if (!upErr) {
                seg.segmentAudioPath = segmentPath;
                seg.cacheExpiresAt = sevenDaysFromNow;
              }
              seg.status = 'completed';
            }

            segmentBuffers.push({
              buffer: segBuf,
              pauseAfterMs: seg.pauseAfterMs,
            });
          }

          send({
            type: 'status',
            message: 'Menggabungkan segmen MP3 (Native Stitcher) & menyusun timestamp...',
            progress: 86,
          });

          const stitched = stitchMp3Buffers(segmentBuffers);
          finalBuffer = stitched.buffer;
          totalDurationSec = stitched.totalDurationSec;

          stitched.timings.forEach((timing, idx) => {
            prepared[idx].startTimeSec = timing.startTimeSec;
            prepared[idx].endTimeSec = timing.endTimeSec;
            prepared[idx].durationSec = timing.durationSec;
          });
        }

        // 3. Unggah 1 file MP3 final ke {user_id}/finals/{project_id}.mp3
        send({
          type: 'status',
          message: 'Menyimpan file MP3 final ke Supabase Storage...',
          progress: 93,
        });

        const finalPath = `${user.id}/finals/${createdProjectId}.mp3`;
        const { error: finalUploadErr } = await supabase.storage
          .from('audio-files')
          .upload(finalPath, finalBuffer, {
            contentType: 'audio/mpeg',
            upsert: true,
          });

        if (finalUploadErr) {
          throw new Error(`Gagal mengunggah audio final: ${finalUploadErr.message}`);
        }

        // 4. Simpan seluruh baris project_segments beserta koordinat timestamp
        const segmentInsertPayload = prepared.map((seg) => ({
          project_id: createdProjectId!,
          user_id: user.id,
          order_index: seg.orderIndex,
          chunk_group: seg.chunkGroup,
          speaker_name: seg.speakerName,
          text_content: seg.textContent,
          processed_text: seg.processedText,
          voice_id: seg.voiceId,
          voice_name: seg.voiceName,
          voice_settings: seg.voiceSettings,
          pause_after_ms: seg.pauseAfterMs,
          content_hash: seg.contentHash,
          segment_audio_path: seg.segmentAudioPath,
          start_time_sec: seg.startTimeSec,
          end_time_sec: seg.endTimeSec,
          duration_sec: seg.durationSec,
          cache_expires_at: seg.cacheExpiresAt,
          status: seg.status,
        }));

        const { data: insertedSegments, error: segInsertErr } = await supabase
          .from('project_segments')
          .insert(segmentInsertPayload)
          .select('*')
          .order('order_index', { ascending: true });

        if (segInsertErr) {
          throw new Error(`Gagal menyimpan metadata segmen: ${segInsertErr.message}`);
        }

        const estimatedCost = estimateCostUsd(billedChars, input.modelId);

        const { data: updatedProject, error: updateProjErr } = await supabase
          .from('projects')
          .update({
            final_audio_path: finalPath,
            total_chars: totalProcessedChars,
            billed_chars: billedChars,
            estimated_cost_usd: estimatedCost,
            duration_sec: totalDurationSec,
            status: 'completed',
            error_message: null,
          })
          .eq('id', createdProjectId)
          .eq('user_id', user.id)
          .select('*, series:series_id(id, name)')
          .single();

        if (updateProjErr || !updatedProject) {
          throw new Error(`Gagal menyelesaikan update proyek: ${updateProjErr?.message}`);
        }

        const { data: signed } = await supabase.storage
          .from('audio-files')
          .createSignedUrl(finalPath, 3600);

        send({
          type: 'complete',
          progress: 100,
          cacheHitCount,
          project: {
            ...updatedProject,
            signed_audio_url: signed?.signedUrl ?? null,
            segments: insertedSegments ?? [],
          },
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Terjadi kesalahan saat merender audio.';

        if (createdProjectId) {
          await supabase
            .from('projects')
            .update({
              status: 'failed',
              error_message: message,
            })
            .eq('id', createdProjectId)
            .eq('user_id', user.id);
        }

        send({
          type: 'error',
          error: message,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
