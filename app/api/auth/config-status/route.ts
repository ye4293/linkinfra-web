import { NextResponse } from 'next/server';
import { serverAuth } from '@/auth';
import { consoleHeaders, sameOrigin } from '@/app/lib/console-security';
import type { NextRequest } from 'next/server';
import {
  clearOAuthProviderConfigCache,
  getOAuthProviderConfig
} from '@/lib/oauth-provider-config';

async function authorized(request: NextRequest) {
  if (!sameOrigin(request)) return false;
  const session = await serverAuth();
  if (!session?.user?.accessToken) return false;
  const response = await fetch(
    process.env.NEXT_PUBLIC_API_BASE_URL + '/api/user/mfa/status',
    { headers: consoleHeaders(session), cache: 'no-store', redirect: 'error' }
  );
  if (!response.ok) return false;
  const { success, data } = await response.json();
  return success && data?.role >= 10 && data?.expires_at > Date.now() / 1000;
}

export async function GET(request: NextRequest) {
  if (!(await authorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const baseUrl = (process.env.NEXTAUTH_URL || process.env.AUTH_URL || '')
    .trim()
    .replace(/\/$/, '');

  const oauth = await getOAuthProviderConfig();
  return NextResponse.json({
    baseUrl,
    githubConfigured: Boolean(oauth.githubId && oauth.githubSecret),
    googleConfigured: Boolean(oauth.googleId && oauth.googleSecret),
    githubCallbackUrl: baseUrl
      ? `${baseUrl}/api/auth/callback/github`
      : '/api/auth/callback/github',
    googleCallbackUrl: baseUrl
      ? `${baseUrl}/api/auth/callback/google`
      : '/api/auth/callback/google'
  });
}

export async function POST(request: NextRequest) {
  if (!(await authorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  clearOAuthProviderConfigCache();
  return NextResponse.json({ success: true });
}
