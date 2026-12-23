import type { ReactNode } from 'react';
import { serverAuth } from '@/auth';
import { consoleHeaders } from '@/app/lib/console-security';
import { LocaleText } from '@/components/locale-text';
import { cn } from '@/lib/utils';
import { isMemberAccount, parseQuotaPerUnit, toParentId } from '@/lib/team';
import MemberBillingNotice from './member-billing-notice';

type BillingAccount = {
  parent_id?: number;
  quota: number;
  topup_quota: number;
  gift_quota: number;
  aff_code?: string;
};

type BillingContext = {
  user: BillingAccount;
  admin: boolean;
  quotaPerUnit: number;
  read: <T>(path: string) => Promise<T | null>;
};

// 和根布局共用公开配置缓存，余额和返现使用同一个换算比例。
async function readQuotaPerUnit() {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/status`,
      {
        next: { revalidate: 60 }
      }
    );
    if (res.ok) {
      const result = await res.json();
      return parseQuotaPerUnit(result?.data?.quota_per_unit);
    }
  } catch {
    // 兼容暂时读不到配置的情况，沿用控制台默认比例。
  }
  return parseQuotaPerUnit(null);
}

// 财务页面共用主账号检查。通过后才读取订单、返现等数据，避免成员直接访问时发起请求。
export default async function BillingPage({
  title,
  action,
  children,
  wide = false
}: {
  title: string;
  action?: ReactNode;
  children: (context: BillingContext) => JSX.Element | Promise<JSX.Element>;
  wide?: boolean;
}) {
  const session = await serverAuth();
  const headers = consoleHeaders(session);
  async function read<T>(path: string): Promise<T | null> {
    try {
      const res = await fetch(process.env.NEXT_PUBLIC_API_BASE_URL + path, {
        cache: 'no-store',
        headers,
        redirect: 'error'
      });
      if (!res.ok) return null;
      const result = await res.json();
      return result?.success ? result.data ?? null : null;
    } catch {
      return null;
    }
  }

  const [user, quotaPerUnit] = await Promise.all([
    read<BillingAccount>('/api/user/self'),
    readQuotaPerUnit()
  ]);
  const member = isMemberAccount(session?.user?.parentId, {
    parent_id: toParentId(user?.parent_id)
  });
  const admin = [10, 100].includes(Number(session?.user?.role));

  return (
    <div className="min-h-full bg-muted/20 px-4 py-6 sm:px-6 lg:px-9 lg:py-9 xl:px-12">
      <div
        className={cn(
          'mx-auto w-full space-y-6',
          wide ? 'max-w-[1440px]' : 'max-w-6xl'
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            <LocaleText>{title}</LocaleText>
          </h1>
          {user && !member && action}
        </div>
        {!user ? (
          <p role="alert" className="text-sm text-destructive">
            <LocaleText>
              Could not load billing details. Refresh the page to try again.
            </LocaleText>
          </p>
        ) : member ? (
          <MemberBillingNotice quota={user.quota} quotaPerUnit={quotaPerUnit} />
        ) : (
          await children({ user, admin, quotaPerUnit, read })
        )}
      </div>
    </div>
  );
}
