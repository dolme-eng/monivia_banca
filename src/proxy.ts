import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const AUTH_SECRET = process.env.AUTH_SECRET;
if (!AUTH_SECRET) {
  console.error('[SECURITY] AUTH_SECRET non configurato - le chiamate API non potranno verificare i token');
}

function generateNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString('base64');
}

function buildCSP(nonce: string): string {
  const isDev = process.env.NODE_ENV === 'development';
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
  ];
  return directives.join('; ');
}

async function getSession(req: NextRequest) {
  const token = req.cookies.get('authjs.session-token')?.value
    || req.cookies.get('__Secure-authjs.session-token')?.value;
  if (!token || !AUTH_SECRET) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(AUTH_SECRET), {
      algorithms: ['HS256'],
    });
    return payload as { role?: string; userId?: string };
  } catch {
    return null;
  }
}

export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const nonce = generateNonce();
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-nonce', nonce);
  const csp = buildCSP(nonce);

  const next = () => {
    const res = NextResponse.next({ request: { headers: requestHeaders } });
    res.headers.set('Content-Security-Policy', csp);
    return res;
  };
  const redirect = (url: URL) => {
    const res = NextResponse.redirect(url);
    res.headers.set('Content-Security-Policy', csp);
    return res;
  };
  const json = (body: unknown, status: number) => {
    const res = NextResponse.json(body, { status });
    res.headers.set('Content-Security-Policy', csp);
    return res;
  };

  const isPublic = pathname === '/'
    || pathname.startsWith('/api/csrf')
    || pathname.startsWith('/api/auth');
  const isAuthPage = pathname === '/login';

  if (isPublic || isAuthPage) {
    if (isAuthPage) {
      const session = await getSession(req);
      if (session) {
        const redirectUrl = session.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard';
        return redirect(new URL(redirectUrl, req.url));
      }
    }
    return next();
  }

  const needsAuth =
    pathname.startsWith('/dashboard')
    || pathname.startsWith('/admin')
    || pathname.startsWith('/api/admin')
    || pathname.startsWith('/api/accounts/provision')
    || pathname.startsWith('/api/transactions')
    || pathname.startsWith('/api/prelievo')
    || pathname.startsWith('/api/notifications')
    || pathname.startsWith('/api/user');

  if (!needsAuth) {
    // Public page (e.g. /forgot-password, /invite, /sitemap.xml): pass through with CSP.
    return next();
  }

  const session = await getSession(req);

  if (!session) {
    if (pathname.startsWith('/api/')) {
      return json({ success: false, error: 'Non autenticato' }, 401);
    }
    return redirect(new URL('/login', req.url));
  }

  const isAdmin = session.role === 'ADMIN';

  if (pathname.startsWith('/api/admin') || pathname.startsWith('/api/accounts/provision')) {
    if (!isAdmin) {
      return json({ success: false, error: 'Accesso riservato all\'amministrazione' }, 403);
    }
    return next();
  }

  if (pathname.startsWith('/admin') && !isAdmin) {
    return redirect(new URL('/dashboard', req.url));
  }

  if (pathname.startsWith('/dashboard') && isAdmin) {
    return redirect(new URL('/admin/dashboard', req.url));
  }

  return next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};