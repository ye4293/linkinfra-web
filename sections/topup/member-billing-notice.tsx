'use client';

import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Wallet } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatQuota } from '@/lib/team';

/**
 * 成员账号（子用户）打开充值页时看到的内容。
 * 成员的余额只来自主账号的划拨：不能充值、不能用兑换码、没有邀请返现，后端对这些接口返回 403。
 */
export default function MemberBillingNotice({
  quota,
  quotaPerUnit
}: {
  quota: number;
  quotaPerUnit: number;
}) {
  const tr = useText();
  const formatted = formatQuota(quota, quotaPerUnit);

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card className="overflow-hidden rounded-2xl border-border/80 shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-primary/70 via-sky-500/40 to-transparent" />
        <CardContent className="flex items-center gap-4 p-5 sm:p-6">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-inset ring-primary/20">
            <Wallet className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground sm:text-sm">
              {tr('Current balance')}
            </p>
            <h2
              className={cn(
                'mt-0.5 truncate text-2xl font-bold tabular-nums tracking-tight sm:text-3xl',
                quota < 0 ? 'text-destructive' : 'text-foreground'
              )}
              title={formatted}
            >
              {formatted}
            </h2>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-border/80 shadow-sm">
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
                {tr('Your balance is allocated by your team owner')}
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {tr(
                  'This is a team member account. Top-ups, redemption codes and referral rewards are not available here. Ask the owner of your team to allocate more balance when you need it.'
                )}
              </p>
            </div>
          </div>
          <div>
            <Button asChild variant="outline" className="gap-2 rounded-lg">
              <Link href="/dashboard">
                <ArrowLeft className="h-4 w-4" />
                {tr('Back to console')}
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
