'use client';

import { searchParams } from '@/lib/searchparams';
import { useQueryState } from 'nuqs';
import { useCallback, useMemo } from 'react';
import { MEMBER_PAGE_MAX } from '../api';

export const MEMBER_STATUS_OPTIONS = [
  { value: '1', label: 'Active' },
  { value: '2', label: 'Disabled' }
];

/** 成员列表的筛选和分页，存在地址栏里。数据由页面自己在浏览器里取，所以用 shallow。 */
export function useMemberFilters() {
  const [searchQuery, setSearchQuery] = useQueryState(
    'q',
    searchParams.q.withOptions({ shallow: true }).withDefault('')
  );
  const [statusFilter, setStatusFilter] = useQueryState(
    'status',
    searchParams.status.withOptions({ shallow: true }).withDefault('')
  );
  const [page, setPage] = useQueryState(
    'page',
    searchParams.page.withOptions({ shallow: true }).withDefault(1)
  );
  const [pageSize, setPageSize] = useQueryState(
    'limit',
    searchParams.limit.withOptions({ shallow: true }).withDefault(10)
  );

  const resetFilters = useCallback(() => {
    setSearchQuery(null);
    setStatusFilter(null);
    setPage(1);
  }, [setSearchQuery, setStatusFilter, setPage]);

  const isAnyFilterActive = useMemo(
    () => !!searchQuery || !!statusFilter,
    [searchQuery, statusFilter]
  );

  return {
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    page,
    setPage,
    // 地址栏里的每页条数可能比接口的上限大：按上限算，否则接口只返回上限那么多条，
    // 页数却按更大的数算，后面的成员翻不到。
    pageSize: Math.min(pageSize, MEMBER_PAGE_MAX),
    setPageSize,
    resetFilters,
    isAnyFilterActive
  };
}
