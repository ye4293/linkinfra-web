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
  ShieldOff,
  Smartphone
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import {
  AuthenticatorInput,
  VerifyAuthenticator,
  securityRequest,
  useMfaStatus
} from '@/components/mfa-gate';
import { useText } from '@/components/locale-text';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Action = 'overview' | 'bind' | 'replace' | 'recover' | 'codes' | 'disable';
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
          ? '请将备用码单独保存。每个码只能用于一次登录或换机，换机成功或重新生成后旧码全部失效。'
          : 'Save these codes separately. Each works once for sign-in or device recovery. Replacing your authenticator or generating new codes invalidates this set.'}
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
  const tr = useText();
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
        if (action === 'disable') {
          await securityRequest('disable', { password });
          await signOut({ callbackUrl: '/sign-in' });
        } else if (action === 'codes') {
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
        reason instanceof Error ? tr(reason.message) : 'Verification failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const recentRecovery = Boolean(
    factor?.recovery_expires_at &&
      factor.recovery_expires_at * 1000 > Date.now()
  );
  const needsVerification =
    !setup &&
    !authorized &&
    (action === 'replace' || action === 'codes' || action === 'disable');
  const overview =
    action === 'overview' ||
    (!factor?.enabled && action === 'recover' && !setup);
  const title =
    action === 'disable'
      ? zh
        ? '关闭两步验证'
        : 'Turn off two-factor authentication'
      : action === 'codes'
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
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 sm:space-y-7 sm:px-8 sm:py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          {zh ? '安全设置' : 'Security'}
        </h1>
        <p className="max-w-full break-all rounded-full bg-muted px-3 py-1 text-sm text-muted-foreground">
          {data?.user?.username || data?.user?.email}
        </p>
      </header>
      <section className="rounded-2xl border bg-card shadow-sm">
        <div className="flex items-center gap-3 border-b px-4 py-4 sm:px-6 sm:py-5">
          <span className="hidden rounded-xl bg-primary/10 p-2.5 text-primary min-[360px]:block">
            <ShieldCheck size={22} aria-hidden />
          </span>
          <h2 className="min-w-0 flex-1 text-base font-semibold leading-snug sm:text-lg">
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
                ? '未开启'
                : 'Not set up'}
            </span>
          )}
        </div>
        <div className="p-4 sm:p-6">
          {backup ? (
            <BackupCodes backup={backup} finish={finish} />
          ) : statusError ? (
            <div className="space-y-4">
              <p role="alert">{tr(statusError)}</p>
              <Button onClick={refresh}>{zh ? '重试' : 'Retry'}</Button>
            </div>
          ) : !factor ? (
            <p role="status">
              {zh ? '正在检查绑定状态…' : 'Checking your security settings…'}
            </p>
          ) : overview ? (
            <div className="space-y-5 sm:space-y-6">
              <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                <Smartphone
                  size={19}
                  className="mt-0.5 text-muted-foreground"
                  aria-hidden
                />
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold leading-6 sm:text-base">
                    {zh ? '身份验证器' : 'Authenticator app'}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {factor.enabled
                      ? zh
                        ? '登录时输入动态码。创建个人访问令牌、修改密码等操作会再次确认。'
                        : 'Enter a code at sign-in and to confirm actions such as creating personal access tokens or changing your password.'
                      : zh
                      ? '可自行开启。开启后，登录和创建个人访问令牌等少数操作需要动态码。'
                      : 'Optional. After setup, use a code at sign-in and for select actions such as creating a personal access token.'}
                  </p>
                </div>
                <Button
                  className="col-span-2 h-10 sm:col-span-1 sm:h-9 sm:min-w-28"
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
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-3 border-t pt-5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:pt-6">
                    <KeyRound
                      size={19}
                      className="mt-0.5 text-muted-foreground"
                      aria-hidden
                    />
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold leading-6 sm:text-base">
                        {zh ? '备用码' : 'Backup codes'}
                        <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                          {zh
                            ? `剩余 ${factor.recovery_count} 个`
                            : `${factor.recovery_count} left`}
                        </span>
                      </h3>
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {zh
                          ? '每个备用码仅可使用一次。重新生成后旧码全部失效。'
                          : 'Each code works once. A new set replaces all previous codes.'}
                      </p>
                      {(factor.recovery_count > 0 || recentRecovery) && (
                        <Button
                          variant="link"
                          className="h-auto whitespace-normal p-0 pt-1 text-left leading-relaxed"
                          onClick={() => start('recover')}
                        >
                          {zh
                            ? '丢失设备？使用备用码换机'
                            : 'Lost your device? Recover with a backup code'}
                        </Button>
                      )}
                    </div>
                    <Button
                      variant="outline"
                      className="col-span-2 h-10 sm:col-span-1 sm:h-9 sm:min-w-28"
                      onClick={() => start('codes')}
                    >
                      {zh ? '重新生成' : 'Regenerate'}
                    </Button>
                  </div>
                  <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-6">
                    <p className="flex gap-3 text-sm leading-relaxed text-muted-foreground">
                      <ShieldOff
                        size={19}
                        className="mt-0.5 shrink-0"
                        aria-hidden
                      />
                      {zh
                        ? '关闭后，所有设备都需要重新登录。'
                        : 'Turning this off signs you out on all devices.'}
                    </p>
                    <Button
                      variant="outline"
                      className="h-10 text-destructive hover:bg-destructive/5 hover:text-destructive sm:h-9 sm:min-w-28"
                      onClick={() => start('disable')}
                    >
                      {zh
                        ? '关闭两步验证'
                        : 'Turn off two-factor authentication'}
                    </Button>
                  </div>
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
            <div className="mx-auto max-w-md space-y-5">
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
                    className="h-auto whitespace-normal p-0"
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
                        className="mx-auto rounded-xl border bg-white p-2"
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
                      {action === 'disable' && (
                        <p className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm leading-relaxed">
                          {zh
                            ? '当前验证器和所有备用码将立即失效。所有设备将退出登录，之后登录不再要求动态码。'
                            : 'Your authenticator and backup codes will stop working. All devices will be signed out. Future sign-ins will no longer require a code.'}
                        </p>
                      )}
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
                      {action === 'recover' && recentRecovery && (
                        <p className="rounded-lg bg-muted p-3 text-sm leading-relaxed">
                          {zh
                            ? '登录时已使用备用码。请在登录后 5 分钟内确认身份并生成新二维码，无需再输入备用码。'
                            : 'You signed in with a backup code. Confirm your identity within five minutes to replace your device without another code.'}
                        </p>
                      )}
                      {action === 'recover' && !recentRecovery && (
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
                  <Button
                    disabled={busy}
                    type="submit"
                    variant={action === 'disable' ? 'destructive' : 'default'}
                    className="w-full"
                  >
                    {action === 'disable'
                      ? zh
                        ? '确认关闭并退出登录'
                        : 'Turn off and sign out'
                      : setup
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
