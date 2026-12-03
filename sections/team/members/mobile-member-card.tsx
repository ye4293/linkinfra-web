'use client';

import Link from 'next/link';
import { ArrowUpFromLine, ScrollText } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  TeamMember,
  USER_STATUS_ENABLED,
  formatQuota,
  memberInitials
} from '@/lib/team';
import { cn } from '@/lib/utils';
import { renderNumber } from '@/utils/render';
import { MemberAction, MemberActionsMenu } from './member-actions-menu';

interface MobileMemberCardProps {
  member: TeamMember;
  quotaPerUnit: number;
  busy: boolean;
  onAction: (kind: MemberAction, member: TeamMember) => void;
  onEnable: (member: TeamMember) => void;
}

export function MobileMemberCard({
  member,
  quotaPerUnit,
  busy,
  onAction,
  onEnable
}: MobileMemberCardProps) {
  const tr = useText();
  const enabled = member.status === USER_STATUS_ENABLED;
  const displayName = member.display_name?.trim();
  const initials = memberInitials(member.username, displayName);
  const formattedBalance = formatQuota(member.quota, quotaPerUnit);
  const formattedSpend = formatQuota(member.used_quota, quotaPerUnit);

  return (
    <Card className="overflow-hidden rounded-xl border-border/80 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              data-initials={initials}
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold tracking-tight ring-1 ring-inset before:content-[attr(data-initials)]',
                enabled
                  ? 'bg-primary/10 text-primary ring-primary/20'
                  : 'bg-muted text-muted-foreground ring-border'
              )}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="max-w-[160px] truncate text-sm font-semibold text-foreground"
                  title={member.username}
                >
                  {member.username}
                </span>
                {enabled ? (
                  <Badge
                    variant="outline"
                    className="h-5 border-emerald-500/35 bg-emerald-500/[0.08] px-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    <span className="mr-1 h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {tr('Active')}
                  </Badge>
                ) : (
                  <Badge
                    variant="secondary"
                    className="h-5 border border-border/60 px-1.5 text-[11px] font-medium text-muted-foreground"
                  >
                    {tr('Disabled')}
                  </Badge>
                )}
              </div>
              {displayName && displayName !== member.username && (
                <p
                  className="mt-0.5 truncate text-xs text-muted-foreground"
                  title={displayName}
                >
                  {displayName}
                </p>
              )}
            </div>
          </div>

          <MemberActionsMenu
            member={member}
            busy={busy}
            onAction={onAction}
            onEnable={onEnable}
          />
        </div>

        <dl className="mt-3.5 grid grid-cols-3 gap-2 rounded-lg border border-border/60 bg-muted/35 px-3 py-2.5">
          <div className="min-w-0">
            <dt className="truncate text-[11px] text-muted-foreground">
              {tr('Balance')}
            </dt>
            <dd
              className={cn(
                'mt-0.5 truncate text-sm font-semibold tabular-nums',
                member.quota < 0 ? 'text-destructive' : 'text-foreground'
              )}
              title={formattedBalance}
            >
              {formattedBalance}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="truncate text-[11px] text-muted-foreground">
              {tr('Total spend')}
            </dt>
            <dd
              className="mt-0.5 truncate text-sm font-semibold tabular-nums text-foreground"
              title={formattedSpend}
            >
              {formattedSpend}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="truncate text-[11px] text-muted-foreground">
              {tr('Requests')}
            </dt>
            <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-foreground">
              {renderNumber(member.request_count || 0)}
            </dd>
          </div>
        </dl>

        <div className="mt-3 flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 flex-1 gap-1.5 rounded-lg text-xs"
            onClick={() => onAction('allocate', member)}
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" />
            {tr('Allocate balance')}
          </Button>
          <Button
            asChild
            variant="secondary"
            size="sm"
            className="h-8 flex-1 gap-1.5 rounded-lg text-xs"
          >
            <Link href={`/dashboard/team/logs?member=${member.id}`}>
              <ScrollText className="h-3.5 w-3.5" />
              {tr('View usage')}
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
