'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { Icons } from '@/components/icons';
import { useText } from '@/components/locale-text';
import { isCurrentLink, type NavGroup } from '@/constants/data';
import { useAccountAccess } from '@/hooks/use-account-access';
import { visibleNavItems } from '@/lib/team';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from './ui/tooltip';

interface DashboardNavProps {
  items: NavGroup[];
  minimized?: boolean;
  onNavigate?: () => void;
}

export function DashboardNav({
  items,
  minimized = false,
  onNavigate
}: DashboardNavProps) {
  const path = usePathname();
  const tr = useText();
  const access = useAccountAccess();
  const activeLink = useRef<HTMLAnchorElement>(null);

  // 矮屏或管理员菜单较长，直达子页面时也要能看到当前入口。
  useEffect(() => {
    activeLink.current?.scrollIntoView({ block: 'nearest' });
  }, [path, minimized, access.role, access.canManageTeam]);

  return (
    <nav
      aria-label={tr('Console navigation')}
      className={minimized ? 'space-y-3' : 'space-y-5'}
    >
      <TooltipProvider delayDuration={180}>
        {items.map((group) => {
          const links = visibleNavItems(group.items, access);
          if (!links.length) return null;

          return (
            <section
              key={group.title}
              aria-label={tr(group.title)}
              className={cn(
                minimized && 'border-t pt-3 first:border-0 first:pt-0'
              )}
            >
              {!minimized && (
                <h2 className="mb-1.5 px-3 text-xs font-medium text-muted-foreground">
                  {tr(group.title)}
                </h2>
              )}
              <div className="space-y-0.5">
                {links.map(({ title, icon, href }) => {
                  const Icon = Icons[icon];
                  const active = isCurrentLink(path, href);
                  const link = (
                    <Link
                      key={href}
                      ref={active ? activeLink : undefined}
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex min-h-9 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        minimized && 'justify-center px-0',
                        active
                          ? 'bg-primary/10 font-semibold text-primary ring-1 ring-inset ring-primary/15'
                          : 'text-foreground/85 hover:bg-accent hover:text-foreground'
                      )}
                    >
                      <Icon
                        className="h-[17px] w-[17px] shrink-0"
                        strokeWidth={active ? 2 : 1.8}
                        aria-hidden
                      />
                      <span className={minimized ? 'sr-only' : undefined}>
                        {tr(title)}
                      </span>
                      {!minimized && !href.startsWith('/dashboard') && (
                        <ArrowUpRight
                          className="ml-auto h-3.5 w-3.5 text-muted-foreground"
                          aria-hidden
                        />
                      )}
                    </Link>
                  );

                  return minimized ? (
                    <Tooltip key={href}>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right" sideOffset={10}>
                        {tr(title)}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  );
                })}
              </div>
            </section>
          );
        })}
      </TooltipProvider>
    </nav>
  );
}
