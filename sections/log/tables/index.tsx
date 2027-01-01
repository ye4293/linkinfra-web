'use client';
import { loadLogPage, LogPage } from '@/lib/log-page';
import { logText, modelPrices } from '@/lib/log-details';
import { LogDetails } from './log-details';
import { csvCell, collectLogs } from '@/lib/log-export';
import { toast } from 'sonner';

import { DataTable } from '@/components/ui/table/data-table';
import { DataTableSingleFilterBox } from '@/components/ui/table/data-table-single-filter-box';
import { DataTableResetFilter } from '@/components/ui/table/data-table-reset-filter';
// import { DataTableSearch } from '@/components/ui/table/data-table-search';
import { DateTimeRangePicker } from '@/components/datetime-range-picker';
import { LogStat } from '@/lib/types/log';
import { LOG_OPTIONS } from '@/constants';
import {
  columns,
  formatTokenSpeed,
  getTokenSpeedValue,
  LogType,
  parseBillingDetails,
  getLogTokens
} from './columns';
import { useTableFilters } from './use-table-filters';
import { useSession } from 'next-auth/react';
import React, { useState, useEffect } from 'react';
import { useScreenSize } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  X,
  Loader2
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@/components/ui/tooltip';

import { Sheet, SheetContent } from '@/components/ui/sheet';
import { ModelLogo } from '@/sections/model-plaza/components/provider-logo';
import dayjs from 'dayjs';
import { useLocale } from '@/components/providers/locale-provider';
import { LocaleText } from '@/components/locale-text';

// 处理配额
const processQuota = (quota: number) => {
  const processedQuota = (quota / 500000).toFixed(6);
  return `$${parseFloat(processedQuota)}`;
};

const MobileLogCard = ({
  row: log,
  open
}: {
  row: LogStat;
  open: () => void;
}) => {
  const { lang } = useLocale();
  const tokens = getLogTokens(log);
  return (
    <button
      type="button"
      onClick={open}
      className="block w-full rounded-xl border bg-card p-4 text-left text-sm shadow-sm transition hover:border-primary/40"
    >
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {dayjs(log.created_at * 1000).format('YYYY-MM-DD HH:mm:ss')}
        </span>
        <LogType log={log} />
      </div>
      <div className="my-3 flex items-center gap-2">
        {log.model_name && (
          <ModelLogo
            name={log.model_name}
            provider={log.source || log.model_name}
          />
        )}
        <span className="min-w-0 flex-1 break-all font-semibold">
          {log.model_name || 'ID ' + log.id}
        </span>
        <span className="font-semibold tabular-nums">
          {processQuota(log.quota)}
        </span>
      </div>
      <div className="truncate text-xs text-muted-foreground">
        {[log.source, log.token_name, log.username].filter(Boolean).join(' · ')}
      </div>
      <div className="my-3 flex flex-wrap justify-between gap-2 border-y py-2 text-xs tabular-nums">
        <span>
          {tokens.prompt.toLocaleString()} →{' '}
          {tokens.completion.toLocaleString()} tokens
        </span>
        <span>
          {log.duration > 0 ? log.duration.toFixed(2) + 's' : '—'} ·{' '}
          {formatTokenSpeed(log)}
        </span>
        {(tokens.cacheRead > 0 || tokens.cacheWrite > 0) && (
          <span className="w-full text-muted-foreground">
            {lang === 'zh' ? '缓存' : 'Cache'} ↓{' '}
            {tokens.cacheRead.toLocaleString()} ↑{' '}
            {tokens.cacheWrite.toLocaleString()}
          </span>
        )}
      </div>
      <span className="flex items-center justify-between text-xs text-primary">
        {lang === 'zh' ? '查看详情' : 'View details'}
        <ChevronRight size={15} />
      </span>
    </button>
  );
};

export interface LogTableProps {
  /**
   * 查哪个接口（后端的路径）。不传时按角色决定：管理员查全部日志，其他人查自己的。
   * 传了之后按普通用户的口径显示：没有渠道和详情两列，没有按渠道、按用户名的筛选。
   */
  endpoint?: string;
  /** 每次请求都带上的额外参数，例如成员筛选的 user_id。 */
  extraParams?: Record<string, string>;
  /**
   * 接口每页最多返回多少条。传了之后每页条数不超过它，也不提供“导出全部”
   * （导出全部是按一万条一页取的）。
   */
  maxPageSize?: number;
  /** 放在筛选区最后一行开头的内容，例如成员下拉框。 */
  filterSlot?: React.ReactNode;
  /** filterSlot 里的筛选是否生效，决定“重置筛选”按钮是否显示。 */
  extraFilterActive?: boolean;
  /** 点“重置筛选”时一并调用，用来清掉 filterSlot 里的筛选。 */
  onResetFilters?: () => void;
}

// 不传任何参数时与原来完全一样（/dashboard/log 就是这样用的）。
export default function LogTable({
  endpoint,
  extraParams,
  maxPageSize,
  filterSlot,
  extraFilterActive = false,
  onResetFilters
}: LogTableProps = {}) {
  const { data: session } = useSession();
  const { width, isTablet } = useScreenSize();
  const compact = width > 0 && width < 768;

  const [selected, setSelected] = useState<LogStat | null>(null);
  const [result, setResult] = useState<LogPage>();
  const [refresh, setRefresh] = useState(0);
  const logData = React.useMemo(() => result?.list ?? [], [result?.list]);
  const selectedIndex = selected ? logData.indexOf(selected) : -1;
  const [isFetching, setIsFetching] = useState(true);
  // 接口返回的筛选错误或网络错误
  const [fetchError, setFetchError] = useState<string | null>(null);

  const scoped = !!endpoint;
  // 调用方每次渲染传进来的对象都是新的，转成字符串之后才能放进依赖数组
  const extraQuery = new URLSearchParams(extraParams ?? {}).toString();

  const admin = !scoped && [10, 100].includes(Number(session?.user?.role));
  const { lang } = useLocale();
  const [advanced, setAdvanced] = useState(false);
  const filterColumns = React.useMemo(
    () =>
      columns.filter(
        (item) =>
          item.id !== 'select' &&
          (admin || !['channel', 'retry'].includes(item.id ?? ''))
      ),
    [admin]
  );

  const {
    tokenName,
    setTokenName,
    modelName,
    setModelName,
    channelId,
    setChannelId,
    userName,
    setUserName,
    xRequestId,
    setXRequestId,
    xResponseId,
    setXResponseId,
    typeFilter,
    setTypeFilter,
    isAnyFilterActive,
    resetFilters,
    page,
    setPage,
    pageSize: selectedPageSize,
    setPageSize,
    dateTimeRange,
    setDateTimeRange,
    startTimestamp,
    endTimestamp
  } = useTableFilters();
  // 地址栏里的每页条数可能比接口的上限大（从别的页面带过来的），按上限算，
  // 否则接口只返回上限那么多条，页数却按更大的数算。
  const pageSize = maxPageSize
    ? Math.min(selectedPageSize, maxPageSize)
    : selectedPageSize;
  const pageSizeOptions = React.useMemo(
    () =>
      [10, 50, 100, 500].filter((size) => !maxPageSize || size <= maxPageSize),
    [maxPageSize]
  );

  // 本地状态用于输入框
  const [localTokenName, setLocalTokenName] = useState(tokenName || '');
  const [localModelName, setLocalModelName] = useState(modelName || '');
  const [localChannelId, setLocalChannelId] = useState(channelId || '');
  const [localUserName, setLocalUserName] = useState(userName || '');
  const [localXRequestId, setLocalXRequestId] = useState(xRequestId || '');
  const [localXResponseId, setLocalXResponseId] = useState(xResponseId || '');

  // 同步 URL 参数到本地状态
  useEffect(() => {
    setLocalTokenName(tokenName || '');
  }, [tokenName]);
  useEffect(() => {
    setLocalModelName(modelName || '');
  }, [modelName]);
  useEffect(() => {
    setLocalChannelId(channelId || '');
  }, [channelId]);
  useEffect(() => {
    setLocalUserName(userName || '');
  }, [userName]);
  useEffect(() => {
    setLocalXRequestId(xRequestId || '');
  }, [xRequestId]);
  useEffect(() => {
    setLocalXResponseId(xResponseId || '');
  }, [xResponseId]);

  const userId = session?.user?.id;
  const userApi = endpoint ?? (admin ? '/api/log' : '/api/log/self');
  const params = new URLSearchParams({
    page: String(page),
    pagesize: String(pageSize)
  });
  if (tokenName) params.set('token_name', tokenName);
  if (modelName) params.set('model_name', modelName);
  // 指定了 endpoint 时没有这两个筛选框，地址栏里残留的值也不带
  if (channelId && admin) params.set('channel', channelId);
  if (userName && admin) params.set('username', userName);
  if (xRequestId) params.set('x_request_id', xRequestId);
  if (xResponseId) params.set('x_response_id', xResponseId);
  if (typeFilter) params.set('type', typeFilter);
  if (startTimestamp) params.set('start_timestamp', startTimestamp);
  if (endTimestamp) params.set('end_timestamp', endTimestamp);
  new URLSearchParams(extraQuery).forEach((value, key) =>
    params.set(key, value)
  );

  const query = userApi + '?' + params.toString();
  useEffect(() => {
    setSelected(null);
    setResult(undefined);
    setFetchError(null);
    if (!userId) {
      setIsFetching(false);
      return;
    }
    const controller = new AbortController();
    setIsFetching(true);
    loadLogPage(
      query,
      !scoped,
      controller.signal,
      (page) => {
        setResult(page);
        setIsFetching(false);
      },
      (total) => setResult((prev) => prev && { ...prev, total })
    ).catch((error) => {
      if (controller.signal.aborted) return;
      setIsFetching(false);
      setFetchError(
        error?.name === 'TimeoutError'
          ? 'Request timed out. Please retry.'
          : error?.message || 'Failed to load logs.'
      );
    });
    return () => controller.abort();
  }, [userId, query, scoped, refresh]);

  // 统一搜索处理函数
  const handleSearch = () => {
    if (
      page === 1 &&
      tokenName === localTokenName &&
      modelName === localModelName &&
      channelId === localChannelId &&
      userName === localUserName &&
      xRequestId === localXRequestId &&
      xResponseId === localXResponseId
    ) {
      setRefresh((value) => value + 1);
      return;
    }
    setPage(1);
    setTokenName(localTokenName || null);
    setModelName(localModelName || null);
    setChannelId(localChannelId || null);
    setUserName(localUserName || null);
    setXRequestId(localXRequestId || null);
    setXResponseId(localXResponseId || null);
  };

  // 处理回车键
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  // 导出CSV功能
  const exportToCSV = React.useCallback(
    (data: LogStat[], filename: string) => {
      const headers = [
        'Time',
        'Channel',
        'User',
        'Token',
        'Type',
        'Model',
        'Prompt Tokens',
        'Completion Tokens',
        'Cache Read Tokens',
        'Cache Write Tokens',
        'Speed (t/s)',
        'Quota',
        'Duration',
        'X-Request-ID',
        'X-Response-ID',
        'Details'
      ];

      const csvContent = [
        headers.join(','),
        ...data.map((row) => {
          const tokenSpeed = getTokenSpeedValue(row);
          const tokens = getLogTokens(row);

          return [
            new Date(row.created_at * 1000).toISOString(),
            admin ? row.channel : '',
            row.username || '',
            row.token_name || '',
            row.type,
            row.model_name || '',
            row.prompt_tokens,
            row.completion_tokens,
            tokens.cacheRead,
            tokens.cacheWrite,
            tokenSpeed > 0 ? tokenSpeed.toFixed(2) : '',
            row.quota,
            row.duration,
            row.x_request_id || '',
            row.x_response_id || '',
            admin
              ? logText(row, parseBillingDetails(row)).csv
              : modelPrices(parseBillingDetails(row), row).summary
          ]
            .map(csvCell)
            .join(',');
        })
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      URL.revokeObjectURL(link.href);
    },
    [admin]
  );

  // 导出当前页面数据
  const exportCurrentPage = React.useCallback(() => {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
    exportToCSV(logData, `logs-page-${page}-${timestamp}.csv`);
  }, [logData, page, exportToCSV]);

  const [exporting, setExporting] = useState(false);
  const exportAllData = React.useCallback(async () => {
    setExporting(true);
    try {
      const pageSizePerRequest = 10000;
      // 沿用与当前页一致的筛选条件，导出始终请求带完整总数的接口。
      const fetchPage = async (page: number) => {
        const url = new URL(query, window.location.origin);
        url.searchParams.set('page', String(page));
        url.searchParams.set('pagesize', String(pageSizePerRequest));
        const res = await fetch(url, {
          credentials: 'include',
          cache: 'no-store'
        });

        const { data, success } = await res.json();
        if (
          !res.ok ||
          !success ||
          !Array.isArray(data?.list) ||
          !Number.isSafeInteger(data.total)
        )
          throw new Error('Invalid log response');
        return { list: data.list as LogStat[], total: data.total as number };
      };
      const allLogData = await collectLogs(fetchPage, pageSizePerRequest);
      const timestamp = new Date()
        .toISOString()
        .slice(0, 19)
        .replace(/:/g, '-');
      exportToCSV(allLogData, `logs-all-${timestamp}.csv`);

      toast.success(
        lang === 'zh'
          ? '已导出 ' + allLogData.length + ' 条日志'
          : allLogData.length + ' logs exported'
      );
    } catch {
      toast.error(
        lang === 'zh'
          ? '导出失败，请刷新后重试'
          : 'Export failed. Refresh and try again.'
      );
    } finally {
      setExporting(false);
    }
  }, [lang, query, exportToCSV]);

  // 处理页面大小变化，重置到第一页
  const handlePageSizeChange = React.useCallback(
    (newPageSize: number) => {
      // 使用 startTransition 来批量更新状态，避免多次触发useEffect
      React.startTransition(() => {
        setPageSize(newPageSize);
        setPage(1);
      });
    },
    [setPageSize, setPage]
  );

  // 打开抽屉和在搜索框输入时，不重复渲染整页表格。
  const visibleRows = React.useMemo(() => {
    const {
      list: logData,
      total: totalData,
      has_more: hasMore
    } = result ?? { list: [], total: null, has_more: false };
    return !compact ? (
      <div className="hidden md:block [&_td]:px-2.5 [&_td]:tabular-nums [&_th]:px-2.5 [&_th]:text-xs [&_th]:text-muted-foreground [&_thead]:bg-muted/50">
        <DataTable
          scrollMode="page"
          columns={filterColumns}
          data={logData}
          totalItems={totalData}
          hasMore={hasMore}
          currentPage={page}
          pageSize={pageSize}
          setCurrentPage={setPage}
          setPageSize={handlePageSizeChange}
          pageSizeOptions={pageSizeOptions}
          showColumnToggle={true}
          initialColumnVisibility={{
            // 默认隐藏的列
            x_request_id: false,
            x_response_id: false,
            // 根据屏幕尺寸智能隐藏列
            ...(isTablet
              ? {
                  // 平板端：隐藏部分次要列
                  tokens: false,
                  retry: false
                }
              : {})
          }}
          minWidth="100%"
          toolbarLabel={
            <span className="text-sm text-muted-foreground">
              {totalData === null
                ? lang === 'zh'
                  ? '日志'
                  : 'Logs'
                : lang === 'zh'
                ? '共 ' + totalData.toLocaleString() + ' 条日志'
                : totalData.toLocaleString() + ' logs'}
            </span>
          }
          onRowOpen={setSelected}
        />
      </div>
    ) : (
      <div className="space-y-4 md:hidden">
        {logData.length > 0 ? (
          logData.map((row) => (
            <MobileLogCard
              key={row.id}
              row={row}
              open={() => setSelected(row)}
            />
          ))
        ) : (
          <div className="py-10 text-center text-muted-foreground">
            No results found.
          </div>
        )}

        {/* Mobile Pagination */}
        <div className="flex items-center justify-between border-t pt-4">
          <div className="text-sm text-muted-foreground">
            {totalData !== null && 'Total ' + totalData}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page <= 1}
            >
              Prev
            </Button>
            <span className="flex items-center px-2 text-sm">{page}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(page + 1)}
              disabled={
                totalData === null ? !hasMore : page * pageSize >= totalData
              }
            >
              Next
            </Button>
          </div>
        </div>
      </div>
    );
  }, [
    result,
    compact,
    filterColumns,
    page,
    pageSize,
    setPage,
    handlePageSizeChange,
    pageSizeOptions,
    isTablet,
    lang
  ]);

  return (
    <div className="space-y-4">
      {/* 移动端优化的筛选器布局 */}
      <div className="space-y-3 rounded-xl border bg-card p-4">
        {/* 第一行：主要搜索和导出 */}
        <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
          <div className="relative min-w-0 flex-1">
            <Input
              placeholder={lang === 'zh' ? '令牌名称' : 'Token name'}
              value={localTokenName}
              onChange={(e) => setLocalTokenName(e.target.value)}
              onKeyDown={handleKeyDown}
              className="pr-8"
            />
            {localTokenName && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLocalTokenName('')}
                className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0 hover:bg-gray-100"
              >
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>
          <div className="relative min-w-0 flex-1">
            <Input
              placeholder={lang === 'zh' ? '模型名称' : 'Model name'}
              value={localModelName}
              onChange={(e) => setLocalModelName(e.target.value)}
              onKeyDown={handleKeyDown}
              className="pr-8"
            />
            {localModelName && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLocalModelName('')}
                className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0 hover:bg-gray-100"
              >
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>

          {/* 统一查询按钮 */}
          <div className="flex-shrink-0">
            <Button
              onClick={handleSearch}
              disabled={isFetching}
              className="w-full gap-2"
            >
              {isFetching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span className="inline">
                {isFetching ? 'Searching...' : 'Search'}
              </span>
            </Button>
          </div>

          <div className="flex-shrink-0">
            <DropdownMenu>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="outline"
                        className="w-full gap-2 text-sm"
                      >
                        <Download className="h-3 w-3 sm:h-4 sm:w-4" />
                        <span className="inline">Export</span>
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Export data</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  disabled={!result}
                  onClick={exportCurrentPage}
                >
                  <div className="flex flex-col gap-1">
                    <span>Export current page</span>
                    <span className="text-xs text-muted-foreground">
                      {logData.length} records on this page
                    </span>
                  </div>
                </DropdownMenuItem>
                {!maxPageSize && (
                  <DropdownMenuItem
                    disabled={exporting}
                    onClick={exportAllData}
                  >
                    <div className="flex flex-col gap-1">
                      <span>Export all matching records</span>
                      <span className="text-xs text-muted-foreground">
                        Full dataset with all active filters applied
                      </span>
                    </div>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <button
          type="button"
          aria-expanded={advanced}
          className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          onClick={() => setAdvanced((v) => !v)}
        >
          <ChevronDown size={15} className={advanced ? 'rotate-180' : ''} />
          {lang === 'zh' ? '高级筛选' : 'Advanced filters'}
          {[
            xRequestId,
            xResponseId,
            admin && channelId,
            admin && userName
          ].some(Boolean) && (
            <span className="h-2 w-2 rounded-full bg-primary" />
          )}
        </button>
        {advanced && (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <div className="relative min-w-0 flex-1">
              <Input
                placeholder="Search X-Request-ID..."
                value={localXRequestId}
                onChange={(e) => setLocalXRequestId(e.target.value)}
                onKeyDown={handleKeyDown}
                className="pr-8"
              />
              {localXRequestId && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setLocalXRequestId('')}
                  className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0 hover:bg-gray-100"
                >
                  <X className="h-3 w-3" />
                </Button>
              )}
            </div>
            <div className="relative min-w-0 flex-1">
              <Input
                placeholder="Search X-Response-ID..."
                value={localXResponseId}
                onChange={(e) => setLocalXResponseId(e.target.value)}
                onKeyDown={handleKeyDown}
                className="pr-8"
              />
              {localXResponseId && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setLocalXResponseId('')}
                  className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0 hover:bg-gray-100"
                >
                  <X className="h-3 w-3" />
                </Button>
              )}
            </div>
            {admin && (
              <>
                <div className="relative min-w-0 flex-1">
                  <Input
                    placeholder="Search Channel ID..."
                    value={localChannelId}
                    onChange={(e) => setLocalChannelId(e.target.value)}
                    onKeyDown={handleKeyDown}
                    className="pr-8"
                  />
                  {localChannelId && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setLocalChannelId('')}
                      className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0 hover:bg-gray-100"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                <div className="relative min-w-0 flex-1">
                  <Input
                    placeholder="Search User Name..."
                    value={localUserName}
                    onChange={(e) => setLocalUserName(e.target.value)}
                    onKeyDown={handleKeyDown}
                    className="pr-8"
                  />
                  {localUserName && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setLocalUserName('')}
                      className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0 hover:bg-gray-100"
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* 第三行：过滤器和时间选择 */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-4">
          {filterSlot && <div className="flex-shrink-0">{filterSlot}</div>}
          <div className="flex-shrink-0">
            <DataTableSingleFilterBox
              filterKey="type"
              title="Type"
              options={LOG_OPTIONS}
              setFilterValue={setTypeFilter}
              filterValue={typeFilter}
            />
          </div>
          <div className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1">
            <DateTimeRangePicker
              value={dateTimeRange}
              onValueChange={(newRange) => {
                setDateTimeRange(newRange);
                setPage(1);
              }}
            />
          </div>
          <div className="flex-shrink-0">
            <DataTableResetFilter
              isFilterActive={isAnyFilterActive || extraFilterActive}
              onReset={() => {
                resetFilters();
                onResetFilters?.();
                setPage(1);
                // 本地状态也会因为 useEffect 自动重置，因为 resetFilters 会重置 URL 参数
              }}
            />
          </div>
        </div>
      </div>

      {fetchError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/[0.04] px-4 py-3 text-sm text-destructive"
        >
          <LocaleText>{fetchError}</LocaleText>
        </div>
      )}

      {isFetching && (
        <div role="status" className="space-y-3 rounded-lg border p-4">
          <span className="sr-only">Loading logs</span>
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="h-9 animate-pulse rounded bg-muted/60"
            />
          ))}
        </div>
      )}

      <Sheet
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent
          aria-describedby={undefined}
          className="flex w-full flex-col gap-0 overflow-hidden p-0 data-[state=closed]:duration-150 data-[state=open]:duration-200 dark:border-[#2c3035] dark:bg-[#070a0e] dark:text-[#ecebe9] dark:[--border:213_10%_19%] dark:[--muted-foreground:34_6%_62%] dark:[--muted:210_13%_11%] sm:max-w-3xl"
        >
          {selected && (
            <div key={selected.id} className="min-h-0 flex-1 overflow-y-auto">
              <LogDetails log={selected} admin={admin} />
            </div>
          )}
          {selectedIndex >= 0 && (
            <div className="flex items-center justify-between border-t px-5 py-2 text-sm text-muted-foreground sm:px-6">
              <span className="tabular-nums">
                {selectedIndex + 1} / {logData.length}
              </span>
              <div className="flex gap-2">
                <Button
                  size="icon"
                  variant="outline"
                  className="size-8 rounded-full"
                  aria-label="Previous log"
                  disabled={selectedIndex <= 0}
                  onClick={() => setSelected(logData[selectedIndex - 1])}
                >
                  <ChevronLeft size={16} />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-8 rounded-full"
                  aria-label="Next log"
                  disabled={selectedIndex >= logData.length - 1}
                  onClick={() => setSelected(logData[selectedIndex + 1])}
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      <div hidden={!result}>{visibleRows}</div>
    </div>
  );
}
