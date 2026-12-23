'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  ShieldCheck,
  Smartphone
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import {
  AuthenticatorInput,
  VerifyAuthenticator,
  securityRequest,
  useMfaStatus
} from '@/components/mfa-gate';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Action = 'overview' | 'bind' | 'replace' | 'recover' | 'codes';
type Setup = { qr: string; secret: string; sealed: string; ticket: string };
type Backup = { recovery_codes: string[]; reauthenticate?: boolean };

function CopyValue({ value, label }: { value: string; label: string }) {
  const zh = useLocale().lang === 'zh';
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  };
  return (
    <Button
      variant="outline"
      type="button"
      size="sm"
      onClick={copy}
      className="gap-2"
    >
      {status === 'copied' ? (
        <Check size={15} aria-hidden />
      ) : (
        <Copy size={15} aria-hidden />
      )}
      {status === 'copied'
        ? zh
          ? '已复制'
          : 'Copied'
        : status === 'manual'
        ? zh
          ? '请手动选择并复制'
          : 'Select and copy manually'
        : label}
    </Button>
  );
}

function BackupCodes({
  backup,
  finish
}: {
  backup: Backup;
  finish: () => void;
}) {
  const zh = useLocale().lang === 'zh';
  const [saved, setSaved] = useState(false);
  return (
    <div className="space-y-5">
      <h2 className="text-lg font-semibold">
        {zh ? '保存备用码' : 'Save your backup codes'}
      </h2>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {zh
          ? '备用码只显示一次。丢失设备时，可以使用其中一个备用码和主凭据绑定新设备。换机成功或重新生成后，这组码全部失效。'
          : 'These codes appear only once. If you lose your device, use one code with your primary credentials to bind a new device. Replacing the device or regenerating codes invalidates this set.'}
      </p>
      <ul className="space-y-2 rounded-lg border bg-muted/60 p-3 text-center font-mono text-xs sm:text-sm">
        {backup.recovery_codes.map((code, index) => (
          <li key={index} className="select-all break-all">
            {code}
          </li>
        ))}
      </ul>
      <CopyValue
        value={backup.recovery_codes.join('\n')}
        label={zh ? '复制全部备用码' : 'Copy all codes'}
      />
      <label className="flex cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
          className="mt-0.5 h-4 w-4"
        />
        {zh
          ? '我已将备用码保存在安全的位置。'
          : 'I saved my backup codes in a safe place.'}
      </label>
      <Button className="w-full" disabled={!saved} onClick={finish}>
        {backup.reauthenticate
          ? zh
            ? '完成并重新登录'
            : 'Finish and sign in again'
          : zh
          ? '完成'
          : 'Done'}
      </Button>
    </div>
  );
}

export function AccountSecurity() {
  const zh = useLocale().lang === 'zh';
  const router = useRouter();
  const params = useSearchParams();
  const { data } = useSession();
  const from = params.get('from');
  const destination =
    from &&
    /^\/dashboard(?:\/[a-zA-Z0-9_-]+)*$/.test(from) &&
    from !== '/dashboard/security'
      ? from
      : null;
  const { factor, authorized, error: statusError, refresh } = useMfaStatus();
  const [action, setAction] = useState<Action>(
    params.get('recover') === '1' ? 'recover' : 'overview'
  );
  const [setup, setSetup] = useState<Setup>();
  const [backup, setBackup] = useState<Backup>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!setup) return;
    const timer = window.setTimeout(() => {
      setSetup(undefined);
      setError(
        zh
          ? '二维码已过期，请重新生成。'
          : 'Setup expired. Generate a new QR code.'
      );
    }, 300000);
    return () => window.clearTimeout(timer);
  }, [setup, zh]);

  const start = (next: Action) => {
    setError('');
    setSetup(undefined);
    setAction(next);
  };
  const finish = () => {
    if (backup?.reauthenticate) {
      void signOut({ callbackUrl: '/sign-in' });
      return;
    }
    setBackup(undefined);
    start('overview');
    refresh();
    if (destination) router.replace(destination);
    router.refresh();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const fields = new FormData(event.currentTarget);
    try {
      if (setup) {
        const result = await securityRequest<Backup>('verify', {
          code: String(fields.get('code') || '').trim(),
          ticket: setup.ticket,
          sealed: setup.sealed
        });
        setBackup(result);
        setSetup(undefined);
      } else {
        const password = String(fields.get('password') || '');
        if (action === 'codes') {
          setBackup(
            await securityRequest<Backup>('recovery-codes', { password })
          );
        } else {
          setSetup(
            await securityRequest<Setup>('setup', {
              password,
              replace: action === 'replace',
              recovery_code: String(fields.get('recovery_code') || '').trim()
            })
          );
        }
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Verification failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const needsVerification =
    !setup && !authorized && (action === 'replace' || action === 'codes');
  const overview =
    action === 'overview' ||
    (!factor?.enabled && action === 'recover' && !setup);
  const title =
    action === 'codes'
      ? zh
        ? '重新生成备用码'
        : 'Regenerate backup codes'
      : action === 'recover'
      ? zh
        ? '使用备用码换机'
        : 'Recover with a backup code'
      : action === 'replace'
      ? zh
        ? '更换验证器'
        : 'Replace authenticator'
      : zh
      ? '绑定验证器'
      : 'Set up an authenticator';

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-8 sm:py-12">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {zh ? '安全设置' : 'Security'}
        </h1>
        <p className="break-all text-sm text-muted-foreground">
          {data?.user?.username || data?.user?.email}
        </p>
      </header>
      <section className="rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center gap-3 border-b p-5 sm:px-6">
          <span className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-700 dark:text-emerald-400">
            <ShieldCheck size={22} aria-hidden />
          </span>
          <h2 className="flex-1 font-semibold">
            {zh ? '两步验证 (MFA)' : 'Two-factor authentication'}
          </h2>
          {factor && !backup && (
            <span
              className={
                factor.enabled
                  ? 'rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400'
                  : 'rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground'
              }
            >
              {factor.enabled
                ? zh
                  ? '已启用'
                  : 'Enabled'
                : zh
                ? '未绑定'
                : 'Not set up'}
            </span>
          )}
        </div>
        <div className="p-5 sm:p-6">
          {backup ? (
            <BackupCodes backup={backup} finish={finish} />
          ) : statusError ? (
            <div className="space-y-4">
              <p role="alert">{statusError}</p>
              <Button onClick={refresh}>{zh ? '重试' : 'Retry'}</Button>
            </div>
          ) : !factor ? (
            <p role="status">
              {zh ? '正在检查绑定状态…' : 'Checking your security settings…'}
            </p>
          ) : overview ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start gap-3">
                <Smartphone
                  size={19}
                  className="mt-0.5 text-muted-foreground"
                  aria-hidden
                />
                <div className="min-w-40 flex-1 space-y-1">
                  <h3 className="font-medium">
                    {zh ? '身份验证器' : 'Authenticator app'}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {factor.enabled
                      ? zh
                        ? '更换设备前，原验证器会一直有效。换机完成后需要重新登录。'
                        : 'Your current authenticator stays active until you confirm the new one. Then sign in again.'
                      : zh
                      ? '使用验证器应用扫码绑定。管理密钥、修改密码等敏感操作需要六位动态码。'
                      : 'Scan a QR code with your authenticator. Sensitive actions such as managing keys and changing passwords require a six-digit code.'}
                  </p>
                </div>
                <Button
                  variant={factor.enabled ? 'outline' : 'default'}
                  onClick={() => start(factor.enabled ? 'replace' : 'bind')}
                >
                  {factor.enabled
                    ? zh
                      ? '更换验证器'
                      : 'Replace'
                    : zh
                    ? '绑定验证器'
                    : 'Set up'}
                </Button>
              </div>
              {factor.enabled && (
                <>
                  <div className="flex flex-wrap items-start gap-3 border-t pt-6">
                    <KeyRound
                      size={19}
                      className="mt-0.5 text-muted-foreground"
                      aria-hidden
                    />
                    <div className="min-w-40 flex-1 space-y-1">
                      <h3 className="font-medium">
                        {zh ? '备用码' : 'Backup codes'}
                      </h3>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {zh
                          ? '当前有 ' +
                            factor.recovery_count +
                            ' 个备用码。重新生成后，旧码立即失效。'
                          : factor.recovery_count +
                            ' available. Generating a new set invalidates all previous codes.'}
                      </p>
                    </div>
                    <Button variant="outline" onClick={() => start('codes')}>
                      {zh ? '重新生成' : 'Regenerate'}
                    </Button>
                  </div>
                  <Button
                    variant="link"
                    className="h-auto p-0"
                    onClick={() => start('recover')}
                  >
                    {zh
                      ? '丢失设备？使用备用码换机'
                      : 'Lost your device? Use a backup code'}
                  </Button>
                </>
              )}
              {destination && factor.enabled && (
                <Button variant="outline" asChild>
                  <Link href={destination}>
                    {zh ? '返回原页面' : 'Return to console'}
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <Button
                variant="ghost"
                disabled={busy}
                size="sm"
                className="-ml-2 gap-2"
                onClick={() => start('overview')}
              >
                <ArrowLeft size={15} aria-hidden />
                {zh ? '返回安全设置' : 'Back to security'}
              </Button>
              <h2 className="text-lg font-semibold">{title}</h2>
              {needsVerification ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    {zh
                      ? '请先用当前验证器验证身份。'
                      : 'First verify using your current authenticator.'}
                  </p>
                  <VerifyAuthenticator onVerified={refresh} />
                  <Button
                    variant="link"
                    className="p-0"
                    onClick={() => start('recover')}
                  >
                    {zh ? '使用备用码换机' : 'Recover with a backup code'}
                  </Button>
                </>
              ) : (
                <form
                  key={setup ? 'confirm' : action}
                  className="space-y-5"
                  onSubmit={submit}
                >
                  {setup ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        {zh
                          ? '在五分钟内使用新验证器扫码，输入生成的动态码完成绑定。'
                          : 'Scan with your new authenticator within five minutes and enter its code.'}
                      </p>
                      <Image
                        unoptimized
                        src={setup.qr}
                        width={214}
                        height={214}
                        className="mx-auto rounded-lg"
                        alt={zh ? '验证器绑定二维码' : 'Authenticator QR code'}
                      />
                      <details className="rounded-lg bg-muted p-3 text-sm">
                        <summary className="cursor-pointer">
                          {zh
                            ? '无法扫码？手动输入密钥'
                            : 'Cannot scan? Enter the setup key manually'}
                        </summary>
                        <code className="my-3 block select-all break-all">
                          {setup.secret}
                        </code>
                        <CopyValue
                          value={setup.secret}
                          label={zh ? '复制密钥' : 'Copy setup key'}
                        />
                      </details>
                      <AuthenticatorInput />
                    </>
                  ) : (
                    <>
                      {action === 'codes' && (
                        <p className="text-sm text-muted-foreground">
                          {zh
                            ? '确认后原备用码立即失效，请保存新生成的备用码。'
                            : 'All previous codes expire immediately. Save the new set after confirmation.'}
                        </p>
                      )}
                      {factor.has_password ? (
                        <label className="block space-y-2 text-sm font-medium">
                          <span>
                            {zh ? '确认当前密码' : 'Confirm current password'}
                          </span>
                          <Input
                            name="password"
                            type="password"
                            autoComplete="current-password"
                            required
                          />
                        </label>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {zh
                            ? '请在第三方登录后五分钟内操作。超时请退出并重新登录。'
                            : 'Continue within five minutes of social sign-in. If it expired, sign out and back in.'}
                        </p>
                      )}
                      {action === 'recover' && (
                        <label className="block space-y-2 text-sm font-medium">
                          <span>{zh ? '备用码' : 'Backup code'}</span>
                          <Input
                            name="recovery_code"
                            type="password"
                            autoComplete="off"
                            required
                          />
                        </label>
                      )}
                    </>
                  )}
                  {error && (
                    <p role="alert" className="text-sm text-destructive">
                      {error}
                    </p>
                  )}
                  <Button disabled={busy} type="submit" className="w-full">
                    {setup
                      ? zh
                        ? '确认绑定'
                        : 'Confirm setup'
                      : action === 'codes'
                      ? zh
                        ? '确认重新生成'
                        : 'Generate new codes'
                      : zh
                      ? '生成二维码'
                      : 'Generate QR code'}
                  </Button>
                </form>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
