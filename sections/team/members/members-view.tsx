'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  CircleCheck,
  History,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  ScrollText,
  Users,
  Wallet,
  WalletCards
} from 'lucide-react';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';
import { AlertModal } from '@/components/modal/alert-modal';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Progress } from '@/components/ui/progress';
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
  formatQuota
} from '@/lib/team';
import { renderNumber } from '@/utils/render';
import { MemberPage, listMembers, ownBalance, setMemberEnabled } from '../api';
import { useQuotaPerUnit } from '../hooks';
import { TeamUnavailable } from '../team-unavailable';
import { CreateMemberDialog } from './create-member-dialog';
import {
  EditMemberDialog,
  RemoveMemberDialog,
  ResetPasswordDialog
} from './member-dialogs';
import { QuotaDialog } from './quota-dialog';
import { MEMBER_STATUS_OPTIONS, useMemberFilters } from './use-member-filters';

type MemberAction =
  | 'allocate'
  | 'reclaim'
  | 'edit'
  | 'password'
  | 'disable'
  | 'remove';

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

  const columns = useMemo<ColumnDef<TeamMember>[]>(
    () => [
      {
        accessorKey: 'username',
        header: () => tr('Member'),
        cell: ({ row }) => {
          const member = row.original;
          const displayName = member.display_name?.trim();
          return (
            <div className="min-w-0">
              <div className="truncate font-medium">{member.username}</div>
              {displayName && displayName !== member.username && (
                <div className="truncate text-xs text-muted-foreground">
                  {displayName}
                </div>
              )}
            </div>
          );
        }
      },
      {
        accessorKey: 'status',
        header: () => tr('Status'),
        cell: ({ row }) =>
          row.original.status === USER_STATUS_ENABLED ? (
            <Badge variant="outline" className="border-emerald-500/40">
              <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {tr('Active')}
            </Badge>
          ) : (
            <Badge variant="secondary">{tr('Disabled')}</Badge>
          )
      },
      {
        accessorKey: 'quota',
        header: () => <div className="text-right">{tr('Balance')}</div>,
        cell: ({ row }) => (
          <div
            className={
              row.original.quota < 0
                ? 'text-right tabular-nums text-destructive'
                : 'text-right tabular-nums'
            }
          >
            {formatQuota(row.original.quota, quotaPerUnit)}
          </div>
        )
      },
      {
        accessorKey: 'used_quota',
        header: () => <div className="text-right">{tr('Total spend')}</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            {formatQuota(row.original.used_quota, quotaPerUnit)}
          </div>
        )
      },
      {
        accessorKey: 'request_count',
        header: () => <div className="text-right">{tr('Requests')}</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            {renderNumber(row.original.request_count || 0)}
          </div>
        )
      },
      {
        id: 'actions',
        header: () => <span className="sr-only">{tr('Actions')}</span>,
        cell: ({ row }) => {
          const member = row.original;
          const enabled = member.status === USER_STATUS_ENABLED;
          const open = (kind: MemberAction) => setDialog({ kind, member });
          return (
            <div className="flex justify-end">
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    className="h-8 w-8 p-0"
                    disabled={busyId === member.id}
                    aria-label={tr('Actions for {name}', {
                      name: member.username
                    })}
                  >
                    {busyId === member.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MoreHorizontal className="h-4 w-4" />
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>{tr('Actions')}</DropdownMenuLabel>
                  <DropdownMenuItem onClick={() => open('allocate')}>
                    <ArrowUpFromLine className="mr-2 h-4 w-4" />
                    {tr('Allocate balance')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => open('reclaim')}>
                    <ArrowDownToLine className="mr-2 h-4 w-4" />
                    {tr('Reclaim balance')}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={`/dashboard/team/logs?member=${member.id}`}>
                      <ScrollText className="mr-2 h-4 w-4" />
                      {tr('View usage')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link
                      href={`/dashboard/team/transfers?member=${member.id}`}
                    >
                      <History className="mr-2 h-4 w-4" />
                      {tr('View balance history')}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => open('edit')}>
                    <Pencil className="mr-2 h-4 w-4" />
                    {tr('Edit display name')}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => open('password')}>
                    <KeyRound className="mr-2 h-4 w-4" />
                    {tr('Reset password')}
                  </DropdownMenuItem>
                  {enabled ? (
                    <DropdownMenuItem onClick={() => open('disable')}>
                      <Ban className="mr-2 h-4 w-4" />
                      {tr('Disable')}
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem
                      onClick={() => void toggleStatus(member, true)}
                    >
                      <CircleCheck className="mr-2 h-4 w-4" />
                      {tr('Enable')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => open('remove')}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    {tr('Remove member')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        }
      }
    ],
    [busyId, quotaPerUnit, toggleStatus, tr]
  );

  // 成员账号访问这个页面：接口返回 403
  if (failure?.forbidden) return <TeamUnavailable reason="member" />;

  const failureAlert = failure && (
    <Alert variant="destructive">
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        {tr(failure.message)}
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

  const seatsFull = summary.seats_used >= summary.seat_limit;
  const overLimit = summary.seats_used > summary.seat_limit;
  const seatPercent =
    summary.seat_limit > 0
      ? Math.min(100, (summary.seats_used / summary.seat_limit) * 100)
      : 100;
  // 弹窗里的成员取列表里最新的那一行（同一个 id）：操作的结果不明、页面重新读了列表之后，
  // 弹窗里显示的余额也要是新的。这一页里已经没有它时（筛选变了）用打开弹窗时的那一份。
  const dialogMember =
    dialog && dialog.kind !== 'create'
      ? data?.list.find((item) => item.id === dialog.member.id) ?? dialog.member
      : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              {tr('Seats')}
              <Users className="h-4 w-4" />
            </div>
            {firstLoad ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p className="text-2xl font-bold tabular-nums tracking-tight">
                {summary.seats_used}
                <span className="text-base font-normal text-muted-foreground">
                  {' '}
                  / {summary.seat_limit}
                </span>
              </p>
            )}
            <Progress value={firstLoad ? 0 : seatPercent} className="h-1.5" />
            <p className="text-xs text-muted-foreground">
              {tr(
                overLimit
                  ? 'Your seat limit was lowered. Existing members keep working, but you cannot add more.'
                  : 'Disabled members still take a seat.'
              )}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              {tr("Members' balance")}
              <WalletCards className="h-4 w-4" />
            </div>
            {firstLoad ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p className="text-2xl font-bold tabular-nums tracking-tight">
                {formatQuota(summary.quota_total, quotaPerUnit)}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {tr('Allocated to members and not yet spent.')}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              {tr('Your balance')}
              <Wallet className="h-4 w-4" />
            </div>
            {ownerQuota === null ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <p
                className={
                  ownerQuota < 0
                    ? 'text-2xl font-bold tabular-nums tracking-tight text-destructive'
                    : 'text-2xl font-bold tabular-nums tracking-tight'
                }
              >
                {formatQuota(ownerQuota, quotaPerUnit)}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              {tr('Available to allocate. Members cannot top up themselves.')}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-4">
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
        <div className="ml-auto flex items-center gap-3">
          {seatsFull && !firstLoad && (
            <span className="text-xs text-muted-foreground">
              {tr('All seats are in use.')}
            </span>
          )}
          <Button
            onClick={() => setDialog({ kind: 'create' })}
            disabled={firstLoad || seatsFull}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            {tr('Add member')}
          </Button>
        </div>
      </div>

      {failureAlert}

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
        minWidth="720px"
      />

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
