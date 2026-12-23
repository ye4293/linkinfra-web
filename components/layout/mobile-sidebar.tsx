'use client';

import { useState } from 'react';
import { PanelLeft } from 'lucide-react';
import { DashboardNav } from '@/components/dashboard-nav';
import { useText } from '@/components/locale-text';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger
} from '@/components/ui/sheet';
import { navItems } from '@/constants/data';

export function MobileSidebar() {
  const [open, setOpen] = useState(false);
  const tr = useText();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={tr('Console navigation')}
          className="-ml-1 grid size-8 place-items-center rounded-md hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PanelLeft className="size-5" aria-hidden />
        </button>
      </SheetTrigger>
      <SheetContent
        side="left"
        className="max-w-xs overflow-y-auto overscroll-contain px-3 pb-8 pt-5"
        aria-describedby={undefined}
      >
        <SheetTitle className="sr-only">{tr('Console navigation')}</SheetTitle>
        <DashboardNav items={navItems} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
