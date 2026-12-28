import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isEmailAllowed } from '@/lib/supabase/whitelist';

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = requestUrl.searchParams.get('next') || '/studio';

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      const loginUrl = new URL('/login', requestUrl.origin);
      loginUrl.searchParams.set('error', 'Gagal menyelesaikan autentikasi Google.');
      return NextResponse.redirect(loginUrl);
    }

    if (data.user && !isEmailAllowed(data.user.email)) {
      await supabase.auth.signOut();
      const deniedUrl = new URL('/unauthorized', requestUrl.origin);
      return NextResponse.redirect(deniedUrl);
    }
  }

  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/studio';
  return NextResponse.redirect(new URL(safeNext, requestUrl.origin));
}
