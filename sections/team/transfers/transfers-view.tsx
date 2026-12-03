'use client';

import { useQueryState } from 'nuqs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { History } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { DateTimeRangePicker } from '@/components/datetime-range-picker';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable } from '@/components/ui/table/data-table';
import { DataTableResetFilter } from '@/components/ui/table/data-table-reset-filter';
import { DataTableSingleFilterBox } from '@/components/ui/table/data-table-single-filter-box';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@/components/ui/tooltip';
import { rangeFromTimestamps } from '@/lib/date-time-range';
import { searchParams } from '@/lib/searchparams';
import {
  TRANSFER_TYPE_OPTIONS,
  TeamTransfer,
  TransferTone,
  clampTeamPage,
  clampTeamPageSize,
  formatQuota,
  memberInitials,
  transferTypeInfo
} from '@/lib/team';
import { cn } from '@/lib/utils';
import { MEMBER_PAGE_MAX, TransferPage, listTransfers } from '../api';
import { useQuotaPerUnit, useTeamMembers } from '../hooks';
import { MemberFilter, useMemberFilter } from '../member-filter';
import { MobilePagination } from '../mobile-pagination';
import { TeamUnavailable } from '../team-unavailable';

const TONE_BADGE_CLASSES: Record<TransferTone, string> = {
  allocate: 'border-primary/30 bg-primary/[0.08] text-primary',
  reclaim:
    'border-emerald-500/35 bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300',
  returned:
    'border-sky-500/35 bg-sky-500/[0.08] text-sky-700 dark:text-sky-300',
  overdraft:
    'border-amber-500/35 bg-amber-500/[0.08] text-amber-700 dark:text-amber-300',
  clawback:
    'border-rose-500/35 bg-rose-500/[0.08] text-rose-700 dark:text-rose-300',
  neutral: 'border-border text-muted-foreground'
};

function useTransferFilters() {
  const shallow = { shallow: true };
  const [type, setType] = useQueryState(
    'type',
    searchParams.type.withOptions(shallow).withDefault('')
  );
  // 与用量记录不同，这里默认不限时间：流水不多，打开就应该看到全部
  const [startTimestamp, setStartTimestamp] = useQueryState(
    'start_timestamp',
    searchParams.start_timestamp.withOptions(shallow).withDefault('')
  );
  const [endTimestamp, setEndTimestamp] = useQueryState(
    'end_timestamp',
    searchParams.end_timestamp.withOptions(shallow).withDefault('')
  );
  const [rawPage, setPage] = useQueryState(
    'page',
    searchParams.page.withOptions(shallow).withDefault(1)
  );
  const [rawPageSize, setPageSize] = useQueryState(
    'limit',
    searchParams.limit.withOptions(shallow).withDefault(10)
  );
  return {
    type,
    setType,
    startTimestamp,
    setStartTimestamp,
    endTimestamp,
    setEndTimestamp,
    page: clampTeamPage(rawPage, 1),
    setPage,
    pageSize: clampTeamPageSize(rawPageSize, MEMBER_PAGE_MAX, 10),
    setPageSize
  };
}

/** 主账号与成员之间的余额流水：划拨、收回、成员删除后退回、欠款清算、退款扣回。 */
export default function TransfersView() {
  const tr = useText();
  const quotaPerUnit = useQuotaPerUnit();
  const { members, forbidden: membersForbidden } = useTeamMembers();
  const { member, setMember } = useMemberFilter();
  const {
    type,
    setType,
    startTimestamp,
    setStartTimestamp,
    endTimestamp,
    setEndTimestamp,
    page,
    setPage,
    pageSize,
    setPageSize
  } = useTransferFilters();

  const [data, setData] = useState<TransferPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<{
    message: string;
    forbidden: boolean;
  } | null>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    const result = await listTransfers({
      page,
      pageSize,
      memberId: member,
      type,
      startTimestamp,
      endTimestamp
    });
    if (request !== latestRequest.current) return;
    if (result.ok) {
      const lastPage = Math.ceil(result.data.total / pageSize);
      if (lastPage >= 1 && page > lastPage) {
        void setPage(lastPage);
        return;
      }
      setData(result.data);
      setFailure(null);
    } else {
      setFailure({
        message: result.message,
        forbidden: result.status === 403
      });
    }
    setLoading(false);
  }, [page, pageSize, member, type, startTimestamp, endTimestamp, setPage]);

  useEffect(() => {
    void load();
  }, [load]);

  const dateTimeRange = useMemo(
    () => rangeFromTimestamps(startTimestamp, endTimestamp),
    [startTimestamp, endTimestamp]
  );

  const columns = useMemo<ColumnDef<TeamTransfer>[]>(
    () => [
      {
        accessorKey: 'created_at',
        header: () => tr('Time'),
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums text-muted-foreground">
            {dayjs(row.original.created_at * 1000).format(
              'YYYY-MM-DD HH:mm:ss'
            )}
          </span>
        )
      },
      {
        accessorKey: 'username',
        header: () => tr('Member'),
        cell: ({ row }) => {
          const initials = memberInitials(row.original.username);
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                data-initials={initials}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tracking-tight text-muted-foreground ring-1 ring-inset ring-border before:content-[attr(data-initials)]"
              />
              <span
                className="max-w-[180px] truncate font-medium text-foreground"
                title={row.original.username}
              >
                {row.original.username}
              </span>
            </div>
          );
        }
      },
      {
        accessorKey: 'type',
        header: () => tr('Type'),
        cell: ({ row }) => {
          const info = transferTypeInfo(row.original.type);
          const badge = (
            <Badge
              variant="outline"
              className={cn('font-medium', TONE_BADGE_CLASSES[info.tone])}
            >
              {tr(info.label)}
            </Badge>
          );
          if (!info.description) return badge;
          return (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex cursor-help">{badge}</span>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  {tr(info.description)}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          );
        }
      },
      {
        accessorKey: 'quota',
        header: () => <div className="text-right">{tr('Transfer amount')}</div>,
        cell: ({ row }) => {
          const formatted = formatQuota(row.original.quota, quotaPerUnit);
          return (
            <div
              className="text-right font-medium tabular-nums text-foreground"
              title={formatted}
            >
              {formatted}
            </div>
          );
        }
      },
      {
        id: 'effect',
        header: () => (
          <div className="text-right">{tr('Effect on your balance')}</div>
        ),
        cell: ({ row }) => {
          const { direction } = transferTypeInfo(row.original.type);
          const amount = formatQuota(row.original.quota, quotaPerUnit);
          if (direction === 'none')
            return (
              <div className="text-right text-muted-foreground">
                {tr('None')}
              </div>
            );
          return (
            <div
              className={cn(
                'text-right font-medium tabular-nums',
                direction === 'in'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-foreground'
              )}
              title={`${direction === 'in' ? '+' : '-'}${amount}`}
            >
              {direction === 'in' ? '+' : '-'}
              {amount}
            </div>
          );
        }
      },
      {
        accessorKey: 'remark',
        header: () => tr('Note'),
        cell: ({ row }) => {
          const remark = row.original.remark?.trim();
          return (
            <span
              className="block max-w-[240px] truncate text-muted-foreground"
              title={remark || undefined}
            >
              {remark || '-'}
            </span>
          );
        }
      }
    ],
    [quotaPerUnit, tr]
  );

  if (failure?.forbidden || membersForbidden)
    return <TeamUnavailable reason="member" />;

  const anyFilter = !!member || !!type || !!startTimestamp || !!endTimestamp;
  const firstLoad = loading && !data;
  const transfersList = data?.list ?? [];
  const totalTransfers = data?.total ?? 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-col gap-2.5 rounded-xl border border-border/70 bg-card/50 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <MemberFilter
            members={members}
            member={member}
            setMember={setMember}
          />
          <DataTableSingleFilterBox
            filterKey="type"
            title={tr('Type')}
            options={TRANSFER_TYPE_OPTIONS.map((option) => ({
              value: option.value,
              label: tr(option.label)
            }))}
            setFilterValue={(value, options) => {
              void setPage(1);
              return setType(value, options);
            }}
            filterValue={type}
          />
        </div>
        <div className="w-full min-w-0 sm:w-auto sm:min-w-[250px] sm:flex-1">
          <DateTimeRangePicker
            value={dateTimeRange}
            onValueChange={(range) => {
              const seconds = (date: Date | undefined) =>
                date ? String(Math.floor(date.getTime() / 1000)) : null;
              void setStartTimestamp(seconds(range?.from));
              void setEndTimestamp(seconds(range?.to));
              void setPage(1);
            }}
          />
        </div>
        <DataTableResetFilter
          isFilterActive={anyFilter}
          onReset={() => {
            void setMember(null);
            void setType(null);
            void setStartTimestamp(null);
            void setEndTimestamp(null);
            void setPage(1);
          }}
        />
      </div>

      {failure && (
        <Alert variant="destructive" className="rounded-xl">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>{tr(failure.message)}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void load()}
              disabled={loading}
            >
              {tr('Retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* 桌面与平板横屏：流水表格 */}
      <div className="hidden md:block">
        {firstLoad ? (
          <div className="space-y-3 rounded-xl border border-border/80 bg-card p-4 shadow-sm">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-4 py-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-7 w-7 rounded-full" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-20 rounded-full" />
                <Skeleton className="ml-auto h-4 w-20" />
                <Skeleton className="h-4 w-20" />
              </div>
            ))}
          </div>
        ) : (
          <DataTable
            scrollMode="page"
            columns={columns}
            data={transfersList}
            totalItems={totalTransfers}
            currentPage={page}
            pageSize={pageSize}
            setCurrentPage={setPage}
            setPageSize={setPageSize}
            pageSizeOptions={[10, 50, 100]}
            minWidth="820px"
          />
        )}
      </div>

      {/* 手机端：流水账单卡片 */}
      <div className="space-y-3 md:hidden">
        {firstLoad ? (
          [0, 1, 2].map((index) => (
            <Card
              key={index}
              className="overflow-hidden rounded-xl border-border/80 shadow-sm"
            >
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-5 w-28" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-3.5 w-36" />
              </CardContent>
            </Card>
          ))
        ) : transfersList.length === 0 ? (
          <Card className="rounded-xl border-border/80 shadow-sm">
            <CardContent className="flex flex-col items-center gap-2.5 px-6 py-12 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                <History className="h-5 w-5 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {tr('No results found.')}
              </p>
              <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                {tr(
                  anyFilter
                    ? 'No balance transfers match the current filters.'
                    : 'No balance transfers yet.'
                )}
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            {transfersList.map((item) => {
              const info = transferTypeInfo(item.type);
              const amount = formatQuota(item.quota, quotaPerUnit);
              const initials = memberInitials(item.username);
              const remark = item.remark?.trim();

              return (
                <Card
                  key={item.id}
                  className="overflow-hidden rounded-xl border-border/80 shadow-sm"
                >
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          data-initials={initials}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tracking-tight text-muted-foreground ring-1 ring-inset ring-border before:content-[attr(data-initials)]"
                        />
                        <span
                          className="truncate text-sm font-semibold text-foreground"
                          title={item.username}
                        >
                          {item.username}
                        </span>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          'shrink-0 font-medium',
                          TONE_BADGE_CLASSES[info.tone]
                        )}
                      >
                        {tr(info.label)}
                      </Badge>
                    </div>

                    <dl className="grid grid-cols-2 gap-2 rounded-lg border border-border/60 bg-muted/35 px-3 py-2.5">
                      <div className="min-w-0">
                        <dt className="truncate text-[11px] text-muted-foreground">
                          {tr('Transfer amount')}
                        </dt>
                        <dd
                          className="mt-0.5 truncate text-sm font-semibold tabular-nums text-foreground"
                          title={amount}
                        >
                          {amount}
                        </dd>
                      </div>
                      <div className="min-w-0 text-right">
                        <dt className="truncate text-[11px] text-muted-foreground">
                          {tr('Effect on your balance')}
                        </dt>
                        <dd
                          className={cn(
                            'mt-0.5 truncate text-sm font-semibold tabular-nums',
                            info.direction === 'none'
                              ? 'text-muted-foreground'
                              : info.direction === 'in'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-foreground'
                          )}
                        >
                          {info.direction === 'none'
                            ? tr('None')
                            : `${info.direction === 'in' ? '+' : '-'}${amount}`}
                        </dd>
                      </div>
                    </dl>

                    <div className="space-y-1 text-xs text-muted-foreground">
                      <div className="flex items-center justify-between gap-2">
                        <span className="tabular-nums">
                          {dayjs(item.created_at * 1000).format(
                            'YYYY-MM-DD HH:mm:ss'
                          )}
                        </span>
                      </div>
                      {remark && (
                        <p className="break-words text-foreground/80">
                          <span className="text-muted-foreground">
                            {tr('Note')}:{' '}
                          </span>
                          {remark}
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            <MobilePagination
              total={totalTransfers}
              page={page}
              pageSize={pageSize}
              onPageChange={(next) => void setPage(next)}
              onPageSizeChange={(size) => void setPageSize(size)}
            />
          </>
        )}
      </div>
    </div>
  );
}
