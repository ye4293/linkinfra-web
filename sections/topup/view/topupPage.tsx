import Link from 'next/link';
import { ReceiptText, Wallet, Layers3 } from 'lucide-react';
import { LocaleText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import BillingPage from '../billing-page';
import TopupForm from '../topup-form';
import PaymentSection from '../payment-section';
import PaymentSuccessIndicator from '../payment-success-indicator';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD'
});

export default function TopupPage({ paid }: { paid?: string }) {
  return (
    <BillingPage
      title="Top up"
      action={
        <Button
          asChild
          variant="outline"
          className="gap-2 rounded-lg bg-card px-3"
        >
          <Link href="/dashboard/orders">
            <ReceiptText className="size-4" aria-hidden />
            <LocaleText>Orders &amp; receipts</LocaleText>
          </Link>
        </Button>
      }
    >
      {async ({ user, admin, quotaPerUnit, read }) => {
        const formatBalance = (quota: number) =>
          usd.format((quota ?? 0) / quotaPerUnit);
        const stats = admin
          ? await read<{ recharge_amount?: number }>('/api/dashboard/stats')
          : null;
        return (
          <>
            {paid === '1' && <PaymentSuccessIndicator />}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(300px,1fr)] xl:gap-6">
              <Card className="flex min-w-0 flex-col overflow-hidden rounded-2xl shadow-sm lg:col-start-2">
                <div className="relative isolate flex flex-1 flex-col justify-center overflow-hidden bg-gradient-to-br from-primary/5 to-primary/[0.14] p-5 sm:p-7">
                  <Layers3
                    aria-hidden
                    className="absolute -right-4 -top-5 -z-10 size-44 -rotate-12 text-primary/10"
                    strokeWidth={1.2}
                  />
                  <h2 className="flex items-center gap-2 text-sm font-medium">
                    <Wallet className="size-[18px] text-primary" aria-hidden />
                    <LocaleText>Current balance</LocaleText>
                  </h2>
                  <p className="mt-3 break-words text-3xl font-semibold tabular-nums tracking-tight xl:text-4xl">
                    {formatBalance(user.quota)}
                  </p>
                </div>
                <dl className="space-y-3 p-5 text-sm sm:px-7 sm:py-6">
                  <div className="flex flex-wrap justify-between gap-1">
                    <dt className="text-muted-foreground">
                      <LocaleText>Cumulative top-ups</LocaleText>
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {formatBalance(user.topup_quota)}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-1">
                    <dt className="text-muted-foreground">
                      <LocaleText>Cumulative bonus</LocaleText>
                    </dt>
                    <dd className="font-medium tabular-nums">
                      {formatBalance(user.gift_quota)}
                    </dd>
                  </div>
                  {admin && (
                    <div className="flex flex-wrap justify-between gap-1">
                      <dt className="text-muted-foreground">
                        <LocaleText>Recharge · 24h</LocaleText>
                      </dt>
                      <dd className="font-medium tabular-nums">
                        {stats ? usd.format(stats.recharge_amount ?? 0) : '—'}
                      </dd>
                    </div>
                  )}
                </dl>
              </Card>
              <PaymentSection />
              <TopupForm />
            </div>
          </>
        );
      }}
    </BillingPage>
  );
}
