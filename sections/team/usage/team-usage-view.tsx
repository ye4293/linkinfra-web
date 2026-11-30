'use client';

import { useEffect, useMemo, useState } from 'react';
import { Coins } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatQuota } from '@/lib/team';
import LogTable from '@/sections/log/tables';
import { useTableFilters } from '@/sections/log/tables/use-table-filters';
import { MEMBER_PAGE_MAX, memberSpend } from '../api';
import { useQuotaPerUnit, useTeamMembers } from '../hooks';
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

  if (forbidden) return <TeamUnavailable reason="member" />;

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex items-start justify-between p-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              {tr(
                member
                  ? 'Spend of this member in the selected period'
                  : 'Spend of all members in the selected period'
              )}
            </p>
            {spendLoading ? (
              <Skeleton className="mt-2 h-8 w-24" />
            ) : (
              <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight">
                {spend === null ? '-' : formatQuota(spend, quotaPerUnit)}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {tr(
                member
                  ? 'Follows the filters below.'
                  : 'Follows the filters below. Without a member selected, the period can be at most 31 days.'
              )}
            </p>
          </div>
          <Coins className="h-4 w-4 text-muted-foreground" />
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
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
