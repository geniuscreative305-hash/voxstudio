'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  Layers,
  Loader2,
  Pause,
  Play,
  Save,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { useVoxStudio } from '@/components/providers/VoxStudioProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { VoicePickerModal } from './VoicePickerModal';
import {
  GlossaryPreviewModal,
  type SegmentGlossaryPreview,
} from './GlossaryPreviewModal';
import { StudioHistoryPanel } from './StudioHistoryPanel';
import {
  AUDIO_TAG_REGEX,
  estimateCostUsd,
  getModelDefinition,
  getModelsByProvider,
  isVoiceBlockedOnFreeApi,
  QUICK_AUDIO_TAGS,
  QUICK_BREAK_TAGS,
  SUPPORTED_LANGUAGES,
} from '@/lib/tts/catalog';
import {
  cleanScriptFormat,
  parseScript,
  QUICK_START_SAMPLES,
} from '@/lib/script/parser';
import { applyPronunciationGlossary } from '@/lib/script/glossary';
import { normalizeIndonesianText } from '@/lib/script/normalizer';
import {
  DEFAULT_VOICE_SETTINGS,
  type CatalogVoice,
  type ProjectMode,
  type ProjectRecord,
  type ProviderId,
  type RenderMethod,
  type UnlabeledBehavior,
  type VoiceSettings,
} from '@/types/database';

interface SpeakerVoiceAssignment {
  voiceId: string;
  voiceName: string;
  colorHex: string;
}

interface StudioDraftStorage {
  title: string;
  mode: ProjectMode;
  seriesId: string;
  provider: ProviderId;
  modelId: string;
  renderMethod: RenderMethod;
  rawScript: string;
  useGlossary: boolean;
  defaultPauseMs: number;
  unlabeledBehavior: UnlabeledBehavior;
  voiceSettings: VoiceSettings;
  singleVoice: { voiceId: string; voiceName: string } | null;
  speakerMap: Record<string, SpeakerVoiceAssignment>;
  updatedAt: number;
}

interface CacheCheckStats {
  totalChars: number;
  cachedChars: number;
  newChars: number;
  estimatedCostUsd: number;
  cachedSegmentIndexes: number[];
}

export function StudioWorkspace() {
  const {
    userId,
    subscription,
    voicesByProvider,
    favoritesByProvider,
    seriesList,
    glossaryRules,
    refreshSeries,
    refreshKeysAndQuota,
    prependProjectToHistory,
    playProject,
    studioLoadRequest,
    bumpHistoryRefresh,
  } = useVoxStudio();
  const { showToast } = useToast();

  // Editor state
  const [title, setTitle] = useState('Proyek Voiceover Baru');
  const [mode, setMode] = useState<ProjectMode>('narration');
  const [seriesId, setSeriesId] = useState<string>('');
  const [editorView, setEditorView] = useState<'raw' | 'cards'>('raw');
  const [rawScript, setRawScript] = useState('');
  const [useGlossary, setUseGlossary] = useState(true);
  const [defaultPauseMs, setDefaultPauseMs] = useState(400);
  const [unlabeledBehavior, setUnlabeledBehavior] = useState<UnlabeledBehavior>('merge');
  const [perLinePause, setPerLinePause] = useState<Record<number, number>>({});

  // Provider / model / settings
  const [provider, setProvider] = useState<ProviderId>('elevenlabs');
  const [modelId, setModelId] = useState('eleven_v4');
  const [renderMethod, setRenderMethod] = useState<RenderMethod>('dialogue_api');
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [singleVoice, setSingleVoice] = useState<{ voiceId: string; voiceName: string } | null>(
    null
  );
  const [speakerMap, setSpeakerMap] = useState<Record<string, SpeakerVoiceAssignment>>({});

  // UI panels & modals
  const [rightTab, setRightTab] = useState<'settings' | 'history'>('settings');
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [voicePickerTarget, setVoicePickerTarget] = useState<{
    kind: 'single' | 'speaker';
    speakerKey?: string;
    speakerName?: string;
  } | null>(null);
  const [glossaryPreviewOpen, setGlossaryPreviewOpen] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [savingSeriesCast, setSavingSeriesCast] = useState(false);

  // Segment preview (Preview 1 Baris di Kartu Segmen)
  const [previewLoadingIdx, setPreviewLoadingIdx] = useState<number | null>(null);
  const [previewPlayingIdx, setPreviewPlayingIdx] = useState<number | null>(null);
  const segmentAudioRef = useRef<HTMLAudioElement | null>(null);

  // Cache stats & rendering state
  const [cacheStats, setCacheStats] = useState<CacheCheckStats | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [renderProgress, setRenderProgress] = useState<{
    percent: number;
    label: string;
    cacheHit?: boolean;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draftHydratedRef = useRef(false);
  const draftStorageKey = `voxstudio_draft_${userId}`;

  const modelDef = useMemo(() => getModelDefinition(modelId), [modelId]);
  const providerModels = useMemo(() => getModelsByProvider(provider), [provider]);
  const activeVoices = voicesByProvider[provider] ?? [];
  const activeFavorites = favoritesByProvider[provider] ?? [];
  const isFreeElevenLabs =
    provider === 'elevenlabs' && Boolean(subscription && !subscription.isPaid);

  const voiceByIdMap = useMemo(
    () => new Map(activeVoices.map((v) => [v.voice_id, v])),
    [activeVoices]
  );

  // 1. Pulihkan Auto-Save Draft dari localStorage saat pertama kali buka
  useEffect(() => {
    if (draftHydratedRef.current) return;
    draftHydratedRef.current = true;
    try {
      const saved = localStorage.getItem(draftStorageKey);
      if (!saved) return;
      const parsed = JSON.parse(saved) as Partial<StudioDraftStorage>;
      if (parsed.title) setTitle(parsed.title);
      if (parsed.mode) setMode(parsed.mode);
      if (typeof parsed.seriesId === 'string') setSeriesId(parsed.seriesId);
      if (parsed.provider) setProvider(parsed.provider);
      if (parsed.modelId) setModelId(parsed.modelId);
      if (parsed.renderMethod) setRenderMethod(parsed.renderMethod);
      if (typeof parsed.rawScript === 'string') setRawScript(parsed.rawScript);
      if (typeof parsed.useGlossary === 'boolean') setUseGlossary(parsed.useGlossary);
      if (typeof parsed.defaultPauseMs === 'number') setDefaultPauseMs(parsed.defaultPauseMs);
      if (parsed.unlabeledBehavior) setUnlabeledBehavior(parsed.unlabeledBehavior);
      if (parsed.voiceSettings) setVoiceSettings(parsed.voiceSettings);
      if (parsed.singleVoice) setSingleVoice(parsed.singleVoice);
      if (parsed.speakerMap) setSpeakerMap(parsed.speakerMap);
      if (parsed.updatedAt) setDraftSavedAt(parsed.updatedAt);
    } catch {
      // ignore corrupted draft
    }
  }, [draftStorageKey]);

  // 2. Auto-Save Draft debounced ke localStorage (anti hilang saat refresh)
  useEffect(() => {
    if (!draftHydratedRef.current) return;
    const timer = setTimeout(() => {
      const now = Date.now();
      const payload: StudioDraftStorage = {
        title,
        mode,
        seriesId,
        provider,
        modelId,
        renderMethod,
        rawScript,
        useGlossary,
        defaultPauseMs,
        unlabeledBehavior,
        voiceSettings,
        singleVoice,
        speakerMap,
        updatedAt: now,
      };
      try {
        localStorage.setItem(draftStorageKey, JSON.stringify(payload));
        setDraftSavedAt(now);
      } catch {
        // ignore quota errors
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [
    draftStorageKey,
    title,
    mode,
    seriesId,
    provider,
    modelId,
    renderMethod,
    rawScript,
    useGlossary,
    defaultPauseMs,
    unlabeledBehavior,
    voiceSettings,
    singleVoice,
    speakerMap,
  ]);

  // 3. Muat proyek dari halaman History jika diminta
  const loadProjectIntoEditor = useCallback((project: ProjectRecord) => {
    setTitle(project.title);
    setMode(project.mode);
    setSeriesId(project.series_id ?? '');
    setProvider(project.provider);
    setModelId(project.model_id);
    setRenderMethod(project.render_method);
    setRawScript(project.raw_script);
    setUseGlossary(project.use_glossary);
    setDefaultPauseMs(project.default_pause_ms);
    setPerLinePause({});
    showToast({ type: 'info', title: `Naskah "${project.title}" dimuat ke editor` });
  }, [showToast]);

  useEffect(() => {
    if (studioLoadRequest?.project) {
      loadProjectIntoEditor(studioLoadRequest.project);
    }
  }, [studioLoadRequest, loadProjectIntoEditor]);

  // 4. Terapkan casting otomatis saat memilih Seri aktif
  const activeSeries = useMemo(
    () => seriesList.find((s) => s.id === seriesId) ?? null,
    [seriesList, seriesId]
  );

  useEffect(() => {
    if (!activeSeries) return;
    if (activeSeries.default_provider) {
      setProvider(activeSeries.default_provider);
    }
    if (activeSeries.default_model_id) {
      setModelId(activeSeries.default_model_id);
    }
    if (activeSeries.characters && activeSeries.characters.length > 0) {
      setSpeakerMap((prev) => {
        const next = { ...prev };
        for (const ch of activeSeries.characters ?? []) {
          const key = ch.character_name.toLowerCase();
          next[key] = {
            voiceId: ch.voice_id,
            voiceName: ch.voice_name,
            colorHex: ch.color_hex || '#111827',
          };
        }
        return next;
      });
    }
  }, [activeSeries]);

  // 5. Jika model yang dipilih tidak mendukung Dialogue API, otomatis pindah ke Per-Baris Cache
  useEffect(() => {
    if (!modelDef.supportsDialogue && renderMethod === 'dialogue_api') {
      setRenderMethod('per_segment_cache');
    }
  }, [modelDef.supportsDialogue, renderMethod]);

  // 6. Parse naskah real-time
  const parsed = useMemo(
    () =>
      parseScript({
        rawScript,
        mode,
        defaultPauseMs,
        unlabeledBehavior,
      }),
    [rawScript, mode, defaultPauseMs, unlabeledBehavior]
  );

  // Deteksi tokoh yang memakai suara Voice Library (Paid API) saat akun ElevenLabs masih Free
  const paidApiBlockedSpeakers = useMemo(() => {
    if (!isFreeElevenLabs) return [] as string[];
    if (mode === 'single') {
      if (!singleVoice?.voiceId) return [];
      const meta = voiceByIdMap.get(singleVoice.voiceId);
      return isVoiceBlockedOnFreeApi(meta, true) ? ['Pengisi Suara'] : [];
    }
    return parsed.speakers
      .filter((sp) => {
        const assignedId = speakerMap[sp.normalizedKey]?.voiceId;
        if (!assignedId) return false;
        return isVoiceBlockedOnFreeApi(voiceByIdMap.get(assignedId), true);
      })
      .map((sp) => sp.name);
  }, [isFreeElevenLabs, mode, singleVoice, parsed.speakers, speakerMap, voiceByIdMap]);

  // Cek peringatan audio tag pada model v2 / flash v2.5
  const hasAudioTagWarning = useMemo(() => {
    return Boolean(modelDef.warnOnAudioTags && AUDIO_TAG_REGEX.test(rawScript));
  }, [modelDef.warnOnAudioTags, rawScript]);

  const exceedsModelLimit = parsed.totalChars > modelDef.maxChars;

  // Bangun daftar segmen siap render & pratinjau Kamus Pelafalan
  const glossaryPreviewItems = useMemo<SegmentGlossaryPreview[]>(() => {
    return parsed.segments.map((seg) => {
      const res = useGlossary
        ? applyPronunciationGlossary(seg.textContent, glossaryRules, seriesId || null)
        : { originalText: seg.textContent, processedText: seg.textContent, matches: [] };
      return {
        orderIndex: seg.orderIndex,
        speakerName: seg.speakerName,
        originalText: seg.textContent,
        processedText: res.processedText,
        matches: res.matches,
      };
    });
  }, [parsed.segments, useGlossary, glossaryRules, seriesId]);

  const glossaryMatchCount = useMemo(
    () =>
      glossaryPreviewItems.reduce(
        (acc, item) => acc + item.matches.reduce((mAcc, m) => mAcc + m.count, 0),
        0
      ),
    [glossaryPreviewItems]
  );

  // Cek apakah semua tokoh sudah punya suara
  const unassignedSpeakers = useMemo(() => {
    if (mode === 'single') {
      return singleVoice?.voiceId ? [] : ['Pengisi Suara'];
    }
    return parsed.speakers
      .filter((s) => !speakerMap[s.normalizedKey]?.voiceId)
      .map((s) => s.name);
  }, [mode, singleVoice, parsed.speakers, speakerMap]);

  // 7. Kalkulator Smart Cache & Biaya USD Real-Time (debounced ke /api/tts/cache-check)
  useEffect(() => {
    if (
      parsed.segments.length === 0 ||
      unassignedSpeakers.length > 0 ||
      (mode !== 'single' && renderMethod === 'dialogue_api')
    ) {
      setCacheStats(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const segPayload = parsed.segments
          .filter((s) => !s.hasWarning)
          .map((seg) => {
            const voiceId =
              mode === 'single'
                ? singleVoice?.voiceId ?? ''
                : speakerMap[seg.speakerName.toLowerCase()]?.voiceId ?? '';
            return {
              orderIndex: seg.orderIndex,
              textContent: seg.textContent,
              styleInstruction: seg.styleInstruction,
              voiceId,
              voiceSettings,
            };
          })
          .filter((s) => Boolean(s.voiceId));

        if (segPayload.length === 0) return;

        const res = await fetch('/api/tts/cache-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seriesId: seriesId || null,
            provider,
            modelId,
            useGlossary,
            segments: segPayload,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as CacheCheckStats;
          setCacheStats(data);
        }
      } catch {
        // silent
      }
    }, 550);

    return () => clearTimeout(timer);
  }, [
    parsed.segments,
    unassignedSpeakers.length,
    mode,
    renderMethod,
    singleVoice,
    speakerMap,
    voiceSettings,
    seriesId,
    provider,
    modelId,
    useGlossary,
  ]);

  const effectiveTotalChars = cacheStats?.totalChars ?? parsed.totalChars;
  const effectiveCachedChars =
    mode !== 'single' && renderMethod === 'dialogue_api'
      ? 0
      : cacheStats?.cachedChars ?? 0;
  const effectiveNewChars = Math.max(0, effectiveTotalChars - effectiveCachedChars);
  const estimatedUsd = estimateCostUsd(effectiveNewChars, modelId);

  // Helper sisip teks pada posisi kursor textarea
  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el || editorView !== 'raw') {
      setRawScript((prev) => (prev ? `${prev} ${snippet}` : snippet));
      return;
    }
    const start = el.selectionStart ?? rawScript.length;
    const end = el.selectionEnd ?? rawScript.length;
    const before = rawScript.slice(0, start);
    const after = rawScript.slice(end);
    const spacerBefore = before && !before.endsWith(' ') && !before.endsWith('\n') ? ' ' : '';
    const spacerAfter = after && !after.startsWith(' ') && !after.startsWith('\n') ? ' ' : '';
    const next = `${before}${spacerBefore}${snippet}${spacerAfter}${after}`;
    setRawScript(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + spacerBefore.length + snippet.length + spacerAfter.length;
      el.setSelectionRange(pos, pos);
    });
  };

  // Auto-Pilihkan Suara dari Shortlist Favorit lalu Katalog sesuai Provider aktif
  // (Otomatis menghindari suara Voice Library berbayar jika akun ElevenLabs masih Free)
  const handleAutoAssignVoices = (replacePaidOnly = false) => {
    const rawPool: CatalogVoice[] = [
      ...activeFavorites.map((f) => {
        const catalogMatch = voiceByIdMap.get(f.voice_id);
        return {
          voice_id: f.voice_id,
          name: f.voice_name,
          provider: f.provider,
          category: catalogMatch?.category,
          preview_url: f.preview_url,
          labels: f.labels_json ?? {},
        };
      }),
      ...activeVoices.filter((v) => !activeFavorites.some((f) => f.voice_id === v.voice_id)),
    ];

    const pool = isFreeElevenLabs
      ? rawPool.filter((v) => !isVoiceBlockedOnFreeApi(v, true))
      : rawPool;

    if (pool.length === 0) {
      showToast({
        type: 'error',
        title: 'Katalog suara gratis API belum tersedia',
        description: 'Pastikan API Key provider terkait sudah tersimpan di Pengaturan.',
      });
      return;
    }

    if (mode === 'single' && replacePaidOnly) {
      const chosen = pool[0];
      setSingleVoice({ voiceId: chosen.voice_id, voiceName: chosen.name });
      showToast({
        type: 'success',
        title: `Suara diganti ke "${chosen.name}" (Premade Gratis API)`,
      });
      return;
    }

    const usedIds = new Set(
      Object.values(speakerMap)
        .map((a) => a.voiceId)
        .filter((id) => Boolean(id) && (!replacePaidOnly || !isVoiceBlockedOnFreeApi(voiceByIdMap.get(id), isFreeElevenLabs)))
    );

    const nextMap = { ...speakerMap };
    let poolIdx = 0;

    for (const sp of parsed.speakers) {
      const existingId = nextMap[sp.normalizedKey]?.voiceId;
      const shouldReplace =
        !existingId ||
        (replacePaidOnly &&
          isVoiceBlockedOnFreeApi(voiceByIdMap.get(existingId), isFreeElevenLabs));

      if (!shouldReplace) continue;

      let chosen = pool.find((v) => !usedIds.has(v.voice_id));
      if (!chosen) {
        chosen = pool[poolIdx % pool.length];
        poolIdx += 1;
      }
      usedIds.add(chosen.voice_id);
      nextMap[sp.normalizedKey] = {
        voiceId: chosen.voice_id,
        voiceName: chosen.name,
        colorHex: sp.colorHex,
      };
    }

    setSpeakerMap(nextMap);
    showToast({
      type: 'success',
      title: replacePaidOnly
        ? 'Suara Paid API diganti ke Premade'
        : 'Suara otomatis dipilihkan',
      description: isFreeElevenLabs
        ? 'Hanya memilih suara Premade yang 100% gratis lewat ElevenLabs API.'
        : 'Anda tetap bisa mengganti suara tokoh mana pun secara manual.',
    });
  };

  // Simpan Casting Tokoh ke Seri aktif
  const handleSaveCastingToSeries = async () => {
    if (!seriesId) {
      showToast({
        type: 'info',
        title: 'Pilih Seri terlebih dahulu',
        description: 'Pilih seri di bar atas atau buat seri baru di menu Seri & Tokoh.',
      });
      return;
    }

    const assigned = parsed.speakers
      .map((sp) => {
        const a = speakerMap[sp.normalizedKey];
        if (!a?.voiceId) return null;
        return {
          character_name: sp.name,
          is_narrator: sp.isNarrator,
          color_hex: a.colorHex || sp.colorHex,
          provider,
          voice_id: a.voiceId,
          voice_name: a.voiceName,
          model_id: modelId,
          voice_settings: voiceSettings,
        };
      })
      .filter(Boolean);

    if (assigned.length === 0) {
      showToast({
        type: 'error',
        title: 'Belum ada suara tokoh yang dipilih',
      });
      return;
    }

    setSavingSeriesCast(true);
    try {
      const res = await fetch(`/api/series/${seriesId}/characters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ characters: assigned }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error || 'Gagal menyimpan casting.');
      }
      await refreshSeries();
      showToast({
        type: 'success',
        title: 'Casting disimpan ke Seri',
        description: `${assigned.length} tokoh tersimpan dan otomatis aktif di episode berikutnya.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gagal menyimpan casting',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingSeriesCast(false);
    }
  };

  // Edit teks 1 baris di Mode Kartu Segmen -> sinkron balik ke rawScript
  const handleCardTextUpdate = (segmentIdx: number, newText: string) => {
    if (mode === 'single') {
      setRawScript(newText);
      return;
    }
    const updatedSegments = parsed.segments.map((seg, idx) =>
      idx === segmentIdx ? { ...seg, textContent: newText } : seg
    );
    const rebuilt = updatedSegments
      .map((seg) => {
        if (mode === 'narration' && seg.isNarrator && !seg.sourceTimestamp && !seg.styleInstruction) {
          return seg.textContent;
        }
        if (seg.hasWarning) {
          return seg.textContent;
        }
        const tsPrefix = seg.sourceTimestamp ? `[${seg.sourceTimestamp}] ` : '';
        const styleSuffix = seg.styleInstruction ? ` (${seg.styleInstruction})` : '';
        return `${tsPrefix}${seg.speakerName}${styleSuffix}: ${seg.textContent}`;
      })
      .join('\n');
    setRawScript(rebuilt);
  };

  // Preview 1 Baris di Mode Kartu Segmen (terhubung ke cache segmen)
  const handlePreviewSingleSegment = async (segIdx: number) => {
    const seg = parsed.segments[segIdx];
    if (!seg || seg.hasWarning) return;

    if (previewPlayingIdx === segIdx) {
      segmentAudioRef.current?.pause();
      setPreviewPlayingIdx(null);
      return;
    }

    const voiceId =
      mode === 'single'
        ? singleVoice?.voiceId
        : speakerMap[seg.speakerName.toLowerCase()]?.voiceId;

    if (!voiceId) {
      showToast({
        type: 'error',
        title: `Pilih suara untuk "${seg.speakerName}" dulu`,
      });
      return;
    }

    setPreviewLoadingIdx(segIdx);
    try {
      const res = await fetch('/api/tts/preview-segment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesId: seriesId || null,
          provider,
          modelId,
          voiceId,
          textContent: seg.textContent,
          styleInstruction: seg.styleInstruction,
          useGlossary,
          voiceSettings,
        }),
      });
      const data = (await res.json()) as {
        audioUrl?: string;
        cacheHit?: boolean;
        error?: string;
      };
      if (!res.ok || !data.audioUrl) {
        throw new Error(data.error || 'Gagal membuat preview baris.');
      }

      if (!segmentAudioRef.current) {
        segmentAudioRef.current = new Audio();
        segmentAudioRef.current.onended = () => setPreviewPlayingIdx(null);
      }
      segmentAudioRef.current.src = data.audioUrl;
      await segmentAudioRef.current.play();
      setPreviewPlayingIdx(segIdx);

      showToast({
        type: 'success',
        title: data.cacheHit
          ? 'Preview diputar (Cache Hit — 0 kredit)'
          : 'Preview 1 baris siap & tersimpan ke cache',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Preview gagal',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setPreviewLoadingIdx(null);
    }
  };

  // Render Penuh via SSE Streaming (/api/tts/generate)
  const handleGenerateAudio = async () => {
    if (!rawScript.trim() || parsed.segments.length === 0) {
      showToast({ type: 'error', title: 'Naskah masih kosong' });
      return;
    }
    if (parsed.hasWarnings) {
      showToast({
        type: 'error',
        title: 'Ada baris tanpa label tokoh',
        description:
          'Beri label "Nama: dialog" atau ubah mode baris lanjutan ke "Gabung otomatis".',
      });
      return;
    }
    if (exceedsModelLimit) {
      showToast({
        type: 'error',
        title: 'Melebihi batas karakter model',
        description: `Model ${modelDef.name} mendukung maks ${modelDef.maxChars.toLocaleString('id-ID')} karakter.`,
      });
      return;
    }
    if (unassignedSpeakers.length > 0) {
      showToast({
        type: 'error',
        title: 'Ada tokoh yang belum dipilih suaranya',
        description: `Silakan pilih suara untuk: ${unassignedSpeakers.join(', ')}`,
      });
      setRightTab('settings');
      setMobileRightOpen(true);
      return;
    }

    const segmentsPayload = parsed.segments.map((seg, idx) => {
      const assigned =
        mode === 'single'
          ? {
              voiceId: singleVoice!.voiceId,
              voiceName: singleVoice!.voiceName,
            }
          : speakerMap[seg.speakerName.toLowerCase()];

      return {
        orderIndex: idx,
        speakerName: seg.speakerName,
        textContent: seg.textContent,
        styleInstruction: seg.styleInstruction,
        voiceId: assigned.voiceId,
        voiceName: assigned.voiceName,
        voiceSettings,
        pauseAfterMs: perLinePause[idx] ?? seg.pauseAfterMs,
      };
    });

    setIsGenerating(true);
    setRenderProgress({ percent: 5, label: 'Memulai proses render audio...' });

    try {
      const response = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim() || 'Proyek Voiceover Baru',
          seriesId: seriesId || null,
          mode,
          renderMethod: mode === 'single' ? 'per_segment_cache' : renderMethod,
          provider,
          modelId,
          rawScript,
          useGlossary,
          defaultPauseMs,
          segments: segmentsPayload,
        }),
      });

      if (!response.ok || !response.body) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Gagal memulai render audio.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;

          const event = JSON.parse(line.slice(6)) as {
            type: 'status' | 'progress' | 'complete' | 'error';
            message?: string;
            label?: string;
            progress?: number;
            cacheHit?: boolean;
            cacheHitCount?: number;
            project?: ProjectRecord;
            error?: string;
          };

          if (event.type === 'status') {
            setRenderProgress({
              percent: event.progress ?? 15,
              label: event.message ?? 'Memproses...',
            });
          } else if (event.type === 'progress') {
            setRenderProgress({
              percent: event.progress ?? 50,
              label: event.label ?? 'Merender...',
              cacheHit: event.cacheHit,
            });
          } else if (event.type === 'complete' && event.project) {
            setRenderProgress({ percent: 100, label: 'Audio selesai!' });
            prependProjectToHistory(event.project);
            await playProject(event.project, true);
            bumpHistoryRefresh();
            void refreshKeysAndQuota(provider);
            showToast({
              type: 'success',
              title: 'Audio MP3 berhasil dibuat',
              description:
                event.cacheHitCount && event.cacheHitCount > 0
                  ? `Durasi ${Number(event.project.duration_sec).toFixed(1)}d (${event.cacheHitCount} segmen hemat dari cache).`
                  : `Durasi ${Number(event.project.duration_sec).toFixed(1)}d · Siap diputar & ekspor timestamp.`,
            });
          } else if (event.type === 'error') {
            throw new Error(event.error || 'Proses render gagal.');
          }
        }
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Render Audio Gagal',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
      });
    } finally {
      setIsGenerating(false);
      setTimeout(() => setRenderProgress(null), 1500);
    }
  };

  // Konten Panel Kanan (dipakai di Desktop sidebar kanan & Mobile drawer)
  const rightPanelContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Tabs: Settings | History */}
      <div className="flex h-14 items-center justify-between border-b border-[#E5E7EB] px-4">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setRightTab('settings')}
            className={`relative py-4 text-sm font-medium transition ${
              rightTab === 'settings'
                ? 'text-[#111827]'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Settings
            {rightTab === 'settings' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#111827]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setRightTab('history')}
            className={`relative py-4 text-sm font-medium transition ${
              rightTab === 'history'
                ? 'text-[#111827]'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            History
            {rightTab === 'history' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#111827]" />
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={() => setMobileRightOpen(false)}
          className="rounded-lg p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] xl:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {rightTab === 'history' ? (
        <StudioHistoryPanel
          onLoadIntoEditor={(proj) => {
            loadProjectIntoEditor(proj);
            setMobileRightOpen(false);
          }}
        />
      ) : (
        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {/* Provider */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">Provider</label>
            <select
              value={provider}
              onChange={(e) => {
                const nextProvider = e.target.value as ProviderId;
                setProvider(nextProvider);
                const firstModel = getModelsByProvider(nextProvider)[0];
                if (firstModel) setModelId(firstModel.id);
                // Reset pilihan suara saat ganti provider agar voice_id tidak tertukar antar provider
                setSingleVoice(null);
                setSpeakerMap({});
                if (nextProvider === 'gemini') {
                  setRenderMethod('per_segment_cache');
                }
              }}
              className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] shadow-[0_1px_2px_rgba(0,0,0,0.04)] focus:border-[#111827] focus:outline-none"
            >
              <option value="elevenlabs">ElevenLabs (Aktif)</option>
              <option value="gemini">Google Gemini TTS (Aktif)</option>
              <option value="openai" disabled>
                OpenAI TTS (Modular — Segera Hadir)
              </option>
            </select>
          </div>

          {/* Voice (Mode Tunggal) */}
          {mode === 'single' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#111827]">Voice</label>
              <button
                type="button"
                onClick={() => setVoicePickerTarget({ kind: 'single' })}
                className="flex w-full items-center justify-between rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-[#D1D5DB] hover:bg-[#F9FAFB]"
              >
                <span
                  className={`truncate text-sm ${
                    singleVoice ? 'font-medium text-[#111827]' : 'text-amber-700'
                  }`}
                >
                  {singleVoice ? singleVoice.voiceName : 'Pilih suara pengisi...'}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#9CA3AF]" />
              </button>
            </div>
          )}

          {/* Model */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">Model</label>
            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] shadow-[0_1px_2px_rgba(0,0,0,0.04)] focus:border-[#111827] focus:outline-none"
            >
              {providerModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (${m.pricePer1kCharsUsd.toFixed(2)}/1k · maks{' '}
                  {(m.maxChars / 1000).toFixed(0)}k)
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#6B7280]">
              {modelDef.description}
            </p>
          </div>

          {/* Metode Render & Casting Tokoh (Khusus Narasi & Custom) */}
          {mode !== 'single' && (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#111827]">
                  Metode Render
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    disabled={!modelDef.supportsDialogue}
                    onClick={() => setRenderMethod('dialogue_api')}
                    className={`rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      renderMethod === 'dialogue_api'
                        ? 'border-[#111827] bg-[#F9FAFB]'
                        : 'border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#111827]">
                        {provider === 'gemini'
                          ? 'Natural Dialogue (Maks 2 Suara/Chunk)'
                          : 'Natural Dialogue (v4 / v3)'}
                      </span>
                      {renderMethod === 'dialogue_api' && (
                        <Check className="h-3.5 w-3.5 text-[#111827]" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6B7280]">
                      {provider === 'gemini'
                        ? 'Dialog 2 pembicara alami; untuk 3+ tokoh disarankan Per-Baris Cache.'
                        : 'Intonasi sahut-sahutan alami + auto-chunking adegan aman.'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRenderMethod('per_segment_cache')}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      renderMethod === 'per_segment_cache'
                        ? 'border-[#111827] bg-[#F9FAFB]'
                        : 'border-[#E5E7EB] bg-white hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#111827]">
                        Hemat & Presisi (Per-Baris + Cache)
                      </span>
                      {renderMethod === 'per_segment_cache' && (
                        <Check className="h-3.5 w-3.5 text-[#111827]" />
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6B7280]">
                      Smart Segment Cache: edit 1 baris hanya bayar 1 baris itu.
                    </p>
                  </button>
                </div>
              </div>

              {/* Jeda antar segmen */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111827]">Jeda antar segmen</span>
                  <span className="tabular-nums text-[#6B7280]">{defaultPauseMs} ms</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={3000}
                  step={50}
                  value={defaultPauseMs}
                  onChange={(e) => setDefaultPauseMs(Number(e.target.value))}
                  className="vox-slider"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[#9CA3AF]">
                  <span>0 ms</span>
                  <span>3000 ms (maks)</span>
                </div>
              </div>

              {/* Daftar Casting Tokoh Otomatis */}
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#111827]">
                    Casting Tokoh ({parsed.speakers.length})
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleAutoAssignVoices(false)}
                      disabled={parsed.speakers.length === 0}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#111827] transition hover:bg-[#F3F4F6] disabled:opacity-40"
                    >
                      <Wand2 className="h-3 w-3" />
                      <span>Auto-Pilihkan</span>
                    </button>
                  </div>
                </div>

                {parsed.speakers.length === 0 ? (
                  <p className="mt-2 text-[11px] text-[#6B7280]">
                    Tempel naskah di editor untuk mendeteksi tokoh secara otomatis.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {parsed.speakers.map((sp) => {
                      const assigned = speakerMap[sp.normalizedKey];
                      const isPaidBlocked = Boolean(
                        assigned?.voiceId &&
                          isVoiceBlockedOnFreeApi(
                            voiceByIdMap.get(assigned.voiceId),
                            isFreeElevenLabs
                          )
                      );
                      return (
                        <div
                          key={sp.normalizedKey}
                          className={`rounded-lg border p-2.5 ${
                            isPaidBlocked
                              ? 'border-amber-300 bg-amber-50/40'
                              : 'border-[#E5E7EB] bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: assigned?.colorHex || sp.colorHex,
                                }}
                              />
                              <span className="truncate text-xs font-semibold text-[#111827]">
                                {sp.name}
                              </span>
                              {isPaidBlocked && (
                                <span className="rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-900">
                                  Paid API
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-[#9CA3AF]">
                              {sp.lineCount} baris
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setVoicePickerTarget({
                                kind: 'speaker',
                                speakerKey: sp.normalizedKey,
                                speakerName: sp.name,
                              })
                            }
                            className={`mt-2 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                              assigned?.voiceId
                                ? 'border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] hover:bg-[#F3F4F6]'
                                : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100/70'
                            }`}
                          >
                            <span className="truncate font-medium">
                              {assigned?.voiceId ? assigned.voiceName : 'Pilih suara'}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => void handleSaveCastingToSeries()}
                      disabled={savingSeriesCast || !seriesId}
                      className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white py-2 text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6] disabled:opacity-45"
                    >
                      {savingSeriesCast ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {seriesId
                          ? `Simpan ke Seri "${activeSeries?.name ?? ''}"`
                          : 'Pilih Seri di atas untuk Simpan Casting'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Language Selector */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#111827]">Language</label>
            <select
              value={voiceSettings.language_code}
              onChange={(e) =>
                setVoiceSettings((prev) => ({ ...prev, language_code: e.target.value }))
              }
              className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] shadow-[0_1px_2px_rgba(0,0,0,0.04)] focus:border-[#111827] focus:outline-none"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option
                  key={lang.code}
                  value={lang.code}
                  disabled={lang.v4Only && !modelDef.supportsSundanese}
                >
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          {/* Sliders */}
          {provider === 'gemini' ? (
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3 text-xs leading-relaxed text-[#6B7280]">
              <p className="font-medium text-[#111827]">Kontrol Ekspresi Google Gemini TTS</p>
              <p className="mt-1">
                Gemini TTS mengatur ritme & intonasi secara alami mengikuti tanda baca dan konteks
                kalimat. Slider Speed, Stability, Similarity, dan Style khusus untuk ElevenLabs.
              </p>
            </div>
          ) : (
            <div className="space-y-4 border-t border-[#E5E7EB] pt-4">
              {/* Speed (Auto-disabled on Eleven v3) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111827]">
                    Speed{' '}
                    {!modelDef.supportsSpeed && (
                      <span className="ml-1 rounded bg-[#F3F4F6] px-1.5 py-0.5 text-[10px] font-normal text-[#6B7280]">
                        Nonaktif di Eleven v3
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums text-[#6B7280]">
                    {voiceSettings.speed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.2}
                  step={0.05}
                  disabled={!modelDef.supportsSpeed}
                  value={voiceSettings.speed}
                  onChange={(e) =>
                    setVoiceSettings((prev) => ({ ...prev, speed: Number(e.target.value) }))
                  }
                  className="vox-slider"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[#9CA3AF]">
                  <span>Slower</span>
                  <span>Faster</span>
                </div>
              </div>

              {/* Stability */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111827]">Stability</span>
                  <span className="tabular-nums text-[#6B7280]">
                    {Math.round(voiceSettings.stability * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={voiceSettings.stability}
                  onChange={(e) =>
                    setVoiceSettings((prev) => ({
                      ...prev,
                      stability: Number(e.target.value),
                    }))
                  }
                  className="vox-slider"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[#9CA3AF]">
                  <span>More variable</span>
                  <span>More stable</span>
                </div>
              </div>

              {/* Similarity */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111827]">Similarity</span>
                  <span className="tabular-nums text-[#6B7280]">
                    {Math.round(voiceSettings.similarity_boost * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={voiceSettings.similarity_boost}
                  onChange={(e) =>
                    setVoiceSettings((prev) => ({
                      ...prev,
                      similarity_boost: Number(e.target.value),
                    }))
                  }
                  className="vox-slider"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[#9CA3AF]">
                  <span>Low</span>
                  <span>High</span>
                </div>
              </div>

              {/* Style Exaggeration */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#111827]">Style Exaggeration</span>
                  <span className="tabular-nums text-[#6B7280]">
                    {Math.round(voiceSettings.style * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={voiceSettings.style}
                  onChange={(e) =>
                    setVoiceSettings((prev) => ({ ...prev, style: Number(e.target.value) }))
                  }
                  className="vox-slider"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[#9CA3AF]">
                  <span>None</span>
                  <span>Exaggerated</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-[calc(100vh-76px)] bg-white">
      {/* Workspace Tengah */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Ringan */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5E7EB] bg-white px-4 py-2.5 lg:px-6">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            {/* Pemilih Seri Aktif */}
            <select
              value={seriesId}
              onChange={(e) => setSeriesId(e.target.value)}
              aria-label="Pilih seri aktif"
              className="max-w-[190px] rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1.5 text-xs font-medium text-[#111827] transition hover:bg-[#F3F4F6] focus:border-[#111827] focus:outline-none"
            >
              <option value="">Tanpa Seri</option>
              {seriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  Seri: {s.name}
                </option>
              ))}
            </select>

            {/* Judul Proyek Inline-Editable */}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Judul proyek / episode..."
              className="min-w-[160px] flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-[#111827] placeholder-[#9CA3AF] transition hover:border-[#E5E7EB] focus:border-[#111827] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Segmented Switcher 3 Mode + Mobile Settings Trigger */}
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs">
              {(
                [
                  { id: 'single', label: 'Tunggal' },
                  { id: 'narration', label: 'Narasi' },
                  { id: 'custom_dialog', label: 'Custom' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`min-h-[34px] rounded-lg px-3 py-1.5 font-semibold transition ${
                    mode === m.id
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setMobileRightOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE] xl:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </div>

        {/* Sub-bar Dual View Editor + Status Draft + Mode Baris Lanjutan */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB]/60 px-4 py-2 lg:px-6">
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setEditorView('raw')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  editorView === 'raw'
                    ? 'bg-[#F3F4F6] text-[#111827]'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Paste Mentah</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorView('cards')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  editorView === 'cards'
                    ? 'bg-[#F3F4F6] text-[#111827]'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Kartu Segmen ({parsed.segments.length})</span>
              </button>
            </div>

            {mode === 'custom_dialog' && (
              <div className="flex items-center gap-1.5 text-[11px] text-[#6B7280]">
                <span className="hidden sm:inline">Baris tanpa label:</span>
                <button
                  type="button"
                  onClick={() =>
                    setUnlabeledBehavior((prev) => (prev === 'merge' ? 'warn' : 'merge'))
                  }
                  className="rounded-full border border-[#E5E7EB] bg-white px-2.5 py-0.5 font-medium text-[#111827] transition hover:bg-[#F3F4F6]"
                >
                  {unlabeledBehavior === 'merge' ? 'Gabung otomatis' : 'Mode peringatan'}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#6B7280]">
            {draftSavedAt && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Draft tersimpan otomatis
              </span>
            )}
          </div>
        </div>

        {/* Peringatan Kontekstual Model / Parser / Multi-Tokoh Gemini / ElevenLabs Free Paid Voice */}
        {(hasAudioTagWarning ||
          exceedsModelLimit ||
          parsed.hasWarnings ||
          paidApiBlockedSpeakers.length > 0 ||
          (provider === 'gemini' &&
            mode !== 'single' &&
            renderMethod === 'dialogue_api' &&
            parsed.speakers.length > 2)) && (
          <div className="space-y-1.5 border-b border-[#E2E8F0] bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 lg:px-6">
            {paidApiBlockedSpeakers.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    Tokoh <strong>{paidApiBlockedSpeakers.join(', ')}</strong> memakai suara{' '}
                    <strong>Voice Library (Paid API)</strong> yang diblokir ElevenLabs pada paket
                    Free.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleAutoAssignVoices(true)}
                  className="rounded-lg bg-[#0F172A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E293B]"
                >
                  Ganti Otomatis ke Premade
                </button>
              </div>
            )}
            {provider === 'gemini' &&
              mode !== 'single' &&
              renderMethod === 'dialogue_api' &&
              parsed.speakers.length > 2 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      Naskah memuat <strong>{parsed.speakers.length} tokoh</strong>. Untuk Google
                      Gemini TTS (3+ tokoh & ekspresi per baris), metode{' '}
                      <strong>Per-Baris + Cache</strong> lebih akurat & hemat revisi.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRenderMethod('per_segment_cache')}
                    className="rounded-lg bg-[#0F172A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E293B]"
                  >
                    Pakai Per-Baris Cache
                  </button>
                </div>
              )}
            {hasAudioTagWarning && (
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Naskah mengandung audio tags kurung siku (mis. <code>[laughs]</code>). Model{' '}
                  <strong>{modelDef.name}</strong> bisa membacanya secara harfiah — gunakan{' '}
                  <strong>Eleven v4 / v4 Turbo / v3</strong> agar ekspresi diproses alami.
                </span>
              </div>
            )}
            {exceedsModelLimit && (
              <div className="flex items-center gap-2 text-red-700">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Total naskah ({parsed.totalChars.toLocaleString('id-ID')} karakter) melebihi
                  batas model {modelDef.name} ({modelDef.maxChars.toLocaleString('id-ID')}).
                </span>
              </div>
            )}
            {parsed.hasWarnings && (
              <div className="flex items-center gap-2 text-red-700">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Terdapat {parsed.warningCount} baris tanpa label <code>Nama: dialog</code> di
                  Mode Custom. Lengkapi label atau aktifkan <strong>Gabung otomatis</strong>.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Kanvas Editor Utama */}
        <div className="flex-1 overflow-y-auto px-4 py-6 lg:px-10">
          {editorView === 'raw' ? (
            <div className="mx-auto flex h-full max-w-3xl flex-col">
              <textarea
                ref={textareaRef}
                value={rawScript}
                onChange={(e) => setRawScript(e.target.value)}
                placeholder={
                  mode === 'single'
                    ? 'Mulai ketik atau tempel naskah voiceover Anda di sini...'
                    : mode === 'narration'
                      ? 'Tempel cerita Anda di sini. Paragraf biasa otomatis dibaca Narator, sedangkan baris "Dede: Ayo main!" dibaca oleh suara tokoh Dede...'
                      : 'Tempel dialog multi-karakter di sini...\nContoh:\nSaya: Hai apa kabar bro?\nDia: Hai bro, alhamdulillah baik!'
                }
                className="min-h-[340px] w-full flex-1 resize-none border-none bg-transparent text-[17px] leading-[1.7] text-[#111827] placeholder-[#9CA3AF] focus:outline-none"
              />

              {/* Quick-Start Chips saat editor kosong */}
              {!rawScript.trim() && (
                <div className="mt-6 border-t border-[#E5E7EB] pt-5">
                  <p className="mb-2.5 text-xs font-medium text-[#6B7280]">
                    Mulai cepat dengan contoh naskah
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {Object.values(QUICK_START_SAMPLES).map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        onClick={() => {
                          setMode(sample.mode);
                          setTitle(sample.title);
                          setRawScript(sample.script);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#111827] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:border-[#D1D5DB] hover:bg-[#F9FAFB]"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#6B7280]" />
                        <span>{sample.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Mode Kartu Segmen + Preview 1 Baris */
            <div className="mx-auto max-w-3xl space-y-3">
              {parsed.segments.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] p-8 text-center">
                  <p className="text-sm font-medium text-[#111827]">
                    Belum ada segmen terdeteksi
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    Beralih ke <strong>Paste Mentah</strong> untuk menempelkan naskah Anda.
                  </p>
                </div>
              ) : (
                parsed.segments.map((seg, idx) => {
                  const spKey = seg.speakerName.toLowerCase();
                  const assigned = speakerMap[spKey];
                  const isCached = cacheStats?.cachedSegmentIndexes.includes(idx);
                  const isPreviewLoading = previewLoadingIdx === idx;
                  const isPreviewPlaying = previewPlayingIdx === idx;
                  const segPause = perLinePause[idx] ?? seg.pauseAfterMs;

                  return (
                    <div
                      key={`${idx}-${seg.speakerName}`}
                      className={`rounded-xl border p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition ${
                        seg.hasWarning
                          ? 'border-red-300 bg-red-50/40'
                          : 'border-[#E5E7EB] bg-white hover:border-[#D1D5DB]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-medium tabular-nums text-[#94A3B8]">
                            #{idx + 1}
                          </span>
                          {seg.sourceTimestamp && (
                            <span className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#475569]">
                              {seg.sourceTimestamp}
                            </span>
                          )}
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
                            style={{
                              backgroundColor: seg.hasWarning
                                ? '#DC2626'
                                : assigned?.colorHex || '#0F172A',
                            }}
                          >
                            {seg.speakerName}
                          </span>
                          {seg.styleInstruction && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              {seg.styleInstruction}
                            </span>
                          )}
                          {mode !== 'single' && !seg.hasWarning && (
                            <span className="text-[11px] text-[#6B7280]">
                              {assigned?.voiceName ?? 'Belum pilih suara'}
                            </span>
                          )}
                          {seg.mergedContinuation && (
                            <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] text-[#6B7280]">
                              + lanjutan digabung
                            </span>
                          )}
                          {isCached && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                              Cache Hit
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {idx < parsed.segments.length - 1 && (
                            <label className="flex items-center gap-1 text-[11px] text-[#6B7280]">
                              <span>Jeda:</span>
                              <select
                                value={segPause}
                                onChange={(e) =>
                                  setPerLinePause((prev) => ({
                                    ...prev,
                                    [idx]: Number(e.target.value),
                                  }))
                                }
                                className="rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-1.5 py-0.5 text-[11px] text-[#111827]"
                              >
                                {[0, 200, 400, 600, 1000, 1500, 2000, 3000].map((ms) => (
                                  <option key={ms} value={ms}>
                                    {ms}ms
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          {/* Preview 1 Baris (Hemat Kredit + Simpan Cache) */}
                          {!seg.hasWarning && (
                            <button
                              type="button"
                              onClick={() => void handlePreviewSingleSegment(idx)}
                              disabled={isPreviewLoading}
                              title="Preview 1 baris ini saja (otomatis masuk cache)"
                              className="inline-flex h-7 items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 text-[11px] font-medium text-[#111827] transition hover:bg-[#111827] hover:text-white disabled:opacity-50"
                            >
                              {isPreviewLoading ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : isPreviewPlaying ? (
                                <Pause className="h-3 w-3 fill-current" />
                              ) : (
                                <Play className="h-3 w-3 fill-current" />
                              )}
                              <span>Test 1 Baris</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <textarea
                        value={seg.textContent}
                        onChange={(e) => handleCardTextUpdate(idx, e.target.value)}
                        rows={Math.max(2, Math.ceil(seg.textContent.length / 85))}
                        className="mt-2.5 w-full resize-none rounded-lg border border-transparent bg-[#F9FAFB]/70 p-2 text-sm leading-relaxed text-[#111827] focus:border-[#E5E7EB] focus:bg-white focus:outline-none"
                      />

                      {seg.hasWarning && seg.warningMessage && (
                        <p className="mt-1.5 text-[11px] text-red-600">{seg.warningMessage}</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Progres Render SSE Real-Time */}
        {renderProgress && (
          <div className="border-t border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2.5 lg:px-6">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-medium text-[#111827]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{renderProgress.label}</span>
                {renderProgress.cacheHit && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    Cache Hit
                  </span>
                )}
              </div>
              <span className="tabular-nums text-[#6B7280]">{renderProgress.percent}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
              <div
                className="h-full rounded-full bg-[#111827] transition-all duration-300"
                style={{ width: `${renderProgress.percent}%` }}
              />
            </div>
          </div>
        )}

        {/* Toolbar Bawah Editor */}
        <div className="border-t border-[#E5E7EB] bg-white px-4 py-3 lg:px-6">
          {/* Baris 1: Helper Teks TTS + Kamus Pelafalan */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6]">
              <input
                type="checkbox"
                checked={useGlossary}
                onChange={(e) => setUseGlossary(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#111827]"
              />
              <BookOpen className="h-3.5 w-3.5 text-[#6B7280]" />
              <span>Kamus Pelafalan</span>
              {useGlossary && glossaryMatchCount > 0 && (
                <span className="rounded-full bg-[#111827] px-1.5 py-0.5 text-[10px] text-white">
                  {glossaryMatchCount}
                </span>
              )}
            </label>

            <button
              type="button"
              onClick={() => setGlossaryPreviewOpen(true)}
              disabled={!rawScript.trim()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-40"
            >
              <Eye className="h-3.5 w-3.5 text-[#6B7280]" />
              <span>Pratinjau Teks Terolah</span>
            </button>

            <select
              value=""
              onChange={(e) => {
                if (e.target.value) insertAtCursor(e.target.value);
              }}
              aria-label="Sisip jeda SSML"
              className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB] focus:border-[#111827] focus:outline-none"
            >
              <option value="">+ Sisip Jeda</option>
              {QUICK_BREAK_TAGS.map((b) => (
                <option key={b.tag} value={b.tag}>
                  {b.label}
                </option>
              ))}
            </select>

            {modelDef.supportsAudioTags && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) insertAtCursor(e.target.value);
                }}
                aria-label="Sisip audio tag"
                className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F9FAFB] focus:border-[#111827] focus:outline-none"
              >
                <option value="">+ Audio Tag</option>
                {QUICK_AUDIO_TAGS.map((t) => (
                  <option key={t.tag} value={t.tag}>
                    {t.tag} — {t.label}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                if (!rawScript.trim()) return;
                setRawScript(normalizeIndonesianText(rawScript));
                showToast({
                  type: 'success',
                  title: 'Auto-Normalizer Indonesia diterapkan',
                  description: 'Angka, Rupiah, persen, dan singkatan umum telah diubah ke ejaan lisan.',
                });
              }}
              disabled={!rawScript.trim()}
              className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-40"
            >
              Normalizer ID
            </button>

            <button
              type="button"
              onClick={() => {
                if (!rawScript.trim()) return;
                setRawScript(cleanScriptFormat(rawScript, mode));
                showToast({ type: 'success', title: 'Format naskah dirapikan' });
              }}
              disabled={!rawScript.trim()}
              className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] transition hover:bg-[#F9FAFB] disabled:opacity-40"
            >
              Rapikan Format
            </button>
          </div>

          {/* Baris 2: Kalkulator Karakter & Biaya USD + Tombol Buat Audio */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280]">
              <span>
                <strong className="tabular-nums text-[#111827]">
                  {effectiveTotalChars.toLocaleString('id-ID')}
                </strong>{' '}
                / {modelDef.maxChars.toLocaleString('id-ID')} karakter
              </span>

              {effectiveCachedChars > 0 && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  Hemat cache: {effectiveCachedChars.toLocaleString('id-ID')} char · Baru:{' '}
                  {effectiveNewChars.toLocaleString('id-ID')}
                </span>
              )}

              <span className="tabular-nums">
                Est. biaya:{' '}
                <strong className="text-[#111827]">US${estimatedUsd.toFixed(4)}</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerateAudio()}
              disabled={isGenerating || !rawScript.trim() || exceedsModelLimit}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-[#1D4ED8] active:scale-[0.99] disabled:bg-[#CBD5E1] disabled:shadow-none"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Membuat Audio...</span>
                </>
              ) : (
                <span>Buat Audio</span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Panel Kanan Desktop (340px) */}
      <aside className="hidden w-[340px] shrink-0 border-l border-[#E5E7EB] xl:block">
        <div className="sticky top-0 h-[calc(100vh-76px)]">{rightPanelContent}</div>
      </aside>

      {/* Panel Kanan Mobile / Tablet Drawer */}
      {mobileRightOpen && (
        <div className="fixed inset-0 z-40 xl:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
            onClick={() => setMobileRightOpen(false)}
          />
          <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-[360px] border-l border-[#E5E7EB] bg-white shadow-xl">
            {rightPanelContent}
          </aside>
        </div>
      )}

      {/* Modal Pemilih Suara */}
      <VoicePickerModal
        open={Boolean(voicePickerTarget)}
        provider={provider}
        title={
          voicePickerTarget?.kind === 'speaker'
            ? `Pilih Suara untuk "${voicePickerTarget.speakerName}"`
            : 'Pilih Suara Pengisi'
        }
        selectedVoiceId={
          voicePickerTarget?.kind === 'speaker' && voicePickerTarget.speakerKey
            ? speakerMap[voicePickerTarget.speakerKey]?.voiceId
            : singleVoice?.voiceId
        }
        onSelect={(voice) => {
          if (voicePickerTarget?.kind === 'single') {
            setSingleVoice({ voiceId: voice.voice_id, voiceName: voice.name });
          } else if (voicePickerTarget?.kind === 'speaker' && voicePickerTarget.speakerKey) {
            const key = voicePickerTarget.speakerKey;
            const detected = parsed.speakers.find((s) => s.normalizedKey === key);
            setSpeakerMap((prev) => ({
              ...prev,
              [key]: {
                voiceId: voice.voice_id,
                voiceName: voice.name,
                colorHex: prev[key]?.colorHex || detected?.colorHex || '#111827',
              },
            }));
          }
        }}
        onClose={() => setVoicePickerTarget(null)}
      />

      {/* Modal Pratinjau Teks Terolah */}
      <GlossaryPreviewModal
        open={glossaryPreviewOpen}
        items={glossaryPreviewItems}
        useGlossary={useGlossary}
        onClose={() => setGlossaryPreviewOpen(false)}
      />
    </div>
  );
}
