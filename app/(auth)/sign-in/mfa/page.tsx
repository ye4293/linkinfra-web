'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { FormEvent, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { AuthenticatorInput } from '@/components/mfa-gate';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ConfirmSignIn() {
  const zh = useLocale().lang === 'zh';
  const next = useSearchParams().get('callbackUrl');
  const destination =
    next && /^\/dashboard(?:[/?]|$)/.test(next) && !next.includes('\\')
      ? next
      : '/dashboard';
  const [backup, setBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const result = await signIn('credentials', {
        mfaCode: String(fields.get('code') || '').trim(),
        callbackUrl: destination,
        redirect: false
      });
      if (!result?.ok || result.error || !result.url) {
        setError(
          zh
            ? '验证码无效或已使用。若超过 5 分钟，请返回重新登录。'
            : 'Invalid or used code. If five minutes have passed, sign in again.'
        );
        return;
      }
      window.location.replace(
        backup ? '/dashboard/security?recover=1' : destination
      );
    } catch {
      setError(
        zh
          ? '暂时无法验证，请稍后重试。'
          : 'Unable to verify right now. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="space-y-2">
        <div className="mb-4 inline-flex rounded-xl bg-primary/10 p-2.5 text-primary">
          <ShieldCheck className="h-6 w-6" aria-hidden />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {zh ? '两步验证' : 'Two-factor authentication'}
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {backup
            ? zh
              ? '输入一个未使用的备用码。登录后可在 5 分钟内更换验证器。'
              : 'Enter one unused backup code. You’ll have five minutes to replace your authenticator after sign-in.'
            : zh
            ? '请在 5 分钟内使用验证器完成登录。'
            : 'Use your authenticator to finish signing in within five minutes.'}
        </p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        {backup ? (
          <label className="block space-y-2 text-sm font-medium">
            <span>{zh ? '备用码' : 'Backup code'}</span>
            <Input
              name="code"
              type="password"
              autoComplete="off"
              required
              pattern="[a-fA-F0-9]{32}"
              maxLength={32}
              className="h-11 font-mono"
            />
          </label>
        ) : (
          <AuthenticatorInput />
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {zh ? '验证并登录' : 'Verify and sign in'}
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
        <Link
          href="/sign-in"
          className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={15} aria-hidden />
          {zh ? '返回登录' : 'Back to sign in'}
        </Link>
        <Button
          variant="link"
          className="h-auto p-0"
          disabled={busy}
          onClick={() => {
            setBackup(!backup);
            setError('');
          }}
        >
          {backup
            ? zh
              ? '使用验证器'
              : 'Use authenticator'
            : zh
            ? '使用备用码'
            : 'Use a backup code'}
        </Button>
      </div>
    </>
  );
}
