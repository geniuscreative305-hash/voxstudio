import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed } from '@/lib/supabase/whitelist';

type CookieToSet = { name: string; value: string; options: CookieOptions };

const PUBLIC_PATHS = ['/login', '/register', '/auth/callback', '/unauthorized'];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Lewati aset statis & cron endpoint (cron memiliki autentikasi CRON_SECRET sendiri)
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/api/cron/')
  ) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isApi = pathname.startsWith('/api/');

  if (!user) {
    if (isApi) {
      return NextResponse.json({ error: 'Sesi login diperlukan.' }, { status: 401 });
    }
    if (!isPublicPath(pathname)) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      if (pathname !== '/') {
        loginUrl.searchParams.set('next', pathname);
      }
      return NextResponse.redirect(loginUrl);
    }
    return response;
  }

  // Proteksi Mode Pribadi (Whitelist ALLOWED_EMAILS)
  if (!isEmailAllowed(user.email)) {
    if (isApi) {
      return NextResponse.json(
        { error: 'Email Anda tidak terdaftar pada daftar akses pribadi (ALLOWED_EMAILS).' },
        { status: 403 }
      );
    }
    if (pathname !== '/unauthorized') {
      const deniedUrl = request.nextUrl.clone();
      deniedUrl.pathname = '/unauthorized';
      return NextResponse.redirect(deniedUrl);
    }
    return response;
  }

  // User sudah login & lolos whitelist -> arahkan dari /login atau /register ke /studio
  if (pathname === '/login' || pathname === '/register' || pathname === '/') {
    const studioUrl = request.nextUrl.clone();
    studioUrl.pathname = '/studio';
    return NextResponse.redirect(studioUrl);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
