'use client';

import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type Factor = {
  enabled: boolean;
  has_password: boolean;
  expires_at: number;
  recovery_count: number;
};

export async function securityRequest<T>(
  action: string,
  body?: Record<string, string | boolean>
): Promise<T> {
  const response = await fetch('/api/user/mfa/' + action, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: body ? JSON.stringify(body) : undefined
  });
  const result = await response.json().catch(() => null);
  if (response.status === 401) {
    await signOut({ callbackUrl: '/sign-in' });
  }
  if (result?.code === 'mfa_required') {
    window.dispatchEvent(new Event('linkinfra:mfa-required'));
  }
  if (!response.ok || result?.success !== true) {
    throw new Error(result?.message || 'Unable to verify your identity.');
  }
  return result.data;
}

export function useMfaStatus() {
  const pathname = usePathname();
  const [factor, setFactor] = useState<Factor>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError('');
    securityRequest<Factor>('status')
      .then((state) => {
        if (!cancelled) setFactor(state);
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(reason.message);
          setFactor(undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [retry, pathname]);

  useEffect(() => {
    const lock = () =>
      setFactor((state) => state && { ...state, expires_at: 0 });
    const expires = (factor?.expires_at || 0) * 1000;
    const expire = () => {
      if (expires && Date.now() >= expires) lock();
    };
    const timer = expires
      ? window.setTimeout(expire, Math.max(0, expires - Date.now() + 50))
      : undefined;
    window.addEventListener('focus', expire);
    window.addEventListener('linkinfra:mfa-required', lock);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', expire);
      window.removeEventListener('linkinfra:mfa-required', lock);
    };
  }, [factor?.expires_at]);

  return {
    factor,
    error,
    authorized: Boolean(
      factor?.enabled && factor.expires_at * 1000 > Date.now()
    ),
    refresh: () => {
      setFactor(undefined);
      setRetry((value) => value + 1);
    }
  };
}

export function AuthenticatorInput() {
  const zh = useLocale().lang === 'zh';
  return (
    <label className="block space-y-2 text-sm font-medium">
      <span>
        {zh ? '验证器中的六位动态码' : 'Six-digit authenticator code'}
      </span>
      <Input
        name="code"
        inputMode="numeric"
        maxLength={6}
        pattern="[0-9]{6}"
        className="h-11 text-center font-mono text-lg tracking-[0.35em]"
        autoComplete="one-time-code"
        required
      />
    </label>
  );
}

export function VerifyAuthenticator({
  onVerified
}: {
  onVerified: () => void;
}) {
  const zh = useLocale().lang === 'zh';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const fields = new FormData(event.currentTarget);
      await securityRequest('verify', {
        code: String(fields.get('code') || '').trim()
      });
      onVerified();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Verification failed.'
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="space-y-4" onSubmit={verify}>
      <AuthenticatorInput />
      <p className="text-sm text-muted-foreground">
        {zh
          ? '授权有效期为五分钟。每个动态码只能使用一次。'
          : 'Verification lasts five minutes. Each code can be used once.'}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button className="w-full" type="submit" disabled={busy}>
        {zh ? '确认验证' : 'Verify'}
      </Button>
    </form>
  );
}

export function SecuritySettingsLink() {
  const zh = useLocale().lang === 'zh';
  return (
    <Link
      className="flex items-center gap-3 rounded-xl border bg-card p-4 text-sm font-medium shadow-sm hover:bg-muted"
      href="/dashboard/security"
    >
      <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden />
      {zh ? '安全设置' : 'Security'}
      <span className="ml-auto text-muted-foreground">
        {zh ? '验证器与备用码' : 'Authenticator and backup codes'} →
      </span>
    </Link>
  );
}

export function MfaGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data, status } = useSession();
  const admin = Number(data?.user?.role) >= 10;
  const sensitive =
    admin ||
    /^\/dashboard\/(channel|user|team|token|topup|playground|setting|profile)(\/|$)/.test(
      pathname
    );
  useEffect(() => {
    if (status === 'unauthenticated') void signOut({ callbackUrl: '/sign-in' });
  }, [status]);
  if (status !== 'authenticated') return null;
  if (pathname === '/dashboard/security' || !sensitive) return <>{children}</>;
  return <VerificationGate key={data.user.id}>{children}</VerificationGate>;
}

function VerificationGate({ children }: { children: ReactNode }) {
  const zh = useLocale().lang === 'zh';
  const router = useRouter();
  const pathname = usePathname();
  const { factor, authorized, error, refresh } = useMfaStatus();
  const settings = '/dashboard/security?from=' + encodeURIComponent(pathname);
  if (authorized) return <>{children}</>;
  return (
    <div className="grid min-h-full place-items-center p-5">
      <div className="w-full max-w-md space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
        <ShieldCheck className="h-8 w-8 text-emerald-600" aria-hidden />
        <h1 className="text-xl font-semibold">
          {zh ? '安全验证' : 'Security check'}
        </h1>
        {error ? (
          <>
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button onClick={refresh}>{zh ? '重试' : 'Retry'}</Button>
          </>
        ) : !factor ? (
          <p role="status">
            {zh ? '正在检查账号状态…' : 'Checking your account…'}
          </p>
        ) : factor.enabled ? (
          <>
            <VerifyAuthenticator
              onVerified={() => {
                refresh();
                router.refresh();
              }}
            />
            <Button variant="link" asChild>
              <Link href={settings + '&recover=1'}>
                {zh
                  ? '丢失设备？使用备用码换机'
                  : 'Lost your device? Use a backup code'}
              </Link>
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {zh
                ? '此页面涉及敏感操作。请先在安全设置中绑定验证器，完成后即可返回。'
                : 'This page requires two-factor authentication. Set up an authenticator in Security to continue.'}
            </p>
            <Button asChild className="w-full">
              <Link href={settings}>
                {zh ? '前往绑定验证器' : 'Set up an authenticator'}
              </Link>
            </Button>
          </>
        )}
        <Button
          variant="ghost"
          onClick={() => signOut({ callbackUrl: '/sign-in' })}
        >
          {zh ? '退出登录' : 'Sign out'}
        </Button>
      </div>
    </div>
  );
}

export function LogoutEverywhere() {
  const { lang } = useLocale();
  const zh = lang === 'zh';
  const [error, setError] = useState('');
  const logout = async () => {
    if (
      !window.confirm(
        zh
          ? '退出所有设备并更换登录令牌？不影响模型 API Key 或个人访问令牌。'
          : 'Revoke all console logins? API keys and personal tokens will remain active.'
      )
    )
      return;
    try {
      await securityRequest('logout-all', {});
      await signOut({ callbackUrl: '/sign-in' });
    } catch {
      setError(
        zh
          ? '操作失败，请重新验证身份。'
          : 'Unable to revoke sessions. Verify again.'
      );
    }
  };
  return (
    <div>
      <Button variant="outline" onClick={logout}>
        {zh ? '退出全部设备' : 'Sign out on all devices'}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
