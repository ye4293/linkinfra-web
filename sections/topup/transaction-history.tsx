'use client';

import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { useText } from '@/components/locale-text';
import { cn } from '@/lib/utils';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { format } from 'date-fns';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  ReceiptText,
  ArrowUpRight,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface TopUpRecord {
  id: number;
  user_id: number;
  amount: number;
  money: number;
  trade_no: string;
  payment_method: string;
  /** Stripe uses the currency from the Checkout callback (supports USD/CNY etc.) */
  currency?: string;
  /** Extended JSON: manual_complete structure on admin completion, usually empty on payment callback */
  other?: string;
  create_time: number;
  complete_time: number;
  status: string;
  /** Stripe 收据链接，支付回调写入（charge.receipt_url） */
  receipt_url?: string;
}

const PAGE_SIZE = 10;

const statusConfig: Record<string, { label: string; color: string }> = {
  success: {
    label: 'Paid',
    color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
  },
  pending: {
    label: 'Pending',
    color: 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
  },
  failed: { label: 'Failed', color: 'bg-destructive/10 text-destructive' },
  expired: { label: 'Expired', color: 'bg-muted text-muted-foreground' },
  refunded: {
    label: 'Refunded',
    color: 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
  }
};

/** Currency badge — uses the currency from the API response; may be empty before Stripe payment completes */
function currencyBadge(record: TopUpRecord): string {
  const c = (record.currency || '').trim().toUpperCase();
  if (c) return c;
  if ((record.payment_method || '').toLowerCase() === 'stripe') {
    return '—';
  }
  return 'CNY';
}

function formatCreditedAmount(record: TopUpRecord): string {
  // Stripe 下单时 money 是预计金额，回调后才是扣费后实际入账的金额。
  if (record.status !== 'success' && record.status !== 'refunded') return '—';
  const c = (record.currency || '').trim().toUpperCase();
  const m = record.money;
  if (c === 'USD') return `$${m.toFixed(2)}`;
  if (c === 'CNY' || c === 'CNH') return `¥${m.toFixed(2)}`;
  if (c) return `${m.toFixed(2)} ${c}`;
  if ((record.payment_method || '').toLowerCase() === 'stripe') {
    return m.toFixed(2);
  }
  return `¥${m.toFixed(2)}`;
}

function paymentMethodLabel(method: string): string {
  const m = (method || '').toLowerCase();
  const map: Record<string, string> = {
    stripe: 'Stripe',
    alipay: 'Alipay',
    wxpay: 'WeChat Pay',
    qqpay: 'QQ Wallet'
  };
  return map[m] || method || '-';
}

/** Parse manual_complete JSON from other field, used for "Entry type" display */
function manualCompleteSummary(
  tr: ReturnType<typeof useText>,
  other?: string
): string | null {
  const raw = (other || '').trim();
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as {
      source?: string;
      operator_user_id?: number;
      operator_username?: string;
      operator_display_name?: string;
    };
    if (o.source === 'manual_complete') {
      if (o.operator_display_name && o.operator_username) {
        return `${tr('Admin')} · ${o.operator_display_name} (${
          o.operator_username
        })`;
      }
      if (o.operator_username) {
        return `${tr('Admin')} · ${o.operator_username}`;
      }
      if (o.operator_display_name) {
        return `${tr('Admin')} · ${o.operator_display_name}`;
      }
      if (o.operator_user_id) {
        return `${tr('Admin')} #${o.operator_user_id}`;
      }
      return tr('Admin (manual complete)');
    }
  } catch {
    // 旧的记录可能是纯文本。
  }
  return raw.length > 80 ? `${raw.slice(0, 80)}…` : raw;
}

export default function TransactionHistory({ isAdmin }: { isAdmin: boolean }) {
  const tr = useText();
  const router = useRouter();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [records, setRecords] = useState<TopUpRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [tradeNoQuery, setTradeNoQuery] = useState('');
  const [completingId, setCompletingId] = useState<number | null>(null);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    const controller = new AbortController();
    const fetchRecords = async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({
          page: String(page),
          pagesize: String(PAGE_SIZE)
        });
        if (tradeNoQuery) {
          params.set('trade_no', tradeNoQuery);
        }
        const res = await fetch(`/api/user/topup/self?${params.toString()}`, {
          signal: controller.signal
        });
        const result = await res.json();
        if (!res.ok || !result?.success) {
          throw new Error(result?.message || 'Failed to load top-up history.');
        }
        setRecords(result?.data?.list || []);
        setTotal(result?.data?.total || 0);
      } catch {
        if (!controller.signal.aborted)
          setError('Failed to load top-up history.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void fetchRecords();
    return () => controller.abort();
  }, [page, tradeNoQuery, refresh]);

  const handleSearch = () => {
    setPage(1);
    setTradeNoQuery(searchInput.trim());
    setExpandedId(null);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setPage(1);
    setTradeNoQuery('');
    setExpandedId(null);
  };

  const handleComplete = async (record: TopUpRecord) => {
    if (completingId !== null) return;
    setCompletingId(record.id);
    try {
      const res = await fetch('/api/user/topup/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trade_no: record.trade_no })
      });
      const result = await res.json();
      if (!res.ok || !result?.success) {
        throw new Error(result?.message || 'Order completion failed.');
      }
      toast.success(tr('Order completed.'));
      setRefresh((value) => value + 1);
      router.refresh();
    } catch (err) {
      toast.error(
        tr(err instanceof Error ? err.message : 'Order completion failed.')
      );
    } finally {
      setCompletingId(null);
    }
  };

  return (
    <Card className="min-w-0 overflow-hidden rounded-2xl shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b p-5 sm:px-6">
        <h2 className="text-lg font-semibold tracking-tight">
          {tr(isAdmin ? 'All top-ups' : 'Top-up history')}
        </h2>
        <form
          role="search"
          className="flex w-full items-center gap-2 lg:w-auto"
          onSubmit={(event) => {
            event.preventDefault();
            handleSearch();
          }}
        >
          <div className="relative min-w-0 flex-1 lg:w-64">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground"
            />
            <Input
              placeholder={tr('Search by order ID')}
              aria-label={tr('Search by order ID')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="rounded-lg px-9 shadow-none"
            />
            {(tradeNoQuery || searchInput) && (
              <button
                type="button"
                className="absolute right-0 top-0 grid size-9 place-items-center text-muted-foreground hover:text-foreground"
                onClick={handleClearSearch}
                aria-label={tr('Clear')}
              >
                <X aria-hidden className="size-4" />
              </button>
            )}
          </div>
          <Button variant="outline" className="rounded-lg">
            {tr('Search')}
          </Button>
        </form>
      </div>
      {loading ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {tr('Loading...')}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-center gap-3 py-12 text-sm text-destructive"
        >
          {tr(error)}
          <Button
            variant="outline"
            onClick={() => setRefresh((value) => value + 1)}
          >
            {tr('Retry')}
          </Button>
        </div>
      ) : records.length > 0 ? (
        <>
          <Table className="whitespace-nowrap max-lg:block max-lg:[&_tbody]:block lg:[&_td:first-child]:pl-5 lg:[&_td:last-child]:pr-5 max-lg:[&_td]:p-0 lg:[&_td]:py-3 [&_th:first-child]:pl-5 [&_th:last-child]:pr-5">
            <TableHeader className="bg-muted/40 max-lg:sr-only">
              <TableRow>
                {isAdmin && <TableHead>{tr('User ID')}</TableHead>}
                <TableHead>{tr('Order ID')}</TableHead>
                <TableHead>{tr('Amount credited')}</TableHead>
                <TableHead>{tr('Status')}</TableHead>
                <TableHead className="hidden xl:table-cell">
                  {tr('Method')}
                </TableHead>
                <TableHead className="hidden xl:table-cell">
                  {tr('Entry type')}
                </TableHead>
                <TableHead>{tr('Receipt')}</TableHead>
                {isAdmin && <TableHead>{tr('Actions')}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((record) => {
                const cfg = statusConfig[record.status];
                const expanded = expandedId === record.id;
                const entry =
                  manualCompleteSummary(tr, record.other) ||
                  (record.status === 'success' || record.status === 'refunded'
                    ? tr('Payment callback')
                    : '-');
                const method = tr(paymentMethodLabel(record.payment_method));
                return (
                  <React.Fragment key={record.id}>
                    <TableRow
                      className={cn(
                        'max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-x-2 max-lg:gap-y-1 max-lg:p-4',
                        expanded && 'bg-muted/40'
                      )}
                    >
                      {isAdmin && (
                        <TableCell className="max-lg:col-start-1 max-lg:row-start-3 max-lg:ml-5 max-lg:text-xs">
                          <Link
                            href={`/dashboard/user/${record.user_id}`}
                            className="text-primary hover:underline"
                          >
                            <span className="lg:hidden">{tr('User ID')} </span>
                            {record.user_id}
                          </Link>
                        </TableCell>
                      )}
                      <TableCell className="max-lg:col-start-1 max-lg:row-span-2 max-lg:row-start-1">
                        <button
                          type="button"
                          className="flex max-w-full items-center gap-1.5 text-left hover:text-primary"
                          aria-expanded={expanded}
                          onClick={() =>
                            setExpandedId(expanded ? null : record.id)
                          }
                        >
                          <ChevronRight
                            className={cn(
                              'size-4 shrink-0 text-muted-foreground transition-transform',
                              expanded && 'rotate-90'
                            )}
                            aria-hidden
                          />
                          <span className="min-w-0">
                            <span
                              className="block truncate font-mono text-xs lg:max-w-[13rem] 2xl:max-w-xs"
                              title={record.trade_no}
                            >
                              {record.trade_no}
                            </span>
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {format(
                                new Date(record.create_time * 1000),
                                'yyyy-MM-dd HH:mm'
                              )}
                            </span>
                          </span>
                        </button>
                      </TableCell>
                      <TableCell className="font-medium tabular-nums max-lg:col-start-2 max-lg:row-start-1 max-lg:text-right">
                        {formatCreditedAmount(record)}
                      </TableCell>
                      <TableCell className="max-lg:col-start-2 max-lg:row-start-2 max-lg:text-right">
                        <span
                          className={cn(
                            'inline-flex rounded-md px-2 py-1 text-xs font-medium',
                            cfg?.color || 'bg-muted'
                          )}
                        >
                          {tr(cfg?.label || record.status)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden xl:table-cell">
                        {method}
                      </TableCell>
                      <TableCell
                        className="hidden max-w-48 truncate text-muted-foreground xl:table-cell"
                        title={entry}
                      >
                        {entry}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'max-lg:col-start-1 max-lg:ml-5',
                          !record.receipt_url && 'max-lg:hidden'
                        )}
                      >
                        {record.receipt_url ? (
                          <a
                            href={record.receipt_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                          >
                            {tr('View receipt')}
                            <ArrowUpRight className="size-3.5" aria-hidden />
                          </a>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      {isAdmin && (
                        <TableCell
                          className={cn(
                            'max-lg:col-start-2 max-lg:row-start-3 max-lg:text-right',
                            record.status !== 'pending' && 'max-lg:hidden'
                          )}
                        >
                          {record.status === 'pending' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 text-xs"
                              disabled={completingId !== null}
                              onClick={() => handleComplete(record)}
                            >
                              {completingId === record.id ? (
                                <Loader2
                                  className="size-3 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <RotateCcw className="size-3" aria-hidden />
                              )}
                              {tr('Complete')}
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                    {expanded && (
                      <TableRow className="bg-muted/30 max-lg:block max-lg:p-4">
                        <TableCell
                          colSpan={isAdmin ? 8 : 6}
                          className="whitespace-normal max-lg:block"
                        >
                          <dl className="grid grid-cols-2 gap-4 text-xs lg:grid-cols-4">
                            {[
                              ['Order ID', record.trade_no],
                              record.payment_method === 'stripe'
                                ? ['Top-up amount', `$${record.amount}`]
                                : ['Credits', record.amount],
                              ['Currency', currencyBadge(record)],
                              [
                                'Completed',
                                record.complete_time
                                  ? format(
                                      new Date(record.complete_time * 1000),
                                      'yyyy-MM-dd HH:mm'
                                    )
                                  : '—'
                              ],
                              ['Method', method],
                              ['Entry type', entry]
                            ].map(([label, value]) => (
                              <div key={label}>
                                <dt className="mb-1 text-muted-foreground">
                                  {tr(String(label))}
                                </dt>
                                <dd className="break-all">{value}</dd>
                              </div>
                            ))}
                          </dl>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm text-muted-foreground sm:px-6">
            <p>{tr('{count} orders', { count: total })}</p>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                aria-label={tr('Previous')}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <span>
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
                aria-label={tr('Next')}
              >
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 px-5 py-16 text-sm text-muted-foreground">
          <ReceiptText
            className="size-8 text-muted-foreground/60"
            aria-hidden
          />
          {tr(
            tradeNoQuery
              ? 'No matching orders found.'
              : 'No top-up history yet.'
          )}
        </div>
      )}
    </Card>
  );
}
