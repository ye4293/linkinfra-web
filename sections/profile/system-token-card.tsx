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

type PersonalToken = {
  id: number;
  name: string;
  last_four: string;
  created_at: number;
};

type CreatedToken = PersonalToken & { token: string };

const endpoint = '/api/user/personal-access-tokens';
const requestError =
  'Unable to manage personal access tokens. Please try again.';
const listColumns =
  'grid items-center gap-x-4 lg:grid-cols-[minmax(0,1fr)_7.5rem_8rem_5.25rem]';

async function tokenRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...options, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success) {
    throw new Error(body?.error?.message || body?.message || requestError);
  }
  return body.data;
}

export function SystemTokenCard() {
  const tr = useText();
  const { lang } = useLocale();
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
  const copyButton = useRef<HTMLButtonElement>(null);
  const secretInput = useRef<HTMLInputElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const revokedId = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    tokenRequest<PersonalToken[]>(endpoint, { signal: controller.signal })
      .then(setTokens)
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    if (created) copyButton.current?.focus();
  }, [created]);

  const closeCreate = () => {
    setCreateOpen(false);
    setCreated(null);
    setName('');
    setCopyState('idle');
    setActionError('');
  };

  const createToken = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || !verification.factor || nameLength === 0 || nameLength > 80)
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
      const { token, ...metadata } = await tokenRequest<CreatedToken>(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), password })
        }
      );
      setCreated({ ...metadata, token });
      setTokens((previous) => [metadata, ...(previous ?? [])]);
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
        if (open) setCreateOpen(true);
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
                  ? '用于脚本只读访问控制台数据。调用模型请使用 API 密钥。'
                  : 'Read console data from scripts. Use an API key for model requests.'}
              </CardDescription>
            </div>
          </div>
          <DialogTrigger asChild>
            <Button
              ref={createButton}
              disabled={!tokens}
              className="w-full shrink-0 gap-2 sm:w-auto"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              {tr('Create token')}
            </Button>
          </DialogTrigger>
        </CardHeader>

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
            <div
              aria-hidden="true"
              className={cn(
                listColumns,
                'hidden border-b bg-muted/40 px-6 py-2.5 text-xs font-medium text-muted-foreground lg:grid'
              )}
            >
              <span>{tr('Token name')}</span>
              <span>{tr('Token ending')}</span>
              <span>{tr('Created')}</span>
            </div>
            <ul aria-label={tr('Personal access tokens')} className="divide-y">
              {tokens.map((token) => (
                <li
                  key={token.id}
                  className={cn(
                    listColumns,
                    'grid-cols-[minmax(0,1fr)_auto] gap-y-1 px-4 py-3.5 transition-colors hover:bg-muted/30 sm:px-6'
                  )}
                >
                  <p className="min-w-0 break-words text-sm font-medium">
                    {token.name}
                  </p>
                  <div className="col-start-1 row-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground lg:contents">
                    <span className="w-fit whitespace-nowrap rounded bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                      <span className="sr-only">{tr('Token ending')} </span>
                      pat_…{token.last_four}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      <span className="sr-only">{tr('Created')} </span>
                      <time
                        dateTime={new Date(
                          token.created_at * 1000
                        ).toISOString()}
                      >
                        {date.format(token.created_at * 1000)}
                      </time>
                    </span>
                  </div>
                  <div className="col-start-2 row-span-2 row-start-1 justify-self-end lg:col-start-4 lg:row-span-1">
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
                          aria-label={tr('Revoke {name}', { name: token.name })}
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
                          <p role="alert" className="text-sm text-destructive">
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
              ))}
            </ul>
          </>
        )}
      </Card>

      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl p-5 sm:max-w-md sm:rounded-2xl sm:p-6"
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
          <form onSubmit={createToken} className="space-y-5">
            <DialogHeader className="space-y-2 text-left">
              <DialogTitle className="flex items-center gap-2 leading-6">
                <KeyRound className="h-5 w-5 text-primary" aria-hidden />
                {lang === 'zh'
                  ? '创建个人访问令牌'
                  : 'Create personal access token'}
              </DialogTitle>
              <DialogDescription>
                {tr(
                  'Choose a name that helps you identify where this token is used.'
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="personal-token-name">{tr('Token name')}</Label>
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
                {tr('Create token')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
