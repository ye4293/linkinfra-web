'use client';

import Link from 'next/link';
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
  ScrollText,
  Trash2
} from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { TeamMember, USER_STATUS_ENABLED } from '@/lib/team';

export type MemberAction =
  | 'allocate'
  | 'reclaim'
  | 'edit'
  | 'password'
  | 'disable'
  | 'remove';

interface MemberActionsMenuProps {
  member: TeamMember;
  busy: boolean;
  onAction: (kind: MemberAction, member: TeamMember) => void;
  onEnable: (member: TeamMember) => void;
}

export function MemberActionsMenu({
  member,
  busy,
  onAction,
  onEnable
}: MemberActionsMenuProps) {
  const tr = useText();
  const enabled = member.status === USER_STATUS_ENABLED;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-8 w-8 shrink-0 rounded-lg p-0 text-muted-foreground hover:text-foreground"
          disabled={busy}
          aria-label={tr('Actions for {name}', {
            name: member.username
          })}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <MoreHorizontal className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="truncate text-xs text-muted-foreground">
          {tr('Actions')}
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={() => onAction('allocate', member)}>
          <ArrowUpFromLine className="mr-2 h-4 w-4 text-muted-foreground" />
          {tr('Allocate balance')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction('reclaim', member)}>
          <ArrowDownToLine className="mr-2 h-4 w-4 text-muted-foreground" />
          {tr('Reclaim balance')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={`/dashboard/team/logs?member=${member.id}`}>
            <ScrollText className="mr-2 h-4 w-4 text-muted-foreground" />
            {tr('View usage')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/dashboard/team/transfers?member=${member.id}`}>
            <History className="mr-2 h-4 w-4 text-muted-foreground" />
            {tr('View balance history')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onAction('edit', member)}>
          <Pencil className="mr-2 h-4 w-4 text-muted-foreground" />
          {tr('Edit display name')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onAction('password', member)}>
          <KeyRound className="mr-2 h-4 w-4 text-muted-foreground" />
          {tr('Reset password')}
        </DropdownMenuItem>
        {enabled ? (
          <DropdownMenuItem onClick={() => onAction('disable', member)}>
            <Ban className="mr-2 h-4 w-4 text-muted-foreground" />
            {tr('Disable')}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => onEnable(member)}>
            <CircleCheck className="mr-2 h-4 w-4 text-muted-foreground" />
            {tr('Enable')}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => onAction('remove', member)}
          className="text-destructive focus:text-destructive"
        >
          <Trash2 className="mr-2 h-4 w-4" />
          {tr('Remove member')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
