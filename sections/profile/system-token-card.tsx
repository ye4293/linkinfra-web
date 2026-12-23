'use client';

import {
  ActionVerification,
  useActionVerification
} from '@/components/mfa-gate';
import { useText } from '@/components/locale-text';
import { useLocale } from '@/components/providers/locale-provider';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  Check,
  CircleAlert,
  Copy,
  KeyRound,
  Loader2,
  Plus
} from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  canGrant,
  grantFor,
  templateNames,
  scopeLabels,
  type PersonalToken,
  type Grant,
  type TokenCatalog
} from '@/lib/personal-token';
import { TokenPermissions, selectStyle } from './token-permissions';

type CreatedToken = PersonalToken & { token: string };

const endpoint = '/api/user/personal-access-tokens';
const requestError =
  'Unable to manage personal access tokens. Please try again.';
async function tokenRequest<T>(
  url: string,
  options?: RequestInit
): Promise<{ data: T } & Partial<TokenCatalog>> {
  const response = await fetch(url, { ...options, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success) {
    throw new Error(body?.error?.message || body?.message || requestError);
  }
  return body;
}

export function SystemTokenCard() {
  const tr = useText();
  const { lang } = useLocale();
  const zh = lang === 'zh';
  const [catalog, setCatalog] = useState<TokenCatalog>();
  const [editing, setEditing] = useState<PersonalToken>();
  const [grant, setGrant] = useState<Grant>({
    template: 'personal',
    scopes: []
  });
  const [days, setDays] = useState(30);
  const validGrant = !!catalog && canGrant(catalog, grant.scopes);
  const [tokens, setTokens] = useState<PersonalToken[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const verification = useActionVerification(createOpen && !created);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle'
  );
  const [pending, setPending] = useState(false);
  const [revokeId, setRevokeId] = useState<number | null>(null);
  const [actionError, setActionError] = useState('');
  const nameLength = Array.from(name.trim()).length;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
  const dateTime = new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
  const copyButton = useRef<HTMLButtonElement>(null);
  const secretInput = useRef<HTMLInputElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const revokedId = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    tokenRequest<PersonalToken[]>(endpoint, { signal: controller.signal })
      .then(({ data, available_scopes, templates }) => {
        if (controller.signal.aborted) return;
        setTokens(data);
        setCatalog(
          available_scopes && templates?.personal
            ? { available_scopes, templates }
            : undefined
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    if (created) copyButton.current?.focus();
  }, [created]);

  const openForm = (token?: PersonalToken) => {
    if (!catalog) return;
    setEditing(token);
    setName(token?.name ?? '');
    setGrant(grantFor(catalog, token));
    setDays(30);
    setActionError('');
    setCreateOpen(true);
  };

  const closeCreate = () => {
    setEditing(undefined);
    setCreateOpen(false);
    setCreated(null);
    setName('');
    setCopyState('idle');
    setActionError('');
  };

  const saveToken = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      pending ||
      !validGrant ||
      !verification.factor ||
      nameLength === 0 ||
      nameLength > 80
    )
      return;
    setPending(true);
    setActionError('');
    try {
      const form = event.currentTarget;
      const password =
        !verification.factor.enabled && verification.factor.has_password
          ? String(new FormData(form).get('password') || '')
          : undefined;
      await verification.verify(form);
      const options = {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          password,
          scopes: grant.scopes,
          expires_in_days: editing ? undefined : days
        })
      };
      if (editing) {
        const { data } = await tokenRequest<PersonalToken>(
          endpoint + '/' + editing.id,
          options
        );
        setTokens(
          (previous) =>
            previous?.map((item) => (item.id === data.id ? data : item)) ?? []
        );
        closeCreate();
        toast.success(zh ? '令牌权限已更新。' : 'Token permissions updated.');
      } else {
        const {
          data: { token, ...metadata }
        } = await tokenRequest<CreatedToken>(endpoint, options);
        setCreated({ ...metadata, token });
        setTokens((previous) => [metadata, ...(previous ?? [])]);
      }
    } catch (error) {
      verification.refresh();
      setActionError(error instanceof Error ? error.message : requestError);
    } finally {
      setPending(false);
    }
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopyState('copied');
    } catch {
      secretInput.current?.focus();
      secretInput.current?.select();
      setCopyState('failed');
    }
  };

  const revokeToken = async (id: number) => {
    setPending(true);
    setActionError('');
    try {
      await tokenRequest<void>(`${endpoint}/${id}`, { method: 'DELETE' });
      revokedId.current = id;
      setTokens(
        (previous) => previous?.filter((token) => token.id !== id) ?? []
      );
      setRevokeId(null);
      toast.success(tr('Token revoked.'));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : requestError);
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      open={createOpen}
      onOpenChange={(open) => {
        if (open) openForm();
        else if (!pending && !created) closeCreate();
      }}
    >
      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <CardHeader className="gap-4 space-y-0 border-b px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border bg-primary/5 text-primary">
              <KeyRound aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="space-y-1">
              <CardTitle className="text-base leading-snug sm:text-lg">
                {tr('Personal access tokens')}
              </CardTitle>
              <CardDescription className="leading-relaxed">
                {lang === 'zh'
                  ? '为脚本和集成单独授权。调用模型请使用 API 密钥。'
                  : 'Grant scripts access to specific console actions. Use API keys for model requests.'}
              </CardDescription>
            </div>
          </div>
          <DialogTrigger asChild>
            <Button
              ref={createButton}
              disabled={!tokens || !catalog}
              className="w-full shrink-0 gap-2 sm:w-auto"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              {tr('Create token')}
            </Button>
          </DialogTrigger>
        </CardHeader>

        {tokens && !catalog && (
          <p
            role="status"
            className="border-b px-6 py-3 text-sm text-muted-foreground"
          >
            {zh
              ? '当前服务尚不支持分权限签发。仍可查看和撤销现有令牌。'
              : 'This server does not support scoped tokens yet. Existing tokens can still be viewed and revoked.'}
          </p>
        )}
        {loadFailed && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 px-4 py-6 text-sm sm:px-6"
          >
            <CircleAlert
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-destructive"
            />
            <p className="flex-1">
              {tr('Could not load personal access tokens.')}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setLoadFailed(false);
                setLoadAttempt((attempt) => attempt + 1);
              }}
            >
              {tr('Retry')}
            </Button>
          </div>
        )}
        {!tokens && !loadFailed && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-muted-foreground"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            {tr('Loading…')}
          </div>
        )}
        {tokens?.length === 0 && (
          <div className="space-y-1 px-4 py-10 text-center sm:px-6">
            <p className="text-sm font-medium">
              {tr('No personal access tokens yet.')}
            </p>
            <p className="text-sm text-muted-foreground">
              {tr('Create a separate token for each script or integration.')}
            </p>
          </div>
        )}
        {!!tokens?.length && (
          <>
            <ul aria-label={tr('Personal access tokens')} className="divide-y">
              {tokens.map((token) => {
                const expired =
                  !!token.expires_at && token.expires_at <= Date.now() / 1000;
                const current = catalog ? grantFor(catalog, token) : undefined;
                const label =
                  templateNames[current?.template ?? 'personal'][zh ? 1 : 0];
                return (
                  <li
                    key={token.id}
                    className="grid min-w-0 gap-x-3 gap-y-3 px-4 py-4 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6"
                  >
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-all font-semibold">
                          {token.name}
                        </span>
                        <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                          <span className="sr-only">{tr('Token ending')} </span>
                          pat_…{token.last_four}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          #{token.id}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {current ? (
                          <details className="group max-w-full">
                            <summary className="w-fit cursor-pointer rounded-md border bg-muted/30 px-2 py-1 font-medium">
                              {label} · {current.scopes.length}
                            </summary>
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                              {current.scopes.map((key) => (
                                <li key={key}>
                                  {scopeLabels[key]?.[zh ? 1 : 0] ?? key}
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : (
                          <span>{label}</span>
                        )}
                        <span
                          className={cn(
                            'text-muted-foreground',
                            expired && 'font-medium text-destructive'
                          )}
                        >
                          {token.expires_at
                            ? (expired
                                ? zh
                                  ? '已过期'
                                  : 'Expired'
                                : zh
                                ? '到期'
                                : 'Expires') +
                              ' · ' +
                              dateTime.format(token.expires_at * 1000)
                            : zh
                            ? '永久有效'
                            : 'Never expires'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs leading-5 text-muted-foreground">
                        <span>
                          {tr('Created')} {date.format(token.created_at * 1000)}
                        </span>
                        <span className="break-all">
                          {token.last_used_at
                            ? (zh ? '上次使用 ' : 'Last used ') +
                              dateTime.format(token.last_used_at * 1000) +
                              (token.last_used_ip
                                ? ' · ' + token.last_used_ip
                                : '')
                            : zh
                            ? '暂无使用记录'
                            : 'No recorded use'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center self-start justify-self-end">
                      {catalog && !expired && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={pending}
                          aria-label={
                            (zh ? '编辑权限 ' : 'Edit permissions for ') +
                            token.name
                          }
                          onClick={() => openForm(token)}
                        >
                          {zh ? '编辑权限' : 'Edit permissions'}
                        </Button>
                      )}
                      <AlertDialog
                        open={revokeId === token.id}
                        onOpenChange={(open) => {
                          if (pending) return;
                          setActionError('');
                          setRevokeId(open ? token.id : null);
                        }}
                      >
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={tr('Revoke {name}', {
                              name: token.name
                            })}
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          >
                            {tr('Revoke')}
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent
                          className="w-[calc(100%-2rem)] rounded-xl"
                          onCloseAutoFocus={(event) => {
                            if (revokedId.current === token.id) {
                              event.preventDefault();
                              createButton.current?.focus();
                              revokedId.current = null;
                            }
                          }}
                        >
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              {tr('Revoke personal access token?')}
                            </AlertDialogTitle>
                            <AlertDialogDescription className="break-words">
                              {tr(
                                'Requests using {name} will stop working immediately.',
                                { name: token.name }
                              )}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          {actionError && (
                            <p
                              role="alert"
                              className="text-sm text-destructive"
                            >
                              {tr(actionError)}
                            </p>
                          )}
                          <AlertDialogFooter>
                            <AlertDialogCancel disabled={pending}>
                              {tr('Cancel')}
                            </AlertDialogCancel>
                            <Button
                              variant="destructive"
                              disabled={pending}
                              onClick={() => revokeToken(token.id)}
                            >
                              {pending && (
                                <Loader2
                                  aria-hidden="true"
                                  className="mr-2 h-4 w-4 animate-spin"
                                />
                              )}
                              {tr('Revoke')}
                            </Button>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <DialogContent
        showCloseButton={false}
        className={cn(
          'max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl p-5 sm:rounded-2xl sm:p-6',
          created ? 'sm:max-w-md' : 'sm:max-w-xl'
        )}
      >
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>{tr('Token created')}</DialogTitle>
              <DialogDescription>
                {tr(
                  'Copy and save this token now. The full token is shown only once.'
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="new-personal-token">{tr('New token')}</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="new-personal-token"
                  ref={secretInput}
                  value={created.token}
                  readOnly
                  spellCheck={false}
                  className="min-w-0 bg-muted/40 font-mono text-xs"
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button
                  ref={copyButton}
                  type="button"
                  variant="outline"
                  className="shrink-0 gap-2"
                  onClick={() => copyToken(created.token)}
                >
                  {copyState === 'copied' ? (
                    <Check
                      aria-hidden="true"
                      className="h-4 w-4 text-primary"
                    />
                  ) : (
                    <Copy aria-hidden="true" className="h-4 w-4" />
                  )}
                  {tr(copyState === 'copied' ? 'Copied.' : 'Copy')}
                </Button>
              </div>
              <span role="status" className="sr-only">
                {copyState === 'copied' ? tr('Copied.') : ''}
              </span>
              {copyState === 'failed' && (
                <p role="alert" className="text-sm text-destructive">
                  {tr('Could not copy. Select and copy the token manually.')}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" onClick={closeCreate}>
                {tr('Done')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={saveToken} className="min-w-0 space-y-4">
            <DialogHeader className="space-y-2 text-left">
              <DialogTitle className="flex items-center gap-2 leading-6">
                <KeyRound className="h-5 w-5 text-primary" aria-hidden />
                {editing
                  ? zh
                    ? '编辑令牌权限'
                    : 'Edit token permissions'
                  : zh
                  ? '创建个人访问令牌'
                  : 'Create personal access token'}
              </DialogTitle>
              <DialogDescription>
                {editing
                  ? zh
                    ? '权限保存后立即生效，令牌和有效期保持不变。'
                    : 'Permissions apply immediately. The token and its expiration stay the same.'
                  : zh
                  ? '仅授予此集成需要的权限。完整令牌只显示一次。'
                  : 'Grant only the permissions this integration needs. The token is shown once.'}
              </DialogDescription>
            </DialogHeader>
            <fieldset disabled={pending} className="min-w-0 space-y-4">
              <div
                className={cn(
                  'grid gap-4',
                  !editing && 'sm:grid-cols-[minmax(0,1fr)_9rem]'
                )}
              >
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="personal-token-name">
                    {tr('Token name')}
                  </Label>
                  <Input
                    id="personal-token-name"
                    value={name}
                    className="h-10"
                    autoComplete="off"
                    placeholder={tr('e.g. CI pipeline')}
                    disabled={pending}
                    aria-invalid={nameLength > 80 || undefined}
                    aria-describedby={
                      nameLength > 80 ? 'personal-token-name-error' : undefined
                    }
                    onChange={(event) => {
                      setName(event.target.value);
                      setActionError('');
                    }}
                  />
                  {nameLength > 80 && (
                    <p
                      id="personal-token-name-error"
                      className="text-sm text-destructive"
                    >
                      {tr('Enter a name with 1 to 80 characters.')}
                    </p>
                  )}
                </div>
                {!editing && (
                  <div className="space-y-2">
                    <Label htmlFor="token-lifetime">
                      {zh ? '有效期' : 'Expires in'}
                    </Label>
                    <select
                      id="token-lifetime"
                      className={selectStyle}
                      value={days}
                      onChange={(event) => setDays(Number(event.target.value))}
                    >
                      {[30, 90, 180].map((day) => (
                        <option key={day} value={day}>
                          {day}
                          {zh ? ' 天' : ' days'}
                        </option>
                      ))}
                      <option value={0}>{zh ? '永久有效' : 'Never'}</option>
                    </select>
                  </div>
                )}
              </div>
              {!editing && days === 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  {zh
                    ? '永久令牌会持续有效，建议为第三方集成设置有效期。'
                    : 'Choose an expiration date for third-party integrations where possible.'}
                </p>
              )}
              {catalog && (
                <TokenPermissions
                  catalog={catalog}
                  value={grant}
                  onChange={(next) => {
                    setGrant(next);
                    setActionError('');
                  }}
                />
              )}
              {!grant.scopes.length && (
                <p role="status" className="text-sm text-destructive">
                  {zh
                    ? '请至少选择一项权限。'
                    : 'Choose at least one permission.'}
                </p>
              )}
            </fieldset>
            <div className="rounded-xl border bg-muted/35 p-4 [&_input]:bg-background">
              <ActionVerification status={verification} confirmIdentity />
            </div>
            {actionError && (
              <p role="alert" className="text-sm text-destructive">
                {tr(actionError)}
              </p>
            )}
            <DialogFooter className="gap-2 sm:space-x-0 [&_button]:h-10">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={closeCreate}
              >
                {tr('Cancel')}
              </Button>
              <Button
                disabled={
                  pending ||
                  !validGrant ||
                  !verification.factor ||
                  nameLength === 0 ||
                  nameLength > 80
                }
              >
                {pending && (
                  <Loader2
                    aria-hidden="true"
                    className="mr-2 h-4 w-4 animate-spin"
                  />
                )}
                {editing
                  ? zh
                    ? '保存权限'
                    : 'Save permissions'
                  : tr('Create token')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
