import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') ?? 15)));
  const offset = Math.max(0, Number(url.searchParams.get('offset') ?? 0));
  const search = url.searchParams.get('search')?.trim();
  const seriesId = url.searchParams.get('seriesId');
  const mode = url.searchParams.get('mode');
  const pinnedOnly = url.searchParams.get('pinned') === 'true';

  let query = supabase
    .from('projects')
    .select('*, series:series_id(id, name)', { count: 'exact' })
    .eq('user_id', user.id)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (search) {
    query = query.or(`title.ilike.%${search}%,raw_script.ilike.%${search}%`);
  }
  if (seriesId && seriesId !== 'all') {
    if (seriesId === 'none') {
      query = query.is('series_id', null);
    } else {
      query = query.eq('series_id', seriesId);
    }
  }
  if (mode && ['single', 'narration', 'custom_dialog'].includes(mode)) {
    query = query.eq('mode', mode);
  }
  if (pinnedOnly) {
    query = query.eq('is_pinned', true);
  }

  const { data: projects, count, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const list = projects ?? [];
  const audioPaths = list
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

  const hydrated = list.map((p) => ({
    ...p,
    signed_audio_url: p.final_audio_path
      ? signedUrlMap.get(p.final_audio_path) ?? null
      : null,
  }));

  return NextResponse.json({
    projects: hydrated,
    total: count ?? 0,
    limit,
    offset,
    hasMore: offset + list.length < (count ?? 0),
  });
}
