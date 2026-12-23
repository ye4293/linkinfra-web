'use client';

import { useCallback, useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryStates } from 'nuqs';
import { searchParams } from '@/lib/searchparams';

const { q, status, type, page, limit } = searchParams;
const filters = { q, status, type, page, limit };

export function useTableFilters() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The server page owns the result and all counts. Change page and filters
  // together so a filter never requests the previous page first.
  const [query, update] = useQueryStates(filters, {
    shallow: false,
    clearOnDefault: true,
    startTransition
  });
  const refresh = useCallback(() => {
    startTransition(() => router.refresh());
  }, [router]);

  useEffect(() => {
    if (sessionStorage.getItem('channel_list_refresh')) {
      sessionStorage.removeItem('channel_list_refresh');
      refresh();
    }
  }, [refresh]);

  return { query, update, pending, refresh };
}
