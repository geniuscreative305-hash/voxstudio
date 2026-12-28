import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProviderId } from '@/types/database';
import { decryptApiKey } from '@/lib/crypto/api-key';

export async function resolveUserProviderApiKey(
  supabase: SupabaseClient,
  userId: string,
  provider: ProviderId
): Promise<string> {
  const { data, error } = await supabase
    .from('user_provider_keys')
    .select('encrypted_key, iv, auth_tag')
    .eq('user_id', userId)
    .eq('provider', provider)
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memuat API Key: ${error.message}`);
  }

  if (!data) {
    throw new Error(
      `API Key ${provider} belum disimpan. Silakan buka halaman Pengaturan API Key terlebih dahulu.`
    );
  }

  return decryptApiKey(data.encrypted_key, data.iv, data.auth_tag);
}
