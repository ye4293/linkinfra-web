'use client';

import Link from 'next/link';
import { Layers } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLocale } from '@/components/providers/locale-provider';
import { useSystemConfig } from '@/hooks/use-system-config';

export default function SignInLayout({ children }: { children: ReactNode }) {
  const { systemName } = useSystemConfig();
  const { lang, setLang } = useLocale();
  return (
    <main className="relative grid min-h-dvh place-items-center bg-muted/30 px-4 py-10 sm:py-14">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-primary/[0.07] to-transparent"
        aria-hidden
      />
      <div className="relative w-full min-w-0 max-w-[440px] space-y-6">
        <div className="flex items-center justify-between gap-4 px-1">
          <Link
            className="flex min-w-0 items-center gap-2 text-xl font-bold tracking-tight"
            href="/"
          >
            <Layers aria-hidden className="h-6 w-6 shrink-0 text-primary" />
            <span className="truncate">{systemName || 'LinkInfra'}</span>
          </Link>
          <button
            type="button"
            className="rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground hover:bg-background hover:text-foreground"
            onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
          >
            {lang === 'zh' ? 'English' : '中文'}
          </button>
        </div>
        <section className="space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
          {children}
        </section>
      </div>
    </main>
  );
}
