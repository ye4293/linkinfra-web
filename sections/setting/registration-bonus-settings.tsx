'use client';

import { useEffect, useState } from 'react';
import { Gift, Loader2, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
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
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  RegistrationBonus,
  bonusAmountInput,
  parseBonusAmount,
  readRegistrationBonus,
  saveRegistrationBonus
} from '@/lib/registration-bonus';
import { formatQuota } from '@/lib/team';

// 保存的结果没有回来、读了一遍也确认不了时的提示。写的是一个绝对值，所以再保存一次没有副作用。
const UNCERTAIN_SAVE =
  'The result did not come back, so the change may or may not have been saved. Saving again is safe.';
// 库里的值后端不会当成一个正常的金额来用（不是整数的写法，或者是负数）。
const INVALID_SAVED_VALUE =
  'The saved value is not a valid amount. Set an amount to replace it.';

/**
 * 注册赠送金额：新账号创建时赠送的余额（后端的 QuotaForNewUser 选项）。
 * 卡片显示当前的金额，修改在弹窗里做：按美元输入，保存时换算成额度单位。
 *
 * 后端的每个实例隔一段时间才从库里同步选项，所以读到的金额可能是旧的。两处做法由此而来：
 * 保存成功之后不重新读取；金额和读到的一样时也照样可以保存。
 */
export function RegistrationBonusSettings() {
  const tr = useText();
  const [bonus, setBonus] = useState<RegistrationBonus | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // 上一次保存的结果不明，之后也没有确认：卡片上的金额这时不一定是库里的
  const [unconfirmed, setUnconfirmed] = useState(false);

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  // 英文文案，同时是 interface-zh.json 的 key；后端给的原因原样显示
  const [failure, setFailure] = useState<string | null>(null);

  // 进入页面和点 Retry 时读取。这两个时候弹窗都开不了，所以不会和保存同时进行。
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    readRegistrationBonus(controller.signal).then((result) => {
      if (!active) return;
      if (result.ok) setBonus(result.data);
      setFailed(!result.ok);
      setLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  const openEditor = () => {
    if (!bonus) return;
    setAmount(bonusAmountInput(bonus.quota, bonus.quotaPerUnit));
    setSubmitted(false);
    setFailure(null);
    setOpen(true);
  };

  const parsed = bonus ? parseBonusAmount(amount, bonus.quotaPerUnit) : null;
  const unchanged =
    !!bonus && !!parsed && parsed.ok && parsed.quota === bonus.quota;
  // 点了保存才报错：输到一半（比如 "0."）时不提示
  const amountError = submitted && parsed && !parsed.ok ? parsed.message : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!bonus || !parsed || saving) return;
    setSubmitted(true);
    setFailure(null);
    if (!parsed.ok) return;
    const quota = parsed.quota;
    let current = bonus;
    let refusal: string | null = null;
    let saved = false;
    setSaving(true);
    try {
      const result = await saveRegistrationBonus(quota);
      if (result.ok) {
        saved = true;
      } else if (!result.uncertain) {
        refusal = result.message;
      } else {
        // 结果没有回来，可能已经存上了：读一遍现在的值。
        const read = await readRegistrationBonus();
        if (read.ok) {
          current = read.data;
          // 后端先写库、再改它内存里的值。读到的正是刚提交的数、又和提交之前不一样，
          // 说明这次已经存上了。和提交之前一样时什么也说明不了：可能没有存上，
          // 也可能读到的是一个还没有同步的实例。
          saved = read.data.quota === quota && bonus.quota !== quota;
        }
      }
    } finally {
      setSaving(false);
    }
    if (!saved) {
      // 读到了别的值就照实显示
      setBonus(current);
      if (refusal === null) setUnconfirmed(true);
      setFailure(refusal ?? UNCERTAIN_SAVE);
      return;
    }
    // 不重新读取：别的后端实例要等下一次同步才拿到新值，这时读到的可能还是旧的。
    setUnconfirmed(false);
    setBonus({ ...current, quota });
    setOpen(false);
    toast.success(
      quota > 0
        ? tr('Registration bonus set to {amount}.', {
            amount: formatQuota(quota, current.quotaPerUnit)
          })
        : tr('Registration bonus turned off.')
    );
  };

  return (
    <Card id="registration-bonus">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <Gift className="h-5 w-5" />
            {tr('Registration bonus')}
          </CardTitle>
          <CardDescription>
            {tr('Balance given to every new account when it is created.')}
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={openEditor}
          disabled={!bonus || loading || failed}
        >
          <Pencil className="mr-2 h-4 w-4" />
          {tr('Change amount')}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {failed ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 text-sm text-destructive"
          >
            {tr('Unable to load the registration bonus.')}
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => setAttempt((value) => value + 1)}
            >
              {tr('Retry')}
            </Button>
          </div>
        ) : !bonus ? (
          <p className="text-sm text-muted-foreground">{tr('Loading…')}</p>
        ) : bonus.quota === null ? (
          <p role="alert" className="text-sm text-destructive">
            {tr(INVALID_SAVED_VALUE)}
          </p>
        ) : bonus.quota === 0 ? (
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span
              data-testid="registration-bonus-amount"
              className="text-2xl font-semibold"
            >
              {tr('Off')}
            </span>
            <span className="text-sm text-muted-foreground">
              {tr('New accounts start with no bonus balance.')}
            </span>
          </p>
        ) : (
          <>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span
                data-testid="registration-bonus-amount"
                className="text-2xl font-semibold tabular-nums"
              >
                {formatQuota(bonus.quota, bonus.quotaPerUnit)}
              </span>
              <span className="text-sm text-muted-foreground">
                {tr('per new account')}
              </span>
            </p>
            {/* 负数后端会照着发：金额照实显示，同时提示改掉 */}
            {bonus.quota < 0 && (
              <p role="alert" className="text-sm text-destructive">
                {tr(INVALID_SAVED_VALUE)}
              </p>
            )}
          </>
        )}
        {unconfirmed && (
          <p
            role="alert"
            data-testid="registration-bonus-unconfirmed"
            className="text-sm text-destructive"
          >
            {tr(
              'The last change could not be confirmed. It may still have been saved, so check this page again in a few minutes.'
            )}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {tr(
            'Applies to accounts created from now on. Existing accounts and team member accounts are not affected.'
          )}{' '}
          {tr('A change can take a few minutes to reach every server.')}
        </p>
      </CardContent>

      {bonus && (
        <Dialog
          open={open}
          onOpenChange={(next) => !next && !saving && setOpen(false)}
        >
          <DialogContent className="sm:max-w-[440px]">
            <form onSubmit={submit} noValidate>
              <DialogHeader>
                <DialogTitle>{tr('Registration bonus')}</DialogTitle>
                <DialogDescription>
                  {tr(
                    'Set the balance every new account receives when it is created. Enter 0 to turn it off.'
                  )}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="registration-bonus-amount">
                    {tr('Amount (USD)')}
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                      $
                    </span>
                    <Input
                      id="registration-bonus-amount"
                      inputMode="decimal"
                      autoComplete="off"
                      autoFocus
                      placeholder="0.00"
                      className="pl-7"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      disabled={saving}
                      aria-invalid={amountError ? true : undefined}
                    />
                  </div>
                  {amountError ? (
                    <p className="text-xs text-destructive">
                      {tr(amountError)}
                    </p>
                  ) : (
                    parsed?.ok && (
                      <p
                        data-testid="registration-bonus-preview"
                        className="text-xs text-muted-foreground"
                      >
                        {unchanged
                          ? tr('This is the current amount.')
                          : parsed.quota > 0
                          ? tr('Each new account will receive {amount}.', {
                              amount: formatQuota(
                                parsed.quota,
                                bonus.quotaPerUnit
                              )
                            })
                          : tr('New accounts will not receive a bonus.')}
                      </p>
                    )
                  )}
                </div>

                {failure && (
                  <Alert variant="destructive">
                    <AlertDescription>{tr(failure)}</AlertDescription>
                  </Alert>
                )}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                  disabled={saving}
                >
                  {tr('Cancel')}
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {tr('Save')}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}
