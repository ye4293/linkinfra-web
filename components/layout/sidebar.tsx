'use client';

import { ChevronLeft } from 'lucide-react';
import { DashboardNav } from '@/components/dashboard-nav';
import { useText } from '@/components/locale-text';
import { navItems } from '@/constants/data';
import { useSidebar } from '@/hooks/useSidebar';
import { cn } from '@/lib/utils';

export default function Sidebar({ className }: { className?: string }) {
  const { isMinimized, toggle } = useSidebar();
  const tr = useText();

  return (
    <aside
      className={cn(
        'relative hidden h-full flex-none border-r bg-muted/25 motion-safe:transition-[width] md:block',
        isMinimized ? 'w-16' : 'w-56 lg:w-60 xl:w-64',
        className
      )}
    >
      <button
        type="button"
        aria-label={tr(isMinimized ? 'Expand sidebar' : 'Collapse sidebar')}
        aria-expanded={!isMinimized}
        onClick={toggle}
        className="absolute -right-3 top-5 z-20 grid size-6 place-items-center rounded-full border bg-card text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronLeft
          className={cn('size-4', isMinimized && 'rotate-180')}
          aria-hidden
        />
      </button>
      <div className="h-full overflow-y-auto overscroll-contain px-3 pb-4 pt-6">
        <DashboardNav items={navItems} minimized={isMinimized} />
      </div>
    </aside>
  );
}
