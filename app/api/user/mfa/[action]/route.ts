import { serverAuth } from '@/auth';
import {
  consoleHeaders,
  grantCookie,
  sameOrigin
} from '@/app/lib/console-security';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

type Context = { params: { action: string } };

async function handle(req: NextRequest, { params }: Context) {
  const { action } = params;
  const allowed =
    req.method === 'GET'
      ? action === 'status'
      : ['setup', 'verify', 'recovery-codes', 'disable', 'logout-all'].includes(
          action
        );
  if (!allowed) return new Response(null, { status: 404 });
  if (!sameOrigin(req)) return new Response(null, { status: 403 });

  const session = await serverAuth();
  if (!session?.user?.accessToken || !session.user.consoleSession) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  let body;
  if (req.method === 'POST') {
    const input = await req.json().catch(() => null);
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return new Response(null, { status: 400 });
    }
    body = JSON.stringify({
      ...input,
      login_proof: ['setup', 'recovery-codes', 'disable'].includes(action)
        ? session.user.loginProof
        : undefined
    });
  }
  const upstream = await fetch(
    process.env.NEXT_PUBLIC_API_BASE_URL + '/api/user/mfa/' + action,
    {
      method: req.method,
      cache: 'no-store',
      redirect: 'error',
      headers: {
        ...consoleHeaders(session),
        ...((action === 'status' || action === 'setup') &&
        session.user.recoveryProof
          ? { 'X-MFA-Recovery': session.user.recoveryProof }
          : {}),
        'Content-Type': 'application/json'
      },
      body
    }
  );
  const response = await upstream.json().catch(() => ({ success: false }));
  const grant = response?.data?.grant;
  if (response?.data) delete response.data.grant;
  const result = NextResponse.json(response, {
    status: upstream.status,
    headers: { 'Cache-Control': 'private, no-store' }
  });
  if (
    upstream.ok &&
    response.success &&
    ['verify', 'logout-all', 'disable'].includes(action)
  ) {
    const verified =
      action === 'verify' && typeof grant === 'string' && !!grant;
    result.cookies.set(grantCookie, verified ? grant : '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: verified ? 300 : 0
    });
  }
  return result;
}

export const GET = handle;
export const POST = handle;
