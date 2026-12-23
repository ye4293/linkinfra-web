import type { Session } from 'next-auth';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';

export const grantCookie =
  process.env.NODE_ENV === 'production'
    ? '__Host-linkinfra-mfa'
    : 'linkinfra-mfa';

export function sameOrigin(request: NextRequest) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const expected =
    process.env.AUTH_URL || process.env.NEXTAUTH_URL || request.nextUrl.origin;
  return origin === new URL(expected).origin;
}

export function consoleHeaders(
  session: Session | null
): Record<string, string> {
  if (!session?.user?.accessToken || !session.user.consoleSession) return {};
  const grant = cookies().get(grantCookie)?.value;
  return {
    Authorization: `Bearer ${session.user.accessToken}`,
    'X-MFA-Session': session.user.consoleSession,
    ...(grant ? { 'X-MFA-Grant': grant } : {})
  };
}
