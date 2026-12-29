import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { getTTSProvider } from '@/lib/tts/registry';
import { resolveUserProviderApiKey } from '@/lib/tts/key-resolver';
import { providerSchema } from '@/lib/validation/schemas';

export async function GET(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) return NextResponse.json({ error: 'Akses ditolak (Whitelist).' }, { status: 403 });
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(request.url);
  const providerParsed = providerSchema.safeParse(
    url.searchParams.get('provider') ?? 'elevenlabs'
  );
  if (!providerParsed.success) {
    return NextResponse.json({ error: 'Provider tidak valid.' }, { status: 400 });
  }

  const provider = providerParsed.data;
  const adapter = getTTSProvider(provider);

  const { data: favorites } = await supabase
    .from('favorite_voices')
    .select('*')
    .eq('user_id', user.id)
    .eq('provider', provider)
    .order('created_at', { ascending: false });

  if (!adapter.isAvailable) {
    return NextResponse.json({
      voices: [],
      favorites: favorites ?? [],
      hasApiKey: false,
    });
  }

  let apiKey: string | null = null;
  try {
    apiKey = await resolveUserProviderApiKey(supabase, user.id, provider);
  } catch {
    apiKey = null;
  }

  // Google Gemini TTS memiliki 30 suara prebuilt resmi yang bisa langsung dilihat meski key belum disimpan
  if (!apiKey) {
    if (provider === 'gemini') {
      const voices = await adapter.listVoices('');
      return NextResponse.json({
        voices,
        favorites: favorites ?? [],
        hasApiKey: false,
      });
    }
    return NextResponse.json({
      voices: [],
      favorites: favorites ?? [],
      hasApiKey: false,
      message: 'API Key belum tersimpan. Tambahkan di Pengaturan API Key untuk memuat katalog.',
    });
  }

  try {
    const voices = await adapter.listVoices(apiKey);
    return NextResponse.json({
      voices,
      favorites: favorites ?? [],
      hasApiKey: true,
    });
  } catch (err) {
    return NextResponse.json(
      {
        voices: [],
        favorites: favorites ?? [],
        hasApiKey: true,
        error: err instanceof Error ? err.message : 'Gagal memuat katalog suara.',
      },
      { status: 502 }
    );
  }
}
