import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { getTTSProvider } from '@/lib/tts/registry';
import { resolveUserProviderApiKey } from '@/lib/tts/key-resolver';
import { testKeySchema } from '@/lib/validation/schemas';

export async function POST(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) {
    return NextResponse.json({ error: 'Akses ditolak (Whitelist).' }, { status: 403 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = testKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Parameter test koneksi tidak valid.' }, { status: 400 });
  }

  const { provider, apiKey: inlineKey } = parsed.data;
  const adapter = getTTSProvider(provider);

  if (!adapter.isAvailable) {
    return NextResponse.json(
      { error: `Provider ${adapter.displayName} belum aktif pada tahap MVP.` },
      { status: 400 }
    );
  }

  let keyToTest = inlineKey;
  const usingStoredKey = !inlineKey;

  if (!keyToTest) {
    try {
      keyToTest = await resolveUserProviderApiKey(supabase, user.id, provider);
    } catch (err) {
      return NextResponse.json(
        {
          connected: false,
          error: err instanceof Error ? err.message : 'API Key belum tersimpan.',
        },
        { status: 404 }
      );
    }
  }

  try {
    const subscription = await adapter.validateKey(keyToTest);

    if (usingStoredKey) {
      await supabase
        .from('user_provider_keys')
        .update({
          plan_tier: subscription.tier,
          is_valid: true,
          last_checked_at: new Date().toISOString(),
        })
        .eq('user_id', user.id)
        .eq('provider', provider);
    }

    return NextResponse.json({
      connected: true,
      subscription,
    });
  } catch (err) {
    if (usingStoredKey) {
      await supabase
        .from('user_provider_keys')
        .update({
          is_valid: false,
          last_checked_at: new Date().toISOString(),
        })
        .eq('user_id', user.id)
        .eq('provider', provider);
    }

    return NextResponse.json(
      {
        connected: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi API provider.',
      },
      { status: 400 }
    );
  }
}
