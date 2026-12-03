'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { Plus, Users, Wallet, WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';
import { AlertModal } from '@/components/modal/alert-modal';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTable } from '@/components/ui/table/data-table';
import { DataTableResetFilter } from '@/components/ui/table/data-table-reset-filter';
import { DataTableSearch } from '@/components/ui/table/data-table-search';
import { DataTableSingleFilterBox } from '@/components/ui/table/data-table-single-filter-box';
import { refreshAccountProfile } from '@/hooks/use-account-access';
import {
  EMPTY_TEAM_SUMMARY,
  TeamMember,
  USER_STATUS_ENABLED,
  formatQuota,
  memberInitials,
  seatUsageState
} from '@/lib/team';
import { cn } from '@/lib/utils';
import { renderNumber } from '@/utils/render';
import { MemberPage, listMembers, ownBalance, setMemberEnabled } from '../api';
import { useQuotaPerUnit } from '../hooks';
import { MobilePagination } from '../mobile-pagination';
import { TeamUnavailable } from '../team-unavailable';
import { CreateMemberDialog } from './create-member-dialog';
import { MemberAction, MemberActionsMenu } from './member-actions-menu';
import {
  EditMemberDialog,
  RemoveMemberDialog,
  ResetPasswordDialog
} from './member-dialogs';
import { MobileMemberCard } from './mobile-member-card';
import { QuotaDialog } from './quota-dialog';
import { MEMBER_STATUS_OPTIONS, useMemberFilters } from './use-member-filters';

type ActiveDialog =
  | { kind: 'create' }
  | { kind: MemberAction; member: TeamMember }
  | null;

export default function MembersView() {
  const tr = useText();
  const quotaPerUnit = useQuotaPerUnit();
  const {
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    page,
    setPage,
    pageSize,
    setPageSize,
    resetFilters,
    isAnyFilterActive
  } = useMemberFilters();

  const [data, setData] = useState<MemberPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<{
    message: string;
    forbidden: boolean;
  } | null>(null);
  const [ownerQuota, setOwnerQuota] = useState<number | null>(null);
  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // 筛选条件连续变化时，先发出的请求可能后返回：只采用最后一次请求的结果
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    // 列表接口会先做一次清算（成员的欠款记到主账号上），所以余额在它之后读
    const result = await listMembers({
      page,
      pageSize,
      keyword: searchQuery,
      status: statusFilter
    });
    const balance = result.ok ? await ownBalance() : null;
    if (request !== latestRequest.current) return;
    if (result.ok) {
      if (balance?.ok) setOwnerQuota(balance.data);
      const lastPage = Math.ceil(result.data.total / pageSize);
      if (lastPage >= 1 && page > lastPage) {
        // 这一页已经不存在了（最后一页的成员刚被删掉）：回到现在的最后一页，
        // 页码一变会重新读一次。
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
  }, [page, pageSize, searchQuery, statusFilter, setPage]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleStatus = useCallback(
    async (member: TeamMember, enabled: boolean) => {
      setBusyId(member.id);
      const result = await setMemberEnabled(member.id, enabled);
      setBusyId(null);
      setDialog(null);
      if (!result.ok) {
        toast.error(tr(result.message));
        return;
      }
      toast.success(
        tr(enabled ? '{name} is enabled.' : '{name} is disabled.', {
          name: member.username
        })
      );
      void load();
    },
    [load, tr]
  );

  const openAction = useCallback((kind: MemberAction, member: TeamMember) => {
    setDialog({ kind, member });
  }, []);

  const handleEnable = useCallback(
    (member: TeamMember) => {
      void toggleStatus(member, true);
    },
    [toggleStatus]
  );

  const columns = useMemo<ColumnDef<TeamMember>[]>(
    () => [
      {
        accessorKey: 'username',
        header: () => tr('Member'),
        cell: ({ row }) => {
          const member = row.original;
          const enabled = member.status === USER_STATUS_ENABLED;
          const displayName = member.display_name?.trim();
          const initials = memberInitials(member.username, displayName);
          return (
            <div className="flex min-w-0 items-center gap-3 py-0.5">
              <span
                aria-hidden="true"
                data-initials={initials}
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tracking-tight ring-1 ring-inset before:content-[attr(data-initials)]',
                  enabled
                    ? 'bg-primary/10 text-primary ring-primary/20'
                    : 'bg-muted text-muted-foreground ring-border'
                )}
              />
              <div className="min-w-0 max-w-[220px]">
                <div
                  className="truncate font-medium text-foreground"
                  title={member.username}
                >
                  {member.username}
                </div>
                {displayName && displayName !== member.username && (
                  <div
                    className="truncate text-xs text-muted-foreground"
                    title={displayName}
                  >
                    {displayName}
                  </div>
                )}
              </div>
            </div>
          );
        }
      },
      {
        accessorKey: 'status',
        header: () => tr('Status'),
        cell: ({ row }) =>
          row.original.status === USER_STATUS_ENABLED ? (
            <Badge
              variant="outline"
              className="border-emerald-500/35 bg-emerald-500/[0.08] font-medium text-emerald-700 dark:text-emerald-300"
            >
              <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {tr('Active')}
            </Badge>
          ) : (
            <Badge
              variant="secondary"
              className="border border-border/60 font-medium text-muted-foreground"
            >
              {tr('Disabled')}
            </Badge>
          )
      },
      {
        accessorKey: 'quota',
        header: () => <div className="text-right">{tr('Balance')}</div>,
        cell: ({ row }) => {
          const formatted = formatQuota(row.original.quota, quotaPerUnit);
          return (
            <div
              className={cn(
                'text-right font-medium tabular-nums',
                row.original.quota < 0 ? 'text-destructive' : 'text-foreground'
              )}
              title={formatted}
            >
              {formatted}
            </div>
          );
        }
      },
      {
        accessorKey: 'used_quota',
        header: () => <div className="text-right">{tr('Total spend')}</div>,
        cell: ({ row }) => {
          const formatted = formatQuota(row.original.used_quota, quotaPerUnit);
          return (
            <div
              className="text-right tabular-nums text-muted-foreground"
              title={formatted}
            >
              {formatted}
            </div>
          );
        }
      },
      {
        accessorKey: 'request_count',
        header: () => <div className="text-right">{tr('Requests')}</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums text-muted-foreground">
            {renderNumber(row.original.request_count || 0)}
          </div>
        )
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{tr('Actions')}</span>,
        cell: ({ row }) => {
          const member = row.original;
          return (
            <div className="flex justify-end">
              <MemberActionsMenu
                member={member}
                busy={busyId === member.id}
                onAction={openAction}
                onEnable={handleEnable}
              />
            </div>
          );
        }
      }
    ],
    [busyId, handleEnable, openAction, quotaPerUnit, tr]
  );

  // 成员账号访问这个页面：接口返回 403
  if (failure?.forbidden) return <TeamUnavailable reason="member" />;

  const failureAlert = failure && (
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
  );
  // 一次都没有读到过：只显示原因和重试。这时没有席位和成员的数据，
  // 把它们显示成“0 / 0、席位已满”是在说一件不知道的事。
  if (failure && !data) return failureAlert;

  const summary = data?.summary ?? EMPTY_TEAM_SUMMARY;
  const firstLoad = loading && !data;
  // 没有席位、名下也没有成员：这个账号（或它的等级）没有开通团队
  if (data && summary.seat_limit <= 0 && summary.seats_used <= 0)
    return <TeamUnavailable reason="no-seats" />;

  const seats = seatUsageState(summary);
  const seatsFull = seats.full;
  const overLimit = seats.overLimit;
  const membersBalanceText = formatQuota(summary.quota_total, quotaPerUnit);
  const ownerBalanceText =
    ownerQuota === null ? null : formatQuota(ownerQuota, quotaPerUnit);

  // 弹窗里的成员取列表里最新的那一行（同一个 id）：操作的结果不明、页面重新读了列表之后，
  // 弹窗里显示的余额也要是新的。这一页里已经没有它时（筛选变了）用打开弹窗时的那一份。
  const dialogMember =
    dialog && dialog.kind !== 'create'
      ? data?.list.find((item) => item.id === dialog.member.id) ?? dialog.member
      : null;

  const membersList = data?.list ?? [];
  const totalMembers = data?.total ?? 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="flex flex-col justify-between overflow-hidden rounded-xl border-border/80 shadow-sm">
          <CardContent className="flex h-full flex-col justify-between gap-3 p-4 sm:p-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{tr('Seats')}</span>
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    overLimit
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'bg-primary/10 text-primary'
                  )}
                >
                  <Users className="h-4 w-4" />
                </span>
              </div>
              {firstLoad ? (
                <Skeleton className="h-8 w-24" />
              ) : (
                <p className="truncate text-2xl font-bold tabular-nums tracking-tight text-foreground">
                  {summary.seats_used}
                  <span className="text-base font-normal text-muted-foreground">
                    {' '}
                    / {summary.seat_limit}
                  </span>
                </p>
              )}
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-300',
                    overLimit ? 'bg-amber-500' : 'bg-primary'
                  )}
                  style={{ width: `${firstLoad ? 0 : seats.percent}%` }}
                />
              </div>
            </div>
            <p
              className={cn(
                'text-xs leading-relaxed',
                overLimit
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-muted-foreground'
              )}
            >
              {tr(
                overLimit
                  ? 'Your seat limit was lowered. Existing members keep working, but you cannot add more.'
                  : 'Disabled members still take a seat.'
              )}
            </p>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between overflow-hidden rounded-xl border-border/80 shadow-sm">
          <CardContent className="flex h-full flex-col justify-between gap-3 p-4 sm:p-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{tr("Members' balance")}</span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <WalletCards className="h-4 w-4" />
                </span>
              </div>
              {firstLoad ? (
                <Skeleton className="h-8 w-28" />
              ) : (
                <p
                  className="truncate text-2xl font-bold tabular-nums tracking-tight text-foreground"
                  title={membersBalanceText}
                >
                  {membersBalanceText}
                </p>
              )}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {tr('Allocated to members and not yet spent.')}
            </p>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between overflow-hidden rounded-xl border-border/80 shadow-sm sm:col-span-2 lg:col-span-1">
          <CardContent className="flex h-full flex-col justify-between gap-3 p-4 sm:p-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{tr('Your balance')}</span>
                <span
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                    ownerQuota !== null && ownerQuota < 0
                      ? 'bg-destructive/10 text-destructive'
                      : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              {ownerBalanceText === null ? (
                <Skeleton className="h-8 w-28" />
              ) : (
                <p
                  className={cn(
                    'truncate text-2xl font-bold tabular-nums tracking-tight',
                    ownerQuota !== null && ownerQuota < 0
                      ? 'text-destructive'
                      : 'text-foreground'
                  )}
                  title={ownerBalanceText}
                >
                  {ownerBalanceText}
                </p>
              )}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {tr('Available to allocate. Members cannot top up themselves.')}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/50 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-3.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <DataTableSearch
            searchKey={tr('members')}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            setPage={setPage}
          />
          <DataTableSingleFilterBox
            filterKey="status"
            title={tr('Status')}
            options={MEMBER_STATUS_OPTIONS.map((option) => ({
              value: option.value,
              label: tr(option.label)
            }))}
            setFilterValue={(value, options) => {
              void setPage(1);
              return setStatusFilter(value, options);
            }}
            filterValue={statusFilter}
          />
          <DataTableResetFilter
            isFilterActive={isAnyFilterActive}
            onReset={resetFilters}
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 sm:ml-auto">
          {seatsFull && !firstLoad && (
            <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/[0.08] px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
              {tr('All seats are in use.')}
            </span>
          )}
          <Button
            onClick={() => setDialog({ kind: 'create' })}
            disabled={firstLoad || seatsFull}
            className="w-full gap-2 sm:w-auto"
          >
            <Plus className="h-4 w-4" />
            {tr('Add member')}
          </Button>
        </div>
      </div>

      {failureAlert}

      {/* 桌面与平板横屏：结构化数据表格 */}
      <div className="hidden md:block">
        {firstLoad ? (
          <div className="space-y-3 rounded-xl border border-border/80 bg-card p-4 shadow-sm">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-4 py-2">
                <Skeleton className="h-8 w-8 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-8 w-8 rounded-lg" />
              </div>
            ))}
          </div>
        ) : (
          <DataTable
            scrollMode="page"
            columns={columns}
            data={membersList}
            totalItems={totalMembers}
            currentPage={page}
            pageSize={pageSize}
            setCurrentPage={setPage}
            setPageSize={setPageSize}
            pageSizeOptions={[10, 50, 100]}
            minWidth="720px"
          />
        )}
      </div>

      {/* 手机端：专属成员卡片视图 + 移动端分页 */}
      <div className="space-y-3 md:hidden">
        {firstLoad ? (
          [0, 1, 2].map((index) => (
            <Card
              key={index}
              className="overflow-hidden rounded-xl border-border/80 shadow-sm"
            >
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                  <Skeleton className="h-8 w-8 rounded-lg" />
                </div>
                <Skeleton className="h-14 w-full rounded-lg" />
                <div className="grid grid-cols-2 gap-2">
                  <Skeleton className="h-8 w-full rounded-lg" />
                  <Skeleton className="h-8 w-full rounded-lg" />
                </div>
              </CardContent>
            </Card>
          ))
        ) : membersList.length === 0 ? (
          <Card className="rounded-xl border-border/80 shadow-sm">
            <CardContent className="flex flex-col items-center gap-2.5 px-6 py-12 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                <Users className="h-5 w-5 text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {tr('No results found.')}
              </p>
              {!isAnyFilterActive && (
                <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                  {tr(
                    'No members have been created yet. Use Add member above to create the first seat.'
                  )}
                </p>
              )}
            </CardContent>
          </Card>
        ) : (
          <>
            {membersList.map((member) => (
              <MobileMemberCard
                key={member.id}
                member={member}
                quotaPerUnit={quotaPerUnit}
                busy={busyId === member.id}
                onAction={openAction}
                onEnable={handleEnable}
              />
            ))}
            <MobilePagination
              total={totalMembers}
              page={page}
              pageSize={pageSize}
              onPageChange={(next) => void setPage(next)}
              onPageSizeChange={(size) => void setPageSize(size)}
            />
          </>
        )}
      </div>

      <CreateMemberDialog
        open={dialog?.kind === 'create'}
        onOpenChange={(open) => !open && setDialog(null)}
        ownerQuota={ownerQuota}
        quotaPerUnit={quotaPerUnit}
        onCreated={() => {
          void load();
          // 第一个成员建好之后，侧栏的团队入口不再只靠席位数
          refreshAccountProfile();
        }}
      />
      <QuotaDialog
        mode={dialog?.kind === 'reclaim' ? 'reclaim' : 'allocate'}
        member={
          dialog?.kind === 'allocate' || dialog?.kind === 'reclaim'
            ? dialogMember
            : null
        }
        onClose={() => setDialog(null)}
        ownerQuota={ownerQuota}
        quotaPerUnit={quotaPerUnit}
        onDone={(result) => {
          setOwnerQuota(result.owner_quota);
          void load();
        }}
        onUncertain={() => void load()}
      />
      <EditMemberDialog
        member={dialog?.kind === 'edit' ? dialogMember : null}
        onClose={() => setDialog(null)}
        onSaved={() => void load()}
      />
      <ResetPasswordDialog
        member={dialog?.kind === 'password' ? dialogMember : null}
        onClose={() => setDialog(null)}
        onSaved={() => void load()}
      />
      <RemoveMemberDialog
        member={dialog?.kind === 'remove' ? dialogMember : null}
        onClose={() => setDialog(null)}
        quotaPerUnit={quotaPerUnit}
        onRemoved={(result) => {
          setOwnerQuota(result.owner_quota);
          void load();
          // 成员数变了：侧栏的团队入口在席位为 0 时要靠它
          refreshAccountProfile();
        }}
      />
      <AlertModal
        isOpen={dialog?.kind === 'disable'}
        onClose={() => setDialog(null)}
        onConfirm={() => {
          if (dialogMember) void toggleStatus(dialogMember, false);
        }}
        loading={busyId !== null}
        title={tr('Disable {name}?', { name: dialogMember?.username ?? '' })}
        description={tr(
          'Their API keys and console access stop working immediately. Their balance stays with them, and you can enable the account again at any time.'
        )}
      />
    </div>
  );
}
