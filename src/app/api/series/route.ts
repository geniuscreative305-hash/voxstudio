import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { seriesCreateSchema } from '@/lib/validation/schemas';

export async function GET() {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: seriesList, error } = await supabase
    .from('series')
    .select('*')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: characters, error: charError } = await supabase
    .from('series_characters')
    .select('*')
    .eq('user_id', user.id)
    .order('is_narrator', { ascending: false })
    .order('character_name', { ascending: true });

  if (charError) return NextResponse.json({ error: charError.message }, { status: 500 });

  const charBySeries = new Map<string, typeof characters>();
  for (const ch of characters ?? []) {
    const arr = charBySeries.get(ch.series_id) ?? [];
    arr.push(ch);
    charBySeries.set(ch.series_id, arr);
  }

  const hydrated = (seriesList ?? []).map((s) => ({
    ...s,
    characters: charBySeries.get(s.id) ?? [],
  }));

  return NextResponse.json({ series: hydrated });
}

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

  const parsed = seriesCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data seri tidak valid.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('series')
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      default_provider: parsed.data.default_provider,
      default_model_id: parsed.data.default_model_id,
    })
    .select('*')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ series: { ...data, characters: [] } }, { status: 201 });
}
