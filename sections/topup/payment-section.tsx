'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import {
  ArrowRight,
  Check,
  CreditCard,
  Loader2,
  LockKeyhole
} from 'lucide-react';
import { useText } from '@/components/locale-text';
import { cn } from '@/lib/utils';

const FIXED_AMOUNTS = [10, 20, 50, 100, 200, 500];

const extractApiErrorMessage = (result: any, fallback: string) => {
  if (typeof result?.message === 'string' && result.message) {
    return result.message;
  }
  if (typeof result?.details === 'string' && result.details) {
    return result.details;
  }
  if (typeof result?.error === 'string' && result.error) {
    return result.error;
  }
  if (typeof result?.error?.message === 'string' && result.error.message) {
    return result.error.message;
  }
  if (
    typeof result?.error?.error?.message === 'string' &&
    result.error.error.message
  ) {
    return result.error.error.message;
  }
  return fallback;
};

export default function PaymentSection() {
  const tr = useText();
  const [selected, setSelected] = useState<number | null>(null);
  const [custom, setCustom] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Stripe 按整美元创建订单，最低充值额由服务端配置。
  const amount = selected ?? Number(custom);
  const valid =
    (selected !== null || /^[0-9]+$/.test(custom)) &&
    Number.isInteger(amount) &&
    amount > 0 &&
    amount <= 10000;

  const handlePay = async () => {
    if (!valid || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/user/stripe/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          amount,
          payment_method: 'stripe',
          success_url: `${window.location.origin}/dashboard/topup?paid=1`,
          cancel_url: `${window.location.origin}/dashboard/topup`
        })
      });
      const result = await res.json().catch(() => null);
      if (res.ok && result?.success && result.data?.pay_link) {
        const checkout = window.open(result.data.pay_link, '_blank');
        if (checkout) checkout.opener = null;
        else window.location.assign(result.data.pay_link);
      } else {
        toast.error(
          tr(extractApiErrorMessage(result, 'Failed to create Stripe order.'))
        );
      }
    } catch {
      toast.error(tr('Failed to create Stripe order.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="min-w-0 rounded-2xl p-5 shadow-sm sm:p-7 lg:col-start-1 lg:row-span-2 lg:row-start-1">
      <form
        className="flex h-full flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void handlePay();
        }}
      >
        <fieldset disabled={isSubmitting} className="min-w-0">
          <legend className="mb-4 text-lg font-semibold tracking-tight">
            {tr('Top-up amount')}
          </legend>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            {FIXED_AMOUNTS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={selected === value}
                className={cn(
                  'relative h-14 rounded-xl border text-base font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:h-16 sm:text-lg',
                  selected === value
                    ? 'border-primary bg-primary/5 text-primary ring-1 ring-inset ring-primary'
                    : 'hover:border-primary/50 hover:bg-primary/5'
                )}
                onClick={() => {
                  setSelected(value);
                  setCustom('');
                }}
              >
                ${value}
                {selected === value && (
                  <Check
                    aria-hidden
                    className="absolute right-1 top-1 size-3.5 sm:right-2 sm:top-2"
                  />
                )}
              </button>
            ))}
          </div>
          <Label htmlFor="custom-amount" className="mb-2 mt-5 block">
            {tr('Custom amount')}
          </Label>
          <div className="relative">
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-muted-foreground"
            >
              $
            </span>
            <Input
              id="custom-amount"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={tr('Enter amount')}
              value={custom}
              onChange={(e) => {
                setSelected(null);
                setCustom(e.target.value);
              }}
              aria-invalid={!!custom && !valid}
              aria-describedby={custom && !valid ? 'amount-error' : undefined}
              className="h-11 rounded-lg pl-8 pr-14 shadow-none"
            />
            <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-xs font-medium text-muted-foreground">
              USD
            </span>
          </div>
          {custom && !valid && (
            <p
              className="mt-2 text-sm text-destructive"
              id="amount-error"
              role="alert"
            >
              {tr('Enter a whole dollar amount from $1 to $10,000.')}
            </p>
          )}
        </fieldset>

        <div className="mt-auto space-y-5 border-t pt-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-medium">
                <CreditCard
                  className="size-[18px] text-muted-foreground"
                  aria-hidden
                />{' '}
                Stripe
              </h2>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <LockKeyhole className="size-3.5" aria-hidden />
                {tr('Secure checkout')}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {tr(
                'Stripe deducts a processing fee from your payment. The remaining amount goes to your balance.'
              )}
            </p>
          </div>
          <Button
            type="submit"
            className="h-11 w-full gap-2 rounded-lg"
            disabled={!valid || isSubmitting}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {tr('Processing...')}
              </>
            ) : (
              <>
                {valid
                  ? tr('Pay ${amount} with Stripe', {
                      amount: amount.toLocaleString('en-US')
                    })
                  : tr('Pay with Stripe')}
                <ArrowRight aria-hidden className="size-4" />
              </>
            )}
          </Button>
        </div>
      </form>
    </Card>
  );
}
