'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
  TeamMember,
  amountErrorMessage,
  dollarsToQuota,
  formatQuota
} from '@/lib/team';
import { cn } from '@/lib/utils';
import { QuotaMoveResult, moveMemberQuota, ownBalance } from '../api';

interface Props {
  /** allocate：主账号 → 成员；reclaim：成员 → 主账号。 */
  mode: 'allocate' | 'reclaim';
  /** 为 null 时弹窗关闭。 */
  member: TeamMember | null;
  onClose: () => void;
  /** 主账号当前的余额（额度单位）；还没读到时是 null。 */
  ownerQuota: number | null;
  quotaPerUnit: number;
  onDone: (result: QuotaMoveResult) => void;
  /** 这次请求可能已经生效、只是不知道结果时调用：页面重新读主账号的余额。 */
  onUncertain: () => void;
}

/** 结果不明之后读主账号余额最多等多久。 */
const BALANCE_READ_TIMEOUT_MS = 15000;

/** 向成员划拨余额，或者从成员收回余额。金额按美元输入，提交时换算成额度单位。 */
export function QuotaDialog({
  mode,
  member,
  onClose,
  ownerQuota,
  quotaPerUnit,
  onDone,
  onUncertain
}: Props) {
  const tr = useText();
  const [amount, setAmount] = useState('');
  const [all, setAll] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  // text 是英文文案（同时是 interface-zh.json 的 key），values 填进其中的 {占位符}
  const [failure, setFailure] = useState<{
    text: string;
    values?: Record<string, string | number>;
  } | null>(null);

  const memberId = member?.id;
  useEffect(() => {
    setAmount('');
    setAll(false);
    setSubmitted(false);
    setSaving(false);
    setFailure(null);
  }, [memberId, mode]);

  if (!member) return null;

  const allocating = mode === 'allocate';
  const parsed = dollarsToQuota(amount, quotaPerUnit);
  let amountError: string | null = null;
  if (!all) {
    if (!parsed.ok) amountError = amountErrorMessage(parsed.reason);
    else if (allocating && ownerQuota !== null && parsed.quota > ownerQuota)
      amountError = 'This is more than your available balance.';
    else if (!allocating && parsed.quota > member.quota)
      amountError = "This is more than the member's balance.";
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    setFailure(null);
    if (amountError) return;
    setSaving(true);
    const result = await moveMemberQuota({
      id: member.id,
      action: mode,
      quota: !all && parsed.ok ? parsed.quota : 0,
      // “全部”只用于收回；划拨时不传
      ...(allocating ? {} : { all })
    });
    if (!result.ok) {
      if (result.uncertain) {
        // 这一次可能已经搬过了。清空输入框（不让同一个数原样再提交一次），把主账号现在的余额
        // 读出来写进提示里，页面重新读成员列表，由主账号核对之后再决定。
        //
        // 提示先出来，按钮保持禁用（saving 还是 true，弹窗也关不掉），再去读余额：读余额可能很慢，
        // 这期间不能让同一笔再提交一次，也不能让弹窗被关掉而看不到提示。
        setSubmitted(false);
        setAmount('');
        setAll(false);
        setFailure({
          text: 'The request may or may not have been applied: its result did not come back. Checking your balance…'
        });
        onUncertain();
        const balance = await Promise.race([
          ownBalance(),
          // 读余额最多等这么久：一直等不到的话，给出“刷新页面再核对”的那一句
          new Promise<{ ok: false }>((resolve) =>
            setTimeout(() => resolve({ ok: false }), BALANCE_READ_TIMEOUT_MS)
          )
        ]);
        setFailure(
          balance.ok
            ? {
                text: 'The request may or may not have been applied: its result did not come back. Your balance now shows {amount}. Check the member list before trying again.',
                values: { amount: formatQuota(balance.data, quotaPerUnit) }
              }
            : {
                text: 'The request may or may not have been applied: its result did not come back. Reload this page and check the member list before trying again.'
              }
        );
        setSaving(false);
        return;
      }
      setSaving(false);
      setFailure({ text: result.message });
      return;
    }
    setSaving(false);
    toast.success(
      tr(
        allocating
          ? '{amount} allocated to {name}.'
          : '{amount} reclaimed from {name}.',
        {
          amount: formatQuota(result.data.quota, quotaPerUnit),
          name: member.username
        }
      )
    );
    onDone(result.data);
    onClose();
  };

  const ownerBalanceText =
    ownerQuota === null ? '-' : formatQuota(ownerQuota, quotaPerUnit);
  const memberBalanceText = formatQuota(member.quota, quotaPerUnit);
  const FlowIcon = allocating ? ArrowRight : ArrowLeft;

  return (
    <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl p-5 sm:max-w-[450px] sm:p-6">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>
              {tr(allocating ? 'Allocate balance' : 'Reclaim balance')}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {tr(
                allocating
                  ? 'Move balance from your account to {name}.'
                  : 'Move balance from {name} back to your account.',
                { name: member.username }
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="relative grid grid-cols-2 gap-3 text-sm">
              <div
                className={cn(
                  'min-w-0 rounded-xl border p-3.5 transition-colors',
                  !allocating
                    ? 'border-primary/30 bg-primary/[0.04]'
                    : 'border-border/80 bg-muted/25'
                )}
              >
                <dt className="truncate text-xs text-muted-foreground">
                  {tr('Your balance')}
                </dt>
                <dd
                  className={cn(
                    'mt-1 truncate text-base font-semibold tabular-nums',
                    ownerQuota !== null && ownerQuota < 0
                      ? 'text-destructive'
                      : 'text-foreground'
                  )}
                  title={ownerBalanceText}
                >
                  {ownerBalanceText}
                </dd>
              </div>

              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm"
              >
                <FlowIcon className="h-3.5 w-3.5 text-primary" />
              </span>

              <div
                className={cn(
                  'min-w-0 rounded-xl border p-3.5 transition-colors',
                  allocating
                    ? 'border-primary/30 bg-primary/[0.04]'
                    : 'border-border/80 bg-muted/25'
                )}
              >
                <dt className="truncate text-xs text-muted-foreground">
                  {tr("Member's balance")}
                </dt>
                <dd
                  className={cn(
                    'mt-1 truncate text-base font-semibold tabular-nums',
                    member.quota < 0 ? 'text-destructive' : 'text-foreground'
                  )}
                  title={memberBalanceText}
                >
                  {memberBalanceText}
                </dd>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="quota-amount">{tr('Amount (USD)')}</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
                  $
                </span>
                <Input
                  id="quota-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  placeholder="0.00"
                  className="pl-7 tabular-nums"
                  value={all ? '' : amount}
                  onChange={(event) => setAmount(event.target.value)}
                  disabled={saving || all}
                  aria-invalid={submitted && amountError ? true : undefined}
                />
              </div>
              {submitted && amountError && (
                <p className="text-xs text-destructive">{tr(amountError)}</p>
              )}
            </div>

            {!allocating && (
              <div
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-3.5 transition-colors',
                  all
                    ? 'border-primary/35 bg-primary/[0.05]'
                    : 'border-border/80 bg-muted/25'
                )}
              >
                <Checkbox
                  id="quota-all"
                  checked={all}
                  onCheckedChange={(value) => setAll(value === true)}
                  disabled={saving}
                  className="mt-0.5"
                />
                <div className="space-y-1">
                  <Label
                    htmlFor="quota-all"
                    className="cursor-pointer font-medium"
                  >
                    {tr('Reclaim the entire balance')}
                  </Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {tr(
                      'Takes whatever balance the member has at the moment you confirm.'
                    )}
                  </p>
                </div>
              </div>
            )}

            {!allocating && (
              <p className="rounded-lg bg-muted/45 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                {tr(
                  'Requests the member already has in progress are still charged. If that leaves their balance below zero, the difference is charged to your balance.'
                )}
              </p>
            )}

            {failure && (
              <Alert variant="destructive" className="rounded-xl">
                <AlertDescription>
                  {tr(failure.text, failure.values)}
                </AlertDescription>
              </Alert>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              {tr('Cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tr(allocating ? 'Allocate' : 'Reclaim')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
