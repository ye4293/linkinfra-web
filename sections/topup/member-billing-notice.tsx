'use client';

import Link from 'next/link';
import { Wallet } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { renderQuota } from '@/utils/render';

/**
 * 成员账号（子用户）打开充值页时看到的内容。
 * 成员的余额只来自主账号的划拨：不能充值、不能用兑换码、没有邀请返现，后端对这些接口返回 403。
 */
export default function MemberBillingNotice({ quota }: { quota: number }) {
  const tr = useText();
  return (
    <div className="space-y-4">
      <Card className="border-none bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md">
        <CardContent className="flex items-center gap-4 p-6">
          <div className="rounded-full bg-white/20 p-3">
            <Wallet className="h-7 w-7 text-white" />
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-sm font-medium text-blue-100">
              {tr('Current balance')}
            </p>
            <h2 className="truncate text-2xl font-bold tracking-tight">
              {renderQuota(quota)}
            </h2>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-3 p-6">
          <h2 className="text-lg font-semibold">
            {tr('Your balance is allocated by your team owner')}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {tr(
              'This is a team member account. Top-ups, redemption codes and referral rewards are not available here. Ask the owner of your team to allocate more balance when you need it.'
            )}
          </p>
          <Button asChild variant="outline">
            <Link href="/dashboard">{tr('Back to console')}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
