'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { Copy, Gift, Link2, Users, UserCheck, Percent } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { useText } from '@/components/locale-text';
import { useSystemConfig } from '@/hooks/use-system-config';
import { formatQuota } from '@/lib/team';

export type ReferralStats = {
  aff_code?: string;
  invitee_count: number;
  paid_invitee_count: number;
  total_commission: number;
  commission_rate: number;
};

export type RewardHistory = {
  total: number;
  list: {
    created_at: number;
    invitee_username: string;
    rate: number;
    commission_quota: number;
    status: number;
    reversed_quota: number;
  }[];
};

const historyLabels = [
  'Date',
  'Invited user',
  'Rate',
  'Reward',
  'Reversed amount',
  'Status'
];

const percent = new Intl.NumberFormat('en-US', {
  style: 'percent',
  maximumFractionDigits: 2
});

export default function InviteCard({
  affCode,
  quotaPerUnit,
  stats,
  history,
  page,
  pageSize
}: {
  affCode?: string;
  quotaPerUnit: number;
  stats: ReferralStats | null;
  history: RewardHistory | null;
  page: number;
  pageSize: number;
}) {
  const tr = useText();
  const { frontendServerAddress } = useSystemConfig();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // 邀请链接必须落到前端的登录页。前后端分域部署时不能使用 API 地址。
  const baseUrl = (
    frontendServerAddress || (mounted ? window.location.origin : '')
  ).replace(/\/+$/, '');
  const referralLink =
    baseUrl && affCode
      ? `${baseUrl}/sign-in?aff=${encodeURIComponent(affCode)}`
      : '';
  const totalPages = Math.max(1, Math.ceil((history?.total || 0) / pageSize));

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(referralLink);
      toast.success(tr('Referral link copied.'));
    } catch {
      toast.error(tr('Could not copy. Select and copy the link manually.'));
    }
  }

  const metrics = [
    {
      title: 'Total rewards',
      value: stats && formatQuota(stats.total_commission, quotaPerUnit),
      Icon: Gift
    },
    { title: 'Invited users', value: stats?.invitee_count, Icon: Users },
    {
      title: 'Users who topped up',
      value: stats?.paid_invitee_count,
      Icon: UserCheck
    },
    {
      title: 'Current reward rate',
      value: stats && percent.format(stats.commission_rate),
      Icon: Percent
    }
  ];

  return (
    <>
      <Card className="overflow-hidden rounded-2xl shadow-sm">
        <div className="grid items-center gap-5 bg-gradient-to-br from-primary/5 to-primary/10 p-5 sm:p-7 xl:grid-cols-[2fr_3fr]">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Link2 className="size-5 text-primary" aria-hidden />
              {tr('Referral link')}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              {tr(
                'Share your link with friends. Rewards from eligible top-ups go directly to your balance.'
              )}
            </p>
          </div>
          {affCode ? (
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2">
              <Input
                value={referralLink}
                readOnly
                onFocus={(event) => event.target.select()}
                aria-label={tr('Referral link')}
                className="h-10 rounded-lg bg-card"
              />
              <Button
                onClick={handleCopy}
                className="h-10 gap-2 rounded-lg px-3"
                disabled={!referralLink}
              >
                <Copy className="size-4" aria-hidden />
                {tr('Copy')}
              </Button>
            </div>
          ) : (
            <p role="alert" className="text-sm text-muted-foreground">
              {tr('Referral link unavailable.')}
            </p>
          )}
        </div>
        {stats ? (
          <dl className="grid grid-cols-2 gap-6 p-5 sm:p-7 lg:grid-cols-4">
            {metrics.map(({ title, value, Icon }) => (
              <div key={title} className="min-w-0">
                <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {tr(title)}
                </dt>
                <dd className="mt-2 break-words text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p role="alert" className="p-5 text-sm text-muted-foreground">
            {tr('Referral statistics unavailable.')}
          </p>
        )}
      </Card>
      <Card className="min-w-0 overflow-hidden rounded-2xl shadow-sm">
        <h2 className="border-b px-5 py-5 text-lg font-semibold tracking-tight sm:px-7">
          {tr('Reward history')}
        </h2>
        {!history ? (
          <p
            className="p-8 text-center text-sm text-muted-foreground"
            role="alert"
          >
            {tr('Reward history unavailable.')}
          </p>
        ) : history.list.length ? (
          <Table className="whitespace-nowrap max-lg:block max-lg:[&_tbody]:block lg:[&_td]:px-5 lg:[&_td]:py-4 [&_th]:px-5">
            <TableHeader className="bg-muted/40 max-lg:sr-only">
              <TableRow>
                {historyLabels.map((title) => (
                  <TableHead key={title}>{tr(title)}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.list.map((record, index) => {
                const values = [
                  // 首次渲染时还不知道浏览器时区，挂载后再显示本地时间。
                  mounted
                    ? format(
                        new Date(record.created_at * 1000),
                        'yyyy-MM-dd HH:mm'
                      )
                    : '—',
                  record.invitee_username,
                  percent.format(record.rate),
                  formatQuota(record.commission_quota, quotaPerUnit),
                  formatQuota(record.reversed_quota, quotaPerUnit),
                  tr(
                    record.status === 2
                      ? 'Reversed'
                      : record.reversed_quota > 0
                      ? 'Partially reversed'
                      : 'Credited'
                  )
                ];
                return (
                  <TableRow
                    key={index}
                    className="max-lg:grid max-lg:grid-cols-2 max-lg:gap-3 max-lg:p-5"
                  >
                    {values.map((value, i) => (
                      <TableCell
                        key={historyLabels[i]}
                        className="tabular-nums max-lg:whitespace-normal max-lg:break-words max-lg:p-0"
                      >
                        <span
                          className="mb-1 block text-xs text-muted-foreground lg:hidden"
                          aria-hidden
                        >
                          {tr(historyLabels[i])}
                        </span>
                        {value}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-sm text-muted-foreground">
            <Gift className="size-7 text-muted-foreground/60" aria-hidden />
            {tr(page === 1 ? 'No rewards yet.' : 'No rewards on this page.')}
          </div>
        )}
        {history && (page > 1 || totalPages > 1) && (
          <div className="flex items-center justify-end gap-3 border-t p-4 text-sm">
            {page > 1 && (
              <Button variant="outline" size="sm" asChild>
                <Link
                  href={`/dashboard/referrals?page=${Math.min(
                    page - 1,
                    totalPages
                  )}`}
                >
                  {tr('Previous')}
                </Link>
              </Button>
            )}
            {page <= totalPages && (
              <span>
                {page} / {totalPages}
              </span>
            )}
            {page < totalPages && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/dashboard/referrals?page=${page + 1}`}>
                  {tr('Next')}
                </Link>
              </Button>
            )}
          </div>
        )}
      </Card>
    </>
  );
}
