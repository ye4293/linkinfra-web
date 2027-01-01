'use client';
import { retryStopLabel } from '@/lib/log-retry';
import { csvCell, collectLogs } from '@/lib/log-export';
import { toast } from 'sonner';
import { DurationBilling } from '../duration-billing';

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
  parseUsageDetails,
  parseBillingDetails,
  parseLogOther,
  parseRetryHistory,
  getStatusTier,
  RetryAttempt,
  getUsageDetailsLabels,
  UsageDetails,
  getModelMappingInfo,
  getLogTokens,
  usageCountKeys
} from './columns';
import { useTableFilters } from './use-table-filters';
import { useSession } from 'next-auth/react';
import React, { useState, useEffect, useCallback } from 'react';
import { useScreenSize } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import {
  ChevronDown,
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

import { Badge } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { ModelLogo } from '@/sections/model-plaza/components/provider-logo';
import dayjs from 'dayjs';
import { useLocale } from '@/components/providers/locale-provider';
import { LocaleText } from '@/components/locale-text';

// 解析 adminInfo 获取渠道信息
const parseAdminInfo = (log: LogStat): number[] | null => {
  const parsed = parseLogOther(log);
  if (parsed) {
    const info = parsed.admin_info || parsed.adminInfo;
    if (Array.isArray(info) && info.length > 0) return info;
  }
  return null;
};

// 处理配额
const processQuota = (quota: number) => {
  const processedQuota = (quota / 500000).toFixed(6);
  return `$${parseFloat(processedQuota)}`;
};

// 计算模型价格（每 1M tokens 的美元价格）
const getTokenPrice = (ratio: number) => ratio * 2;

// 日志详情抽屉
function LogDetails({ log, admin }: { log: LogStat; admin: boolean }) {
  const { t, lang } = useLocale();
  const ld = t.logDetail;
  const zh = lang === 'zh';
  const total = log.duration || 0;
  const first = log.first_word_latency || 0;
  const tokens = getLogTokens(log);
  const usageDetails = parseUsageDetails(log);
  const billingDetails = parseBillingDetails(log);
  const channelIds = admin ? parseAdminInfo(log) : null;
  const retryHistory = admin ? parseRetryHistory(log) : null;
  const stopLabel = retryStopLabel(
    retryHistory?.[retryHistory.length - 1]?.stop_reason,
    zh
  );
  const labels = getUsageDetailsLabels(ld);

  const getUsageEntries = (details: UsageDetails | null) => {
    if (!details) return [];
    return Object.entries(details)
      .filter(([_, value]) => value !== undefined && value > 0)
      .map(([key, value]) => ({
        key,
        label: labels[key] || key,
        value: value as number
      }));
  };

  const usageEntries = getUsageEntries(usageDetails).filter(
    ({ key }) =>
      ![
        'input_tokens',
        'output_tokens',
        'cache_read_input_tokens',
        'cache_creation_input_tokens',
        'claude_cache_creation_5_m_tokens',
        'claude_cache_creation_1_h_tokens',
        'cache_tokens',
        'cached_tokens',
        'cache_write_tokens'
      ].includes(key)
  );
  const ratio =
    billingDetails?.billing_type === 'token'
      ? billingDetails.model_ratio
      : undefined;
  const unit = (multiplier?: number) =>
    ratio != null && multiplier != null
      ? '$' + Number(getTokenPrice(ratio * multiplier).toFixed(6)) + '/M'
      : '—';
  const hasChannelInfo = channelIds && channelIds.length > 0;
  const hasBillingDetails = billingDetails !== null;

  const readLabel = zh ? '缓存读取' : 'Cache read';
  const writeLabel = zh ? '缓存写入' : 'Cache write';
  const splitWrites = [
    [
      writeLabel + ' · 5m',
      usageDetails?.claude_cache_creation_5_m_tokens,
      unit(billingDetails?.claude_cache_5m_ratio)
    ],
    [
      writeLabel + ' · 1h',
      usageDetails?.claude_cache_creation_1_h_tokens,
      unit(billingDetails?.claude_cache_1h_ratio)
    ]
  ] as const;
  const writes = splitWrites.filter(([, n]) => n && n > 0);
  const metered =
    ratio != null && parseLogOther(log)?.billing_mode !== 'duration';
  return (
    <div className="break-words [overflow-wrap:anywhere]">
      <header className="space-y-3 px-6 py-5 pr-10">
        <SheetTitle className="flex flex-wrap items-center gap-2 break-all text-base">
          {log.model_name && (
            <ModelLogo
              name={log.model_name}
              provider={log.source || log.model_name}
            />
          )}
          {log.model_name || ld.logContent}
          <LogType log={log} />
          {!!log.is_stream && <Badge variant="outline">Stream</Badge>}
        </SheetTitle>
        <div className="space-y-1 break-all font-mono text-xs text-muted-foreground">
          <p>ID {log.id}</p>
          {log.x_request_id && <p>X-Request-ID {log.x_request_id}</p>}
          {log.x_response_id && <p>X-Response-ID {log.x_response_id}</p>}
        </div>
      </header>
      <div className="grid grid-cols-2 gap-px border-y bg-border sm:grid-cols-4">
        {[
          [zh ? '耗时' : 'Duration', total > 0 ? total.toFixed(2) + 's' : '—'],
          [ld.speed, getTokenSpeedValue(log) > 0 ? formatTokenSpeed(log) : '—'],
          [
            'Tokens',
            tokens.prompt.toLocaleString() +
              ' → ' +
              tokens.completion.toLocaleString()
          ],
          [ld.cost, processQuota(log.quota)]
        ].map(([title, value]) => (
          <div key={title} className="min-w-0 bg-background p-3 sm:p-4">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">
              {title}
            </div>
            <div className="mt-1 text-sm font-semibold tabular-nums">
              {value}
            </div>
          </div>
        ))}
      </div>
      <Tabs defaultValue="basic" className="p-5">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="basic">
            {zh ? '基本信息' : 'Basic Info'}
          </TabsTrigger>
          <TabsTrigger value="billing">
            {zh ? '计费与用量' : 'Billing & Usage'}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="basic" className="space-y-5 pt-3">
          {total > 0 && (
            <div className="space-y-3 rounded-xl border p-4 text-xs">
              <div className="flex justify-between font-medium">
                <span>{zh ? '响应耗时' : 'Response timing'}</span>
                {total.toFixed(2)}s
              </div>
              {first > 0 && first <= total && (
                <>
                  <div className="flex h-2 overflow-hidden rounded-full bg-blue-500">
                    <div
                      className="bg-amber-400"
                      style={{ width: (first / total) * 100 + '%' }}
                    />
                  </div>
                  <div className="flex justify-between tabular-nums">
                    <span className="text-amber-600">
                      TTFT {first.toFixed(2)}s
                    </span>
                    <span className="text-blue-500">
                      {zh ? '生成' : 'Generation'} {(total - first).toFixed(2)}s
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
          <dl className="divide-y text-sm">
            {[
              [
                zh ? '记录时间' : 'Created',
                dayjs(log.created_at * 1000).format('YYYY-MM-DD HH:mm:ss')
              ],
              [
                zh ? '上游模型' : 'Upstream model',
                getModelMappingInfo(log)?.upstreamModelName
              ],
              [zh ? '来源' : 'Source', log.source],
              [zh ? '用户' : 'User', log.username],
              [zh ? '令牌' : 'Token', log.token_name],
              [zh ? '渠道' : 'Channel', admin ? log.channel : null]
            ].map(([k, v]) =>
              v ? (
                <div key={k} className="grid grid-cols-[30%_1fr] gap-3 py-3">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-all">{v}</dd>
                </div>
              ) : null
            )}
          </dl>
          {admin && log.content && (
            <p className="whitespace-pre-wrap break-all rounded-lg bg-muted/50 p-4 text-sm">
              {log.content}
            </p>
          )}
          <div>
            {/* 渠道信息 */}
            {hasChannelInfo && (
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {ld.channelInfo}
                </span>
                {retryHistory ? (
                  <p className="text-sm font-medium">
                    {retryHistory.length} attempts ·{' '}
                    <span className="font-mono text-xs text-muted-foreground">
                      total{' '}
                      {retryHistory
                        .reduce((s, a) => s + (a.duration ?? 0), 0)
                        .toFixed(2)}
                      s
                    </span>
                  </p>
                ) : (
                  <p className="text-sm font-medium">
                    {channelIds!.length === 1
                      ? `${channelIds![0]}`
                      : channelIds!.join(' → ')}
                  </p>
                )}
              </div>
            )}
          </div>
          {/* 重试明细表（有 retryHistory 时展示，管理员视图） */}
          {retryHistory && (
            <div className="mt-4 space-y-2 border-t pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Channel retry details
                </span>
                <span className="text-xs text-muted-foreground">
                  {retryHistory.length} attempts · total{' '}
                  {retryHistory
                    .reduce((s, a) => s + (a.duration ?? 0), 0)
                    .toFixed(2)}
                  s
                </span>
              </div>
              {stopLabel && (
                <p className="rounded-md bg-muted/50 px-3 py-2 text-xs">
                  <span className="mr-2 text-muted-foreground">
                    {zh ? '停止原因' : 'Stop reason'}
                  </span>
                  {stopLabel}
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-1.5 pr-3 text-left font-medium">#</th>
                      <th className="py-1.5 pr-3 text-left font-medium">
                        Channel
                      </th>
                      <th className="py-1.5 pr-3 text-right font-medium">
                        Duration
                      </th>
                      <th className="py-1.5 pr-3 text-right font-medium">
                        Status
                      </th>
                      <th className="py-1.5 text-left font-medium">Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {retryHistory.map((a: RetryAttempt, i: number) => {
                      const isSuccess =
                        a.status !== undefined &&
                        a.status >= 200 &&
                        a.status < 300;
                      const isLast = i === retryHistory.length - 1;
                      const rowBg = isLast
                        ? isSuccess
                          ? 'bg-emerald-50/40 dark:bg-emerald-500/5'
                          : 'bg-rose-50/40 dark:bg-rose-500/5'
                        : '';
                      return (
                        <tr
                          key={a.attempt}
                          className={`border-b border-muted/50 align-top last:border-b-0 ${rowBg}`}
                        >
                          <td className="py-1.5 pr-3">
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                              {a.attempt}
                            </span>
                          </td>
                          <td className="py-1.5 pr-3">
                            <span className="font-medium">
                              {a.channel_name || `#${a.channel_id}`}
                            </span>{' '}
                            <span className="text-muted-foreground">
                              #{a.channel_id}
                            </span>
                            {typeof a.key_index === 'number' &&
                              a.key_index > 0 && (
                                <span className="ml-1 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                                  key{a.key_index}
                                </span>
                              )}
                          </td>
                          <td className="py-1.5 pr-3 text-right font-mono text-[11px] text-muted-foreground">
                            {typeof a.duration === 'number'
                              ? `${a.duration.toFixed(2)}s`
                              : '-'}
                          </td>
                          <td className="py-1.5 pr-3 text-right">
                            <span
                              className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ring-1 ring-inset ${getStatusTier(
                                a.status
                              )}`}
                            >
                              {a.status ?? '-'}
                            </span>
                          </td>
                          <td className="break-words py-1.5 text-left text-muted-foreground">
                            {a.error
                              ? a.error
                              : isLast && isSuccess
                              ? '✓ Success'
                              : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </TabsContent>
        <TabsContent value="billing" className="pt-3">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-3 text-left">{zh ? '项目' : 'Item'}</th>
                <th>{zh ? '用量' : 'Usage'}</th>
                {metered && <th>{zh ? '单价' : 'Unit price'}</th>}
              </tr>
            </thead>
            <tbody>
              {[
                [
                  zh ? '输入合计（含缓存）' : 'Input incl. cache',
                  tokens.totalInput,
                  ''
                ],
                [
                  zh ? '未缓存输入' : 'Uncached input',
                  tokens.uncachedInput,
                  unit(1)
                ],
                ...(tokens.cacheRead
                  ? [
                      [
                        readLabel,
                        tokens.cacheRead,
                        unit(
                          billingDetails?.claude_cache_read_ratio ??
                            billingDetails?.cache_ratio
                        )
                      ]
                    ]
                  : []),
                ...(writes.length
                  ? writes
                  : tokens.cacheWrite
                  ? [[writeLabel, tokens.cacheWrite, '—']]
                  : []),
                [
                  ld.completionTokens,
                  tokens.completion,
                  unit(billingDetails?.completion_ratio ?? 1)
                ]
              ].map(([label, count, price], i, rows) => (
                <tr
                  key={String(label)}
                  className={
                    'border-t ' +
                    (i === 0 || i === rows.length - 1
                      ? 'font-medium'
                      : 'text-muted-foreground [&>td:first-child]:pl-4')
                  }
                >
                  <td className="py-3 text-left">{label}</td>
                  <td className="pl-2">{count?.toLocaleString()}</td>
                  {metered && <td className="pl-2">{price}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {usageEntries.length > 0 && (
            <dl className="divide-y border-y text-sm">
              {usageEntries.map(({ key, label, value }) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="tabular-nums">
                    {value.toLocaleString()}
                    {usageCountKeys.has(key) ? '' : ' tokens'}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {/* 计费详情 */}
          <DurationBilling other={parseLogOther(log)} quota={log.quota} />
          {hasBillingDetails &&
            parseLogOther(log)?.billing_mode !== 'duration' && (
              <div className="mt-4 space-y-3 border-t pt-4">
                <div className="space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    {ld.billingMode}
                  </span>
                  <p className="text-sm font-medium">
                    {billingDetails.billing_type === 'fixed_price'
                      ? ld.fixedPrice
                      : ld.tokenBilling}
                  </p>
                </div>

                {billingDetails.billing_type === 'fixed_price' && (
                  <p className="text-sm">
                    {ld.modelPrice} ${billingDetails.model_price}{' '}
                    {ld.perRequest}
                  </p>
                )}
                {billingDetails.group_ratio != null && (
                  <div className="flex justify-between text-sm">
                    <span>{ld.groupRatio}</span>
                    <span>× {billingDetails.group_ratio}</span>
                  </div>
                )}
                {/* 折扣分量拆分（等级/渠道/计费标签） */}
                {(billingDetails.tier_ratio !== undefined ||
                  billingDetails.channel_discount !== undefined ||
                  billingDetails.billing_tag_discount !== undefined) && (
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-muted-foreground">
                      {ld.discountBreakdown}
                    </span>
                    <div
                      className={
                        billingDetails.billing_tag_discount === undefined
                          ? 'grid grid-cols-2 gap-2 rounded bg-muted/50 p-2 text-xs'
                          : 'grid grid-cols-3 gap-2 rounded bg-muted/50 p-2 text-xs'
                      }
                    >
                      <div>
                        <p className="text-muted-foreground">{ld.tierRatio}</p>
                        <p className="font-mono font-medium">
                          {(billingDetails.tier_ratio ?? 1).toFixed(4)}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">
                          {ld.channelDiscount}
                        </p>
                        <p className="font-mono font-medium">
                          {(billingDetails.channel_discount ?? 1).toFixed(4)}
                        </p>
                      </div>
                      {billingDetails.billing_tag_discount !== undefined && (
                        <div className="min-w-0">
                          <p className="text-muted-foreground">
                            {ld.billingTagDiscount}
                          </p>
                          <p className="font-mono font-medium">
                            {billingDetails.billing_tag_discount.toFixed(4)}
                          </p>
                          {/* 显示命中的计费标签（仅管理员日志带此字段） */}
                          {admin && billingDetails.billing_tag && (
                            <p
                              className="truncate text-muted-foreground"
                              title={billingDetails.billing_tag}
                            >
                              {ld.billingTag}:{' '}
                              <span className="font-mono">
                                {billingDetails.billing_tag}
                              </span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 多 Key 渠道：本次使用的 Key 索引 */}
                {admin &&
                  billingDetails.is_multi_key &&
                  billingDetails.key_index !== undefined && (
                    <div className="space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">
                        {ld.keyIndex}
                      </span>
                      <p className="font-mono text-sm">
                        #{billingDetails.key_index}
                      </p>
                    </div>
                  )}
              </div>
            )}
          <div className="mt-5 flex justify-between border-t py-4 font-semibold">
            <span>{ld.cost}</span>
            <span className="tabular-nums">{processQuota(log.quota)}</span>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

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
  const { isMobile, isTablet } = useScreenSize();

  const [selected, setSelected] = useState<LogStat | null>(null);
  const [logData, setLogData] = useState<LogStat[]>([]);
  const [totalData, setTotalData] = useState(0);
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
  const pageSizeOptions = [10, 50, 100, 500].filter(
    (size) => !maxPageSize || size <= maxPageSize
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

  // 客户端直接请求后端数据
  const fetchCurrentData = useCallback(
    async (signal: AbortSignal) => {
      if (!session?.user?.id) {
        setLogData([]);
        setTotalData(0);
        setSelected(null);
        setIsFetching(false);
        return;
      }
      setIsFetching(true);
      try {
        const userRole = (session.user as any).role;
        const userApi =
          endpoint ??
          ([10, 100].includes(Number(userRole))
            ? `/api/log/`
            : `/api/log/self`);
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

        const res = await fetch(
          `${userApi}?${params}`,
          {
            signal,
            credentials: 'include',
            cache: 'no-store'
          }
        );
        const { data: resData, success, message } = await res.json();
        if (signal.aborted) return;
        setLogData((resData && resData.list) || []);
        setTotalData((resData && resData.total) || 0);
        setFetchError(
          success === false && typeof message === 'string' && message
            ? message
            : null
        );
      } catch (error) {
        if (signal.aborted) return;
        setLogData([]);
        setTotalData(0);
        setFetchError('Failed to load logs.');
      } finally {
        if (!signal.aborted) setIsFetching(false);
      }
    },
    [
      session,
      endpoint,
      admin,
      extraQuery,
      page,
      pageSize,
      tokenName,
      modelName,
      channelId,
      userName,
      xRequestId,
      xResponseId,
      typeFilter,
      startTimestamp,
      endTimestamp
    ]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchCurrentData(controller.signal);
    return () => controller.abort();
  }, [fetchCurrentData]);

  // 统一搜索处理函数
  const handleSearch = () => {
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
            admin ? row.content : ''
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
      const userApi = endpoint ?? (admin ? `/api/log/` : `/api/log/self`);

      // 构建通用参数
      const buildParams = (page: number) => {
        const params = new URLSearchParams();
        params.set('page', String(page));
        params.set('pagesize', String(pageSizePerRequest));

        if (tokenName) params.set('token_name', tokenName);
        if (modelName) params.set('model_name', modelName);
        if (channelId && admin) params.set('channel', channelId);
        if (userName && admin) params.set('username', userName);
        if (xRequestId) params.set('x_request_id', xRequestId);
        if (xResponseId) params.set('x_response_id', xResponseId);
        if (typeFilter) params.set('type', typeFilter);
        new URLSearchParams(extraQuery).forEach((value, key) =>
          params.set(key, value)
        );
        if (dateTimeRange?.from)
          params.set(
            'start_timestamp',
            String(Math.floor(dateTimeRange.from.getTime() / 1000))
          );
        if (dateTimeRange?.to)
          params.set(
            'end_timestamp',
            String(Math.floor(dateTimeRange.to.getTime() / 1000))
          );

        return params;
      };

      // 请求单个页面的数据
      const fetchPage = async (page: number) => {
        const params = buildParams(page);
        const url =
          `${userApi}?${params}`;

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
  }, [
    lang,
    tokenName,
    modelName,
    channelId,
    userName,
    xRequestId,
    xResponseId,
    typeFilter,
    dateTimeRange,
    session,
    exportToCSV,
    endpoint,
    admin,
    extraQuery
  ]);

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
                <DropdownMenuItem onClick={exportCurrentPage}>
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

      {/* 查询加载遮罩 */}
      {isFetching && (
        <div className="pointer-events-none fixed inset-0 z-[9999] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/20"></div>
          <div className="relative duration-200 animate-in zoom-in-50">
            <div className="flex items-center gap-3 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-3 text-white shadow-2xl">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="font-medium">Searching...</span>
            </div>
          </div>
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
          className="w-full overflow-y-auto p-0 sm:max-w-3xl"
        >
          {selected && <LogDetails log={selected} admin={admin} />}
        </SheetContent>
      </Sheet>
      {/* Desktop View */}
      <div className="hidden md:block [&_td]:px-2.5 [&_td]:tabular-nums [&_th]:px-2.5 [&_th]:text-xs [&_th]:text-muted-foreground [&_thead]:bg-muted/50">
        <DataTable
          scrollMode="page"
          columns={filterColumns}
          data={logData}
          totalItems={totalData}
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
            ...(isMobile
              ? {
                  // 移动端：只显示最重要的列
                  channel: false,
                  tokens: false,
                  duration: false,
                  retry: false
                }
              : isTablet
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
              {lang === 'zh'
                ? '共 ' + totalData.toLocaleString() + ' 条日志'
                : totalData.toLocaleString() + ' logs'}
            </span>
          }
          onRowOpen={setSelected}
        />
      </div>

      {/* Mobile View */}
      <div className="space-y-4 md:hidden">
        {logData.length > 0 ? (
          logData.map((row, index) => (
            <MobileLogCard
              key={index}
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
          <div className="text-sm text-muted-foreground">Total {totalData}</div>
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
              disabled={page * pageSize >= totalData}
            >
              Next
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
