'use client';

import { useEffect, useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';

import { Plus, Settings2, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useLocale } from '@/components/providers/locale-provider';

export default function ChannelPageHeader({
  total,
  canEditSettings
}: {
  total?: number;
  canEditSettings: boolean;
}) {
  const { t } = useLocale();
  const [retryTimes, setRetryTimes] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const loadRetryTimes = async () => {
      try {
        const response = await fetch('/api/channel/ops', {
          signal: controller.signal,
          cache: 'no-store'
        });
        if (!response.ok) return;
        const result = await response.json();
        const value = result.data?.retry_times;
        if (result.success && Number.isInteger(value) && value >= 0) {
          setRetryTimes(value);
        }
      } catch {
        // The channel list remains usable if operational settings are unavailable.
      }
    };
    void loadRetryTimes();
    return () => controller.abort();
  }, []);

  const labels = t.channelPage;
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
          {labels.title}
          {total !== undefined && (
            <span className="rounded-md bg-primary/10 px-2 py-0.5 text-sm font-medium tabular-nums text-primary">
              {total.toLocaleString()}
            </span>
          )}
        </h1>
        <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
          {labels.description}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {canEditSettings ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="gap-2 px-2.5"
                aria-label={labels.retrySettings}
              >
                <Settings2 className="size-4" />
                <span className="hidden sm:inline">{labels.retrySettings}</span>
                <ChevronDown className="hidden size-3.5 text-muted-foreground sm:block" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem asChild>
                <Link
                  className="justify-between"
                  href="/dashboard/setting#retry-count"
                >
                  {labels.maxRetries}
                  <span className="tabular-nums text-muted-foreground">
                    {retryTimes ?? '—'}
                  </span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/setting#retry-keywords">
                  {labels.retryKeywords}
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          retryTimes !== null && (
            <span className="text-xs text-muted-foreground">
              {labels.maxRetries} {retryTimes}
            </span>
          )
        )}
        <Button asChild className="gap-1.5 px-3">
          <Link href="/dashboard/channel/create">
            <Plus className="size-4" />
            {labels.addNew}
          </Link>
        </Button>
      </div>
    </header>
  );
}
