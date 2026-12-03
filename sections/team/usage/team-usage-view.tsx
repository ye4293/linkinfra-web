'use client';

import { useEffect, useMemo, useState } from 'react';
import { Clock, Coins, UserCheck, X } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatQuota } from '@/lib/team';
import LogTable from '@/sections/log/tables';
import { useTableFilters } from '@/sections/log/tables/use-table-filters';
import { MEMBER_PAGE_MAX, memberSpend } from '../api';
import { memberLabel, useQuotaPerUnit, useTeamMembers } from '../hooks';
import { MemberFilter, useMemberFilter } from '../member-filter';
import { TeamUnavailable } from '../team-unavailable';

/** 成员的调用日志。表格就是用量记录页的那一个，换了接口，多了按成员筛选。 */
export default function TeamUsageView() {
  const tr = useText();
  const quotaPerUnit = useQuotaPerUnit();
  const { members, error, forbidden } = useTeamMembers();
  const { member, setMember } = useMemberFilter();
  // 与表格读的是同一组地址栏参数：合计和表格用同样的筛选条件
  const {
    tokenName,
    modelName,
    xRequestId,
    xResponseId,
    startTimestamp,
    endTimestamp
  } = useTableFilters();

  const [spend, setSpend] = useState<number | null>(null);
  const [spendLoading, setSpendLoading] = useState(true);

  useEffect(() => {
    if (forbidden) return;
    let cancelled = false;
    setSpendLoading(true);
    memberSpend({
      user_id: member,
      token_name: tokenName,
      model_name: modelName,
      x_request_id: xRequestId,
      x_response_id: xResponseId,
      start_timestamp: startTimestamp,
      end_timestamp: endTimestamp
    }).then((result) => {
      if (cancelled) return;
      // 失败的原因（例如时间范围太长）由下面的表格显示，这里只是不给数字
      setSpend(result.ok ? Number(result.data?.quota) || 0 : null);
      setSpendLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [
    forbidden,
    member,
    tokenName,
    modelName,
    xRequestId,
    xResponseId,
    startTimestamp,
    endTimestamp
  ]);

  const extraParams = useMemo(
    () => (member ? { user_id: member } : undefined),
    [member]
  );

  const selectedMemberText = useMemo(() => {
    if (!member) return null;
    const found = members.find((item) => String(item.id) === member);
    return found ? memberLabel(found) : tr('Member #{id}', { id: member });
  }, [member, members, tr]);

  if (forbidden) return <TeamUnavailable reason="member" />;

  const formattedSpend =
    spend === null ? '-' : formatQuota(spend, quotaPerUnit);

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card className="overflow-hidden rounded-xl border-border/80 shadow-sm">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Coins className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                {tr(
                  member
                    ? 'Spend of this member in the selected period'
                    : 'Spend of all members in the selected period'
                )}
              </p>
              {spendLoading ? (
                <Skeleton className="mt-1.5 h-8 w-28" />
              ) : (
                <p
                  className="mt-1 truncate text-2xl font-bold tabular-nums tracking-tight text-foreground sm:text-3xl"
                  title={formattedSpend}
                >
                  {formattedSpend}
                </p>
              )}
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {tr(
                  member
                    ? 'Follows the filters below.'
                    : 'Follows the filters below. Without a member selected, the period can be at most 31 days.'
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:self-start">
            {selectedMemberText ? (
              <div className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/[0.06] py-1 pl-2.5 pr-1 text-xs font-medium text-foreground">
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span
                  className="max-w-[180px] truncate"
                  title={selectedMemberText}
                >
                  {selectedMemberText}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void setMember(null)}
                  aria-label={tr('Clear member filter')}
                  className="h-5 w-5 rounded-md p-0 text-muted-foreground hover:bg-primary/10 hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {tr('Up to 31 days')}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive" className="rounded-xl">
          <AlertDescription>{tr(error)}</AlertDescription>
        </Alert>
      )}

      <LogTable
        endpoint="/api/sub-user/logs"
        extraParams={extraParams}
        maxPageSize={MEMBER_PAGE_MAX}
        filterSlot={
          <MemberFilter
            members={members}
            member={member}
            setMember={setMember}
          />
        }
        extraFilterActive={!!member}
        onResetFilters={() => void setMember(null)}
      />
    </div>
  );
}
