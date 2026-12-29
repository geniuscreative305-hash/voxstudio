import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { GEMINI_PREBUILT_VOICES } from '@/lib/tts/providers/gemini';

/**
 * GET /api/bootstrap
 * Single-trip parallel loader untuk mengurangi 5–6 request awal menjadi 1 panggilan cepat.
 * Memuat keys (masked), favorites, series + characters, glossary, dan Riwayat halaman 1.
 */
export async function GET() {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const [
    keysRes,
    favoritesRes,
    seriesRes,
    charactersRes,
    glossaryRes,
    projectsRes,
  ] = await Promise.all([
    supabase
      .from('user_provider_keys')
      .select(
        'id, user_id, provider, key_hint, plan_tier, is_valid, last_checked_at, created_at, updated_at'
      )
      .eq('user_id', user.id)
      .order('provider', { ascending: true }),
    supabase
      .from('favorite_voices')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('series')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false }),
    supabase
      .from('series_characters')
      .select('*')
      .eq('user_id', user.id)
      .order('is_narrator', { ascending: false })
      .order('character_name', { ascending: true }),
    supabase
      .from('pronunciation_glossary')
      .select('*')
      .eq('user_id', user.id)
      .order('series_id', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('projects')
      .select('*, series:series_id(id, name)', { count: 'exact' })
      .eq('user_id', user.id)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .range(0, 14),
  ]);

  // Hydrate series dengan daftar tokoh masing-masing
  const charBySeries = new Map<string, NonNullable<typeof charactersRes.data>>();
  for (const ch of charactersRes.data ?? []) {
    const arr = charBySeries.get(ch.series_id) ?? [];
    arr.push(ch);
    charBySeries.set(ch.series_id, arr);
  }
  const series = (seriesRes.data ?? []).map((s) => ({
    ...s,
    characters: charBySeries.get(s.id) ?? [],
  }));

  // Hydrate signed URLs untuk Riwayat halaman 1
  const projectList = projectsRes.data ?? [];
  const audioPaths = projectList
    .map((p) => p.final_audio_path)
    .filter((p): p is string => Boolean(p));

  const signedUrlMap = new Map<string, string>();
  if (audioPaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from('audio-files')
      .createSignedUrls(audioPaths, 3600);
    for (const item of signedList ?? []) {
      if (item.path && item.signedUrl) {
        signedUrlMap.set(item.path, item.signedUrl);
      }
    }
  }

  const recentProjects = projectList.map((p) => ({
    ...p,
    signed_audio_url: p.final_audio_path
      ? signedUrlMap.get(p.final_audio_path) ?? null
      : null,
  }));

  return NextResponse.json({
    keys: keysRes.data ?? [],
    favorites: favoritesRes.data ?? [],
    series,
    glossary: glossaryRes.data ?? [],
    geminiVoices: GEMINI_PREBUILT_VOICES,
    recentProjects,
    recentProjectsTotal: projectsRes.count ?? recentProjects.length,
  });
}
