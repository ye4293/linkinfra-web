'use client';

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
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useText } from '@/components/locale-text';
import { useLocale } from '@/components/providers/locale-provider';
import { Copy, Key, Loader2 } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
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
  const [name, setName] = useState('');
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [pending, setPending] = useState(false);
  const [revokeId, setRevokeId] = useState<number | null>(null);
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });

  useEffect(() => {
    const controller = new AbortController();
    tokenRequest<PersonalToken[]>(endpoint, { signal: controller.signal })
      .then(setTokens)
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [loadAttempt]);

  const showRequestError = (error: unknown) => {
    toast.error(tr('Request failed.'), {
      description: tr(error instanceof Error ? error.message : requestError)
    });
  };

  const createToken = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tokens || pending || created || !name.trim()) return;
    setPending(true);
    try {
      const result = await tokenRequest<CreatedToken>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() })
      });
      const { token, ...metadata } = result;
      setCreated({ ...metadata, token });
      setTokens((previous) => [metadata, ...(previous ?? [])]);
      setName('');
    } catch (error) {
      showRequestError(error);
    } finally {
      setPending(false);
    }
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      toast.success(tr('Copied.'));
    } catch {
      toast.error(tr('Could not copy. Select and copy the token manually.'));
    }
  };

  const revokeToken = async (id: number) => {
    setPending(true);
    try {
      await tokenRequest<void>(`${endpoint}/${id}`, { method: 'DELETE' });
      setTokens(
        (previous) => previous?.filter((token) => token.id !== id) ?? []
      );
      setCreated((previous) => (previous?.id === id ? null : previous));
      setRevokeId(null);
      toast.success(tr('Token revoked.'));
    } catch (error) {
      showRequestError(error);
    } finally {
      setPending(false);
    }
  };

  return (
    <Card className="rounded-xl border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <Key aria-hidden="true" className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-lg">
              {tr('Personal access tokens')}
            </CardTitle>
            <CardDescription className="mt-1 text-sm leading-relaxed">
              {tr(
                'Create separate tokens to authenticate requests to the console API.'
              )}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={createToken}>
          <Label htmlFor="personal-token-name">{tr('Token name')}</Label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              id="personal-token-name"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={!tokens || pending || created !== null}
            />
            <Button
              disabled={!tokens || pending || created !== null || !name.trim()}
            >
              {tr('Create token')}
            </Button>
          </div>
        </form>
        {created && (
          <div className="space-y-3 rounded-lg border bg-muted/50 p-3">
            <div>
              <Label htmlFor="new-personal-token">{tr('New token')}</Label>
              <p className="text-sm text-muted-foreground">
                {tr(
                  'Copy and save this token now. The full token is shown only once.'
                )}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="new-personal-token"
                readOnly
                value={created.token}
                className="font-mono text-xs"
              />
              <div className="flex shrink-0 gap-2">
                <Button
                  variant="outline"
                  onClick={() => copyToken(created.token)}
                >
                  <Copy aria-hidden="true" className="mr-2 h-4 w-4" />
                  {tr('Copy')}
                </Button>
                <Button variant="ghost" onClick={() => setCreated(null)}>
                  {tr('Done')}
                </Button>
              </div>
            </div>
          </div>
        )}
        {loadFailed && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 text-sm"
          >
            <p>{tr('Could not load personal access tokens.')}</p>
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
            className="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            {tr('Loading…')}
          </div>
        )}
        {tokens?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {tr('No personal access tokens yet.')}
          </p>
        )}
        {!!tokens?.length && (
          <ul className="divide-y rounded-lg border">
            {tokens.map((token) => (
              <li
                key={token.id}
                className="flex items-center justify-between gap-3 p-3"
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">
                    {token.name}
                  </p>
                  <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span className="font-mono">pat_…{token.last_four}</span>
                    <time
                      dateTime={new Date(token.created_at * 1000).toISOString()}
                    >
                      {date.format(token.created_at * 1000)}
                    </time>
                  </div>
                </div>
                <AlertDialog
                  open={revokeId === token.id}
                  onOpenChange={(open) => {
                    if (!pending) setRevokeId(open ? token.id : null);
                  }}
                >
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" size="sm" disabled={pending}>
                      {tr('Revoke')}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        {tr('Revoke personal access token?')}
                      </AlertDialogTitle>
                      <AlertDialogDescription className="break-words">
                        {tr(
                          'Requests using {name} will stop working immediately.',
                          {
                            name: token.name
                          }
                        )}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={pending}>
                        {tr('Cancel')}
                      </AlertDialogCancel>
                      <Button
                        variant="destructive"
                        disabled={pending}
                        onClick={() => revokeToken(token.id)}
                      >
                        {tr('Revoke')}
                      </Button>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
