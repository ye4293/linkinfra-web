'use client';

import { useQueryState } from 'nuqs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import dayjs from 'dayjs';
import { useText } from '@/components/locale-text';
import { DateTimeRangePicker } from '@/components/datetime-range-picker';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
  formatQuota,
  transferTypeInfo
} from '@/lib/team';
import { MEMBER_PAGE_MAX, TransferPage, listTransfers } from '../api';
import { useQuotaPerUnit, useTeamMembers } from '../hooks';
import { MemberFilter, useMemberFilter } from '../member-filter';
import { TeamUnavailable } from '../team-unavailable';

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
  const [page, setPage] = useQueryState(
    'page',
    searchParams.page.withOptions(shallow).withDefault(1)
  );
  const [pageSize, setPageSize] = useQueryState(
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
    page,
    setPage,
    pageSize: Math.min(pageSize, MEMBER_PAGE_MAX),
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
  const [failure, setFailure] = useState<{
    message: string;
    forbidden: boolean;
  } | null>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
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
      setData(result.data);
      setFailure(null);
    } else {
      setFailure({
        message: result.message,
        forbidden: result.status === 403
      });
    }
  }, [page, pageSize, member, type, startTimestamp, endTimestamp]);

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
          <span className="tabular-nums">
            {dayjs(row.original.created_at * 1000).format(
              'YYYY-MM-DD HH:mm:ss'
            )}
          </span>
        )
      },
      {
        accessorKey: 'username',
        header: () => tr('Member'),
        cell: ({ row }) => (
          <span className="font-medium">{row.original.username}</span>
        )
      },
      {
        accessorKey: 'type',
        header: () => tr('Type'),
        cell: ({ row }) => {
          const info = transferTypeInfo(row.original.type);
          const badge = <Badge variant="outline">{tr(info.label)}</Badge>;
          if (!info.description) return badge;
          return (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="cursor-help">{badge}</span>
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
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            {formatQuota(row.original.quota, quotaPerUnit)}
          </div>
        )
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
              className={
                direction === 'in'
                  ? 'text-right tabular-nums text-emerald-600 dark:text-emerald-500'
                  : 'text-right tabular-nums'
              }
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
        cell: ({ row }) => (
          <span className="text-muted-foreground">
            {row.original.remark || '-'}
          </span>
        )
      }
    ],
    [quotaPerUnit, tr]
  );

  if (failure?.forbidden || membersForbidden)
    return <TeamUnavailable reason="member" />;

  const anyFilter = !!member || !!type || !!startTimestamp || !!endTimestamp;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 sm:gap-4">
        <MemberFilter members={members} member={member} setMember={setMember} />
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
        <div className="min-w-0 flex-1">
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
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {tr(failure.message)}
            <Button variant="outline" size="sm" onClick={() => void load()}>
              {tr('Retry')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <DataTable
        scrollMode="page"
        columns={columns}
        data={data?.list ?? []}
        totalItems={data?.total ?? 0}
        currentPage={page}
        pageSize={pageSize}
        setCurrentPage={setPage}
        setPageSize={setPageSize}
        pageSizeOptions={[10, 50, 100]}
        minWidth="820px"
      />
    </div>
  );
}
