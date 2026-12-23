'use client';

import Link from 'next/link';
import { ShieldCheck, ChevronRight, LogOut } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { useText } from '@/components/locale-text';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type Factor = {
  enabled: boolean;
  has_password: boolean;
  expires_at: number;
  recovery_count: number;
  recovery_expires_at: number;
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

export function useMfaStatus(active = true) {
  const [factor, setFactor] = useState<Factor>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!active) {
      setFactor(undefined);
      setError('');
      return;
    }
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
  }, [retry, active]);

  useEffect(() => {
    if (!active) return;
    const lock = () =>
      setFactor((state) => state && { ...state, expires_at: 0 });
    const expires = (factor?.expires_at || 0) * 1000;
    const expire = () => {
      if (expires && Date.now() >= expires) lock();
    };
    const timer = expires
      ? window.setTimeout(expire, Math.max(0, expires - Date.now() + 50))
      : undefined;
    const recoveryExpires = (factor?.recovery_expires_at || 0) * 1000;
    const recoveryTimer = recoveryExpires
      ? window.setTimeout(
          () =>
            setFactor(
              (current) => current && { ...current, recovery_expires_at: 0 }
            ),
          Math.max(0, recoveryExpires - Date.now() + 50)
        )
      : undefined;
    window.addEventListener('focus', expire);
    window.addEventListener('linkinfra:mfa-required', lock);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(recoveryTimer);
      window.removeEventListener('focus', expire);
      window.removeEventListener('linkinfra:mfa-required', lock);
    };
  }, [active, factor?.expires_at, factor?.recovery_expires_at]);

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
  const tr = useText();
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
        reason instanceof Error ? tr(reason.message) : 'Verification failed.'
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
      className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-5 text-sm shadow-sm transition-colors hover:border-primary/40 sm:px-6"
      href="/dashboard/security"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
        <ShieldCheck className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block text-base font-semibold sm:text-lg">
          {zh ? '安全设置' : 'Security'}
        </span>
        <span className="block leading-relaxed text-muted-foreground">
          {zh
            ? '管理两步验证、验证器和备用码'
            : 'Manage two-factor authentication, devices and backup codes'}
        </span>
      </span>
      <ChevronRight
        size={18}
        aria-hidden
        className="shrink-0 text-muted-foreground"
      />
    </Link>
  );
}

export function ConsoleSession({ children }: { children: ReactNode }) {
  const { status } = useSession();
  useEffect(() => {
    if (status === 'unauthenticated') void signOut({ callbackUrl: '/sign-in' });
  }, [status]);
  return status === 'authenticated' ? <>{children}</> : null;
}

// 仅在用户执行受保护的操作时加载状态，不影响普通页面的浏览。
export function useActionVerification(active: boolean) {
  const status = useMfaStatus(active);
  const verify = async (form: HTMLFormElement) => {
    if (!status.factor) throw new Error('Unable to verify your identity.');
    if (status.factor.enabled && !status.authorized) {
      await securityRequest('verify', {
        code: String(new FormData(form).get('code') || '').trim()
      });
      status.refresh();
    }
  };
  return { ...status, verify };
}

export function ActionVerification({
  status,
  confirmIdentity = false
}: {
  status: ReturnType<typeof useActionVerification>;
  confirmIdentity?: boolean;
}) {
  const zh = useLocale().lang === 'zh';
  if (status.error)
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 text-sm text-destructive"
      >
        {zh ? '读取验证状态失败' : 'Unable to check your account.'}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={status.refresh}
        >
          {zh ? '重试' : 'Retry'}
        </Button>
      </div>
    );
  if (!status.factor)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {zh ? '正在检查账号状态…' : 'Checking your account…'}
      </p>
    );
  if (status.factor.enabled) {
    if (status.authorized)
      return (
        <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          <ShieldCheck size={16} aria-hidden />
          {zh ? '已通过两步验证' : 'Two-factor verification complete'}
        </p>
      );
    return (
      <div className="space-y-2">
        <AuthenticatorInput />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {zh
            ? '请输入新的动态码，验证后 5 分钟内有效。'
            : 'Use a fresh code. Verification lasts five minutes.'}
        </p>
      </div>
    );
  }
  if (!confirmIdentity) return null;
  if (status.factor.has_password)
    return (
      <label className="block space-y-2 text-sm font-medium">
        <span>{zh ? '当前密码' : 'Current password'}</span>
        <Input
          type="password"
          autoComplete="current-password"
          name="password"
          required
        />
      </label>
    );
  return (
    <p className="text-sm text-muted-foreground">
      {zh
        ? '请在第三方登录后 5 分钟内创建。若已超时，请重新登录。'
        : 'Create within five minutes of social sign-in. Sign in again if that time has passed.'}
    </p>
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
    <div className="flex flex-col gap-3 rounded-2xl border bg-card px-4 py-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="space-y-1">
        <h2 className="font-semibold">
          {zh ? '登录会话' : 'Sign-in sessions'}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {zh
            ? '退出当前及其他设备，已创建的个人访问令牌和 API 密钥仍然有效。'
            : 'Sign out everywhere. Existing personal tokens and API keys stay active.'}
        </p>
      </div>
      <Button variant="outline" className="shrink-0 gap-2" onClick={logout}>
        <LogOut size={16} aria-hidden />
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
