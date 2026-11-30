'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useText } from '@/components/locale-text';
import { cn } from '@/lib/utils';

const tabs = [
  { href: '/dashboard/team', label: 'Members' },
  { href: '/dashboard/team/logs', label: 'Member usage' },
  { href: '/dashboard/team/transfers', label: 'Balance history' }
];

/** 团队三个页面之间的切换。做成链接而不是页内的页签：每个页面的筛选条件各自存在地址栏里，互不干扰。 */
export function TeamTabs() {
  const tr = useText();
  const pathname = usePathname();
  return (
    <nav
      aria-label={tr('Team sections')}
      className="inline-flex h-10 max-w-full items-center gap-1 overflow-x-auto rounded-md bg-muted p-1 text-muted-foreground"
    >
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium transition-all',
              active
                ? 'bg-background text-foreground shadow-sm'
                : 'hover:text-foreground'
            )}
          >
            {tr(tab.label)}
          </Link>
        );
      })}
    </nav>
  );
}
