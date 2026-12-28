import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import {
  seriesCharacterItemSchema,
  seriesCharactersBulkSchema,
} from '@/lib/validation/schemas';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id: seriesId } = await context.params;

  // Pastikan seri milik user
  const { data: series, error: seriesErr } = await supabase
    .from('series')
    .select('id')
    .eq('id', seriesId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (seriesErr || !series) {
    return NextResponse.json({ error: 'Seri tidak ditemukan.' }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const bulkParsed = seriesCharactersBulkSchema.safeParse(body);
  const singleParsed = !bulkParsed.success
    ? seriesCharacterItemSchema.safeParse(body)
    : null;

  const items = bulkParsed.success
    ? bulkParsed.data.characters
    : singleParsed?.success
      ? [singleParsed.data]
      : null;

  if (!items) {
    return NextResponse.json(
      { error: 'Data casting tokoh tidak valid.' },
      { status: 400 }
    );
  }

  // Ambil daftar tokoh eksisting untuk upsert aman berdasarkan lower(character_name)
  const { data: existingChars } = await supabase
    .from('series_characters')
    .select('id, character_name')
    .eq('series_id', seriesId)
    .eq('user_id', user.id);

  const existingByLower = new Map<string, string>();
  for (const row of existingChars ?? []) {
    existingByLower.set(row.character_name.toLowerCase(), row.id);
  }

  const saved = [];
  for (const item of items) {
    const existingId = existingByLower.get(item.character_name.toLowerCase());
    if (existingId) {
      const { data, error } = await supabase
        .from('series_characters')
        .update({
          character_name: item.character_name,
          is_narrator: item.is_narrator,
          color_hex: item.color_hex,
          provider: item.provider,
          voice_id: item.voice_id,
          voice_name: item.voice_name,
          model_id: item.model_id,
          voice_settings: item.voice_settings,
        })
        .eq('id', existingId)
        .eq('user_id', user.id)
        .select('*')
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      saved.push(data);
    } else {
      const { data, error } = await supabase
        .from('series_characters')
        .insert({
          series_id: seriesId,
          user_id: user.id,
          character_name: item.character_name,
          is_narrator: item.is_narrator,
          color_hex: item.color_hex,
          provider: item.provider,
          voice_id: item.voice_id,
          voice_name: item.voice_name,
          model_id: item.model_id,
          voice_settings: item.voice_settings,
        })
        .select('*')
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      existingByLower.set(item.character_name.toLowerCase(), data.id);
      saved.push(data);
    }
  }

  return NextResponse.json({ characters: saved });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id: seriesId } = await context.params;
  const url = new URL(request.url);
  const characterId = url.searchParams.get('characterId');

  if (!characterId) {
    return NextResponse.json({ error: 'characterId wajib diisi.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('series_characters')
    .delete()
    .eq('id', characterId)
    .eq('series_id', seriesId)
    .eq('user_id', user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
