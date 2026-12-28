import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import {
  favoriteVoiceCreateSchema,
  favoriteVoiceDeleteSchema,
  providerSchema,
} from '@/lib/validation/schemas';

export async function GET(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const providerParam = url.searchParams.get('provider');

  let query = supabase
    .from('favorite_voices')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (providerParam) {
    const parsed = providerSchema.safeParse(providerParam);
    if (parsed.success) {
      query = query.eq('provider', parsed.data);
    }
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ favorites: data ?? [] });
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

  const parsed = favoriteVoiceCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data suara favorit tidak valid.' },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from('favorite_voices')
    .upsert(
      {
        user_id: user.id,
        provider: parsed.data.provider,
        voice_id: parsed.data.voice_id,
        voice_name: parsed.data.voice_name,
        preview_url: parsed.data.preview_url ?? null,
        labels_json: parsed.data.labels_json ?? {},
      },
      { onConflict: 'user_id,provider,voice_id' }
    )
    .select('*')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ favorite: data }, { status: 201 });
}

export async function DELETE(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const parsed = favoriteVoiceDeleteSchema.safeParse({
    provider: url.searchParams.get('provider') ?? 'elevenlabs',
    voice_id: url.searchParams.get('voice_id') ?? '',
  });

  if (!parsed.success) {
    return NextResponse.json({ error: 'Parameter hapus favorit tidak valid.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('favorite_voices')
    .delete()
    .eq('user_id', user.id)
    .eq('provider', parsed.data.provider)
    .eq('voice_id', parsed.data.voice_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
