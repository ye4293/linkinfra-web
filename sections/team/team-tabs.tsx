'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, History, Users } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { cn } from '@/lib/utils';

const tabs = [
  { href: '/dashboard/team', label: 'Members', icon: Users },
  { href: '/dashboard/team/logs', label: 'Member usage', icon: Activity },
  { href: '/dashboard/team/transfers', label: 'Balance history', icon: History }
];

/** 团队三个页面之间的切换。做成链接而不是页内的页签：每个页面的筛选条件各自存在地址栏里，互不干扰。 */
export function TeamTabs() {
  const tr = useText();
  const pathname = usePathname();
  return (
    <nav
      aria-label={tr('Team sections')}
      className="flex w-full max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border/70 bg-muted/60 p-1 text-muted-foreground sm:inline-flex sm:w-auto"
    >
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium transition-all sm:flex-initial sm:px-3.5 sm:text-sm',
              active
                ? 'bg-background text-foreground shadow-sm ring-1 ring-border/60'
                : 'text-muted-foreground hover:bg-background/50 hover:text-foreground'
            )}
          >
            <Icon
              aria-hidden="true"
              className={cn(
                'hidden h-3.5 w-3.5 shrink-0 transition-colors sm:block',
                active ? 'text-primary' : 'text-muted-foreground/80'
              )}
            />
            {tr(tab.label)}
          </Link>
        );
      })}
    </nav>
  );
}
