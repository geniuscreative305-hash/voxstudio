import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { glossaryCreateSchema } from '@/lib/validation/schemas';

export async function GET(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const seriesId = url.searchParams.get('seriesId');
  const search = url.searchParams.get('search')?.trim();

  let query = supabase
    .from('pronunciation_glossary')
    .select('*')
    .eq('user_id', user.id)
    .order('series_id', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (seriesId === 'global') {
    query = query.is('series_id', null);
  } else if (seriesId && seriesId !== 'all') {
    query = query.eq('series_id', seriesId);
  }

  if (search) {
    query = query.or(
      `source_term.ilike.%${search}%,replacement_text.ilike.%${search}%,notes.ilike.%${search}%`
    );
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ rules: data ?? [] });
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

  const parsed = glossaryCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Aturan kamus tidak valid.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('pronunciation_glossary')
    .insert({
      user_id: user.id,
      series_id: parsed.data.series_id ?? null,
      source_term: parsed.data.source_term,
      replacement_text: parsed.data.replacement_text,
      is_case_sensitive: parsed.data.is_case_sensitive,
      is_active: parsed.data.is_active,
      notes: parsed.data.notes ?? null,
    })
    .select('*')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ rule: data }, { status: 201 });
}
