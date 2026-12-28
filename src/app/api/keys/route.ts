import { NextResponse } from 'next/server';
import { getAuthenticatedContext } from '@/lib/supabase/server';
import { encryptApiKey } from '@/lib/crypto/api-key';
import { getTTSProvider } from '@/lib/tts/registry';
import { deleteKeySchema, saveKeySchema } from '@/lib/validation/schemas';

export async function GET() {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) {
    return NextResponse.json({ error: 'Akses ditolak (Whitelist).' }, { status: 403 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Zero Plain-Text Exposure: JANGAN PERNAH select encrypted_key, iv, atau auth_tag untuk dikirim ke klien
  const { data, error } = await supabase
    .from('user_provider_keys')
    .select(
      'id, user_id, provider, key_hint, plan_tier, is_valid, last_checked_at, created_at, updated_at'
    )
    .eq('user_id', user.id)
    .order('provider', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ keys: data ?? [] });
}

export async function POST(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) {
    return NextResponse.json({ error: 'Akses ditolak (Whitelist).' }, { status: 403 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const parsed = saveKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input tidak valid.' },
      { status: 400 }
    );
  }

  const { provider, apiKey } = parsed.data;
  const adapter = getTTSProvider(provider);

  let planTier: string | null = null;
  let isValid = false;
  let subscriptionInfo = null;

  if (adapter.isAvailable) {
    try {
      subscriptionInfo = await adapter.validateKey(apiKey);
      planTier = subscriptionInfo.tier;
      isValid = subscriptionInfo.isValid;
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? `API Key gagal diverifikasi: ${err.message}`
              : 'API Key tidak valid.',
        },
        { status: 400 }
      );
    }
  }

  let encrypted;
  try {
    encrypted = encryptApiKey(apiKey);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Gagal mengenkripsi API Key di server.',
      },
      { status: 500 }
    );
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('user_provider_keys')
    .upsert(
      {
        user_id: user.id,
        provider,
        encrypted_key: encrypted.encryptedKey,
        iv: encrypted.iv,
        auth_tag: encrypted.authTag,
        key_hint: encrypted.keyHint,
        plan_tier: planTier,
        is_valid: isValid,
        last_checked_at: nowIso,
      },
      { onConflict: 'user_id,provider' }
    )
    .select(
      'id, user_id, provider, key_hint, plan_tier, is_valid, last_checked_at, created_at, updated_at'
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    key: data,
    subscription: subscriptionInfo,
  });
}

export async function DELETE(request: Request) {
  const { supabase, user, forbidden } = await getAuthenticatedContext();
  if (forbidden) {
    return NextResponse.json({ error: 'Akses ditolak (Whitelist).' }, { status: 403 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const providerParam = url.searchParams.get('provider') ?? 'elevenlabs';
  const parsed = deleteKeySchema.safeParse({ provider: providerParam });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Provider tidak valid.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('user_provider_keys')
    .delete()
    .eq('user_id', user.id)
    .eq('provider', parsed.data.provider);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
