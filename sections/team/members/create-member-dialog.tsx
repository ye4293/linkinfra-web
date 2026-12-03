'use client';

import { useEffect, useState } from 'react';
import { CircleCheck, Loader2 } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  amountErrorMessage,
  dollarsToQuota,
  formatQuota,
  memberDisplayNameError,
  memberPasswordError,
  memberUsernameError
} from '@/lib/team';
import { createMember } from '../api';
import { PasswordField, SignInDetails } from './password-field';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 主账号当前的余额（额度单位）；还没读到时是 null。 */
  ownerQuota: number | null;
  quotaPerUnit: number;
  /** 创建成功后调用（刷新列表和余额）。 */
  onCreated: () => void;
}

/** 新建成员：用户名、初始密码、显示名，可以顺手划拨一笔初始余额。 */
export function CreateMemberDialog({
  open,
  onOpenChange,
  ownerQuota,
  quotaPerUnit,
  onCreated
}: Props) {
  const tr = useText();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [amount, setAmount] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    username: string;
    password: string;
    quota: number;
  } | null>(null);

  // 每次打开都是一张空表：上一次填的密码不能留在里面
  useEffect(() => {
    if (!open) return;
    setUsername('');
    setDisplayName('');
    setPassword('');
    setAmount('');
    setSubmitted(false);
    setSaving(false);
    setFailure(null);
    setCreated(null);
  }, [open]);

  const usernameError = memberUsernameError(username);
  const displayNameError = memberDisplayNameError(displayName);
  const passwordError = memberPasswordError(password);
  // 初始余额可以不填；填了就必须是一个合法的金额，并且不超过主账号的余额
  const parsedAmount =
    amount.trim() === '' ? null : dollarsToQuota(amount, quotaPerUnit);
  let amountError: string | null = null;
  if (parsedAmount && !parsedAmount.ok)
    amountError = amountErrorMessage(parsedAmount.reason);
  else if (
    parsedAmount?.ok &&
    ownerQuota !== null &&
    parsedAmount.quota > ownerQuota
  )
    amountError = 'This is more than your available balance.';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    setFailure(null);
    if (usernameError || displayNameError || passwordError || amountError)
      return;
    setSaving(true);
    const quota = parsedAmount?.ok ? parsedAmount.quota : 0;
    const result = await createMember({
      username: username.trim(),
      password,
      display_name: displayName.trim(),
      quota
    });
    setSaving(false);
    if (!result.ok) {
      setFailure(result.message);
      return;
    }
    setCreated({ username: result.data.username, password, quota });
    onCreated();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl p-5 sm:max-w-[500px] sm:p-6">
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CircleCheck
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                />
                {tr('Member created')}
              </DialogTitle>
              <DialogDescription className="leading-relaxed">
                {created.quota > 0
                  ? tr(
                      '{name} can sign in now. {amount} was moved from your balance to theirs.',
                      {
                        name: created.username,
                        amount: formatQuota(created.quota, quotaPerUnit)
                      }
                    )
                  : tr(
                      '{name} can sign in now. Their balance is $0.00 until you allocate some.',
                      { name: created.username }
                    )}
              </DialogDescription>
            </DialogHeader>
            <SignInDetails
              username={created.username}
              password={created.password}
            />
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                className="w-full sm:w-auto"
                onClick={() => onOpenChange(false)}
              >
                {tr('Done')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <DialogHeader>
              <DialogTitle>{tr('Add member')}</DialogTitle>
              <DialogDescription className="leading-relaxed">
                {tr(
                  'Members sign in with the username and password you set here. They use your pricing tier and spend only the balance you allocate to them.'
                )}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="member-username">
                    {tr('Username')} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="member-username"
                    name="member-username"
                    autoComplete="off"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    disabled={saving}
                    aria-invalid={submitted && usernameError ? true : undefined}
                    aria-describedby="member-username-hint"
                  />
                  <p
                    id="member-username-hint"
                    className={
                      submitted && usernameError
                        ? 'text-xs text-destructive'
                        : 'text-xs text-muted-foreground'
                    }
                  >
                    {submitted && usernameError
                      ? tr(usernameError)
                      : tr("Up to 12 characters, no '@' or spaces.")}
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="member-display-name">
                    {tr('Display name')}
                  </Label>
                  <Input
                    id="member-display-name"
                    name="member-display-name"
                    autoComplete="off"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    disabled={saving}
                    aria-invalid={
                      submitted && displayNameError ? true : undefined
                    }
                  />
                  <p
                    className={
                      submitted && displayNameError
                        ? 'text-xs text-destructive'
                        : 'text-xs text-muted-foreground'
                    }
                  >
                    {tr(
                      submitted && displayNameError
                        ? displayNameError
                        : 'Optional. Defaults to the username.'
                    )}
                  </p>
                </div>
              </div>

              <PasswordField
                id="member-password"
                label={tr('Initial password')}
                value={password}
                onChange={setPassword}
                error={submitted ? passwordError : null}
                disabled={saving}
              />

              <div className="space-y-2">
                <Label htmlFor="member-initial-balance">
                  {tr('Initial balance (USD)')}
                </Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
                    $
                  </span>
                  <Input
                    id="member-initial-balance"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    className="pl-7 tabular-nums"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    disabled={saving}
                    aria-invalid={submitted && amountError ? true : undefined}
                  />
                </div>
                <p
                  className={
                    submitted && amountError
                      ? 'text-xs text-destructive'
                      : 'text-xs text-muted-foreground'
                  }
                >
                  {submitted && amountError
                    ? tr(amountError)
                    : ownerQuota === null
                    ? tr('Optional. Moved from your balance to the member.')
                    : tr(
                        'Optional. Moved from your balance to the member. You have {amount} available.',
                        { amount: formatQuota(ownerQuota, quotaPerUnit) }
                      )}
                </p>
              </div>

              {failure && (
                <Alert variant="destructive" className="rounded-xl">
                  <AlertDescription>{tr(failure)}</AlertDescription>
                </Alert>
              )}
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                {tr('Cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {tr(saving ? 'Creating...' : 'Create member')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
