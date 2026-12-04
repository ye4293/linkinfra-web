'use client';
import dayjs from 'dayjs';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider
} from '@/components/ui/tooltip';
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover';
import { LogStat } from '@/lib/types/log';
import {
  getCacheReadPercent,
  getLogTokenBreakdown,
  LogTokenBreakdown
} from '@/lib/log-tokens';
import { ColumnDef } from '@tanstack/react-table';
import { CopyableCell } from '@/components/ui/copyable-cell';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useLocale } from '@/components/providers/locale-provider';
import type { Locale } from '@/locales';

type LogRowLabel = keyof Locale['logRow'];

// usageDetails 字段的类型定义
export interface UsageDetails {
  // 基础 token 计数
  input_tokens?: number;
  output_tokens?: number;
  // 文本/图片分类
  input_text?: number;
  input_image?: number;
  output_text?: number;
  output_image?: number;
  // 推理相关
  output_reasoning?: number;
  // 缓存相关
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  claude_cache_creation_5_m_tokens?: number;
  claude_cache_creation_1_h_tokens?: number;
  cached_tokens?: number;
  // 其他可能的字段
  [key: string]: number | undefined;
}

// billingDetails 字段的类型定义
export interface BillingDetails {
  billing_type: 'token' | 'fixed_price';
  model_ratio?: number;
  completion_ratio?: number;
  group_ratio?: number;
  model_price?: number;
  cached_tokens?: number;
  cache_ratio?: number;
  cache_write_tokens?: number;
  // Claude 原生三档缓存倍率（相对于输入价格）
  claude_cache_5m_ratio?: number;
  claude_cache_1h_ratio?: number;
  claude_cache_read_ratio?: number;
  // 折扣分量（从 v2 起新增）
  tier_ratio?: number; // 纯等级折扣
  channel_discount?: number; // 渠道折扣
  billing_tag_discount?: number; // 命中的计费标签折扣倍率
  billing_tag?: string; // 命中的计费标签（仅管理员可见）
  // 多 Key 渠道
  is_multi_key?: boolean;
  key_index?: number;
}

// usageDetails 字段名称映射（用于展示），支持 i18n
export const getUsageDetailsLabels = (
  logDetail: Record<string, string>
): Record<string, string> => ({
  input_tokens: logDetail.inputTokens,
  output_tokens: logDetail.outputTokens,
  input_text: logDetail.inputText,
  input_image: logDetail.inputImage,
  output_text: logDetail.outputText,
  output_image: logDetail.outputImage,
  output_reasoning: logDetail.outputReasoning,
  cache_read_input_tokens: logDetail.cacheRead,
  cache_creation_input_tokens: logDetail.cacheCreation,
  claude_cache_creation_5_m_tokens: logDetail.claudeCache5m,
  claude_cache_creation_1_h_tokens: logDetail.claudeCache1h,
  cached_tokens: logDetail.cachedTokens,
  // OpenAI Responses 接口的字段名
  cache_tokens: logDetail.cacheRead,
  cache_write_tokens: logDetail.cacheCreation,
  reasoning_tokens: logDetail.outputReasoning,
  total_tokens: logDetail.totalTokens,
  server_tool_use_web_search_requests: logDetail.webSearchRequests
});

// usageDetails 里是次数而不是 token 数的字段，展示时不带 tokens 单位
export const usageCountKeys = new Set(['server_tool_use_web_search_requests']);

// 保留静态导出用于向后兼容
export const usageDetailsLabels: Record<string, string> = {
  input_tokens: 'Input tokens',
  output_tokens: 'Output tokens',
  input_text: 'Text input',
  input_image: 'Image input',
  output_text: 'Text output',
  output_image: 'Image output',
  output_reasoning: 'Reasoning output',
  cache_read_input_tokens: 'Cache read',
  cache_creation_input_tokens: 'Cache creation',
  claude_cache_creation_5_m_tokens: 'Claude 5-min cache creation',
  claude_cache_creation_1_h_tokens: 'Claude 1-hour cache creation',
  cached_tokens: 'Cached tokens'
};

// 解析 other 字段中的 usageDetails
export const parseUsageDetails = (row: LogStat): UsageDetails | null => {
  const parsed = parseLogOther(row);
  if (parsed) {
    const details = parsed.usage_details || parsed.usageDetails;
    if (details && typeof details === 'object') return details;
  }
  return null;
};

// 解析 other 字段中的 billingDetails
export const parseBillingDetails = (row: LogStat): BillingDetails | null => {
  const parsed = parseLogOther(row);
  if (parsed) {
    const details = parsed.billing_details || parsed.billingDetails;
    if (details && typeof details === 'object' && 'billing_type' in details) {
      // 旧账单只有命中标签的折扣才属于标签折扣。
      if (
        details.billing_tag &&
        details.billing_tag_discount === undefined &&
        typeof details.user_channel_ratio === 'number'
      ) {
        return { ...details, billing_tag_discount: details.user_channel_ratio };
      }
      return details as BillingDetails;
    }
  }
  return null;
};

// other 字段解析缓存，避免每列每行重复解析
const otherParseCache = new WeakMap<LogStat, Record<string, any> | null>();

// 从分号分隔格式中提取 JSON 对象或数组（如 usageDetails:{...} 或 retryHistory:[...]）
// 支持 { } 和 [ ] 配对，遵循字符串字面量内的字符及反斜杠转义
const extractJsonFromSemicolonFormat = (
  str: string,
  key: string
): any | null => {
  const index = str.indexOf(`${key}:`);
  if (index === -1) return null;

  // 找到 ':' 之后第一个 '{' 或 '['
  let startIndex = -1;
  let openChar: '{' | '[' | null = null;
  for (let i = index + key.length + 1; i < str.length; i++) {
    if (str[i] === '{' || str[i] === '[') {
      startIndex = i;
      openChar = str[i] as '{' | '[';
      break;
    }
    // 遇到分号说明没有 JSON 块
    if (str[i] === ';') return null;
  }
  if (startIndex === -1 || openChar === null) return null;
  const closeChar = openChar === '{' ? '}' : ']';

  let depth = 0;
  let inStr = false;
  let escape = false;
  let endIndex = -1;
  for (let i = startIndex; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === '\\') {
        escape = true;
        continue;
      }
      if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        endIndex = i;
        break;
      }
    }
  }
  if (endIndex === -1) return null;
  try {
    return JSON.parse(str.substring(startIndex, endIndex + 1));
  } catch {
    return null;
  }
};

// 解析 other 字段（兼容 JSON 和 ezlinkai 分号分隔格式），带缓存
// ezlinkai 格式示例: "adminInfo:[1,2];usageDetails:{...};is_model_mapped:true;upstream_model_name:gpt-4"
export const parseLogOther = (row: LogStat): Record<string, any> | null => {
  if (otherParseCache.has(row)) return otherParseCache.get(row)!;
  const other = row.other;
  if (!other || other.trim() === '') {
    otherParseCache.set(row, null);
    return null;
  }

  // 尝试 JSON 解析（兼容 new-api 格式）
  try {
    const parsed = JSON.parse(other);
    if (typeof parsed === 'object' && parsed !== null) {
      otherParseCache.set(row, parsed);
      return parsed;
    }
  } catch {
    // 非 JSON，走分号分隔解析
  }

  // ezlinkai 分号分隔格式解析
  const result: Record<string, any> = {};
  const isModelMappedMatch = other.match(/is_model_mapped:(\w+)/);
  if (isModelMappedMatch) {
    result.is_model_mapped = isModelMappedMatch[1] === 'true';
  }
  const upstreamMatch = other.match(/upstream_model_name:([^;]+)/);
  if (upstreamMatch) {
    result.upstream_model_name = upstreamMatch[1].trim();
  }
  // adminInfo
  const adminInfoMatch = other.match(/adminInfo:\s*(\[.*?\])/);
  if (adminInfoMatch) {
    try {
      result.adminInfo = JSON.parse(adminInfoMatch[1]);
    } catch {
      /* ignore */
    }
  }
  // usageDetails & billingDetails
  const usageDetails = extractJsonFromSemicolonFormat(other, 'usageDetails');
  if (usageDetails) result.usageDetails = usageDetails;
  const billingDetails = extractJsonFromSemicolonFormat(
    other,
    'billingDetails'
  );
  if (billingDetails) result.billingDetails = billingDetails;
  // retryHistory（数组）：仅管理员日志会出现，普通用户接口由 stripAdminInfoFromLogs 剥掉
  const retryHistory = extractJsonFromSemicolonFormat(other, 'retryHistory');
  if (Array.isArray(retryHistory)) result.retryHistory = retryHistory;

  const hasData = Object.keys(result).length > 0;
  otherParseCache.set(row, hasData ? result : null);
  return hasData ? result : null;
};

// 获取模型重定向信息
export const getModelMappingInfo = (
  row: LogStat
): { upstreamModelName: string } | null => {
  const parsed = parseLogOther(row);
  if (parsed && parsed.is_model_mapped === true && parsed.upstream_model_name) {
    return { upstreamModelName: parsed.upstream_model_name };
  }
  return null;
};

// 截断字符串
const truncateStr = (name: string, max: number) =>
  name.length > max ? `${name.substring(0, max)}...` : name;

// 重试明细单条结构（与后端 util.RetryAttempt 对齐）
export interface RetryAttempt {
  attempt: number;
  channel_id: number;
  channel_name?: string;
  key_index?: number;
  duration?: number;
  error?: string;
  status?: number;
}

// 解析结构化的重试历史（管理员视图）；普通用户接口已被服务端剥离，永远返回 null
export const parseRetryHistory = (row: LogStat): RetryAttempt[] | null => {
  const parsed = parseLogOther(row);
  if (!parsed) return null;
  const list = parsed.retry_history || parsed.retryHistory;
  if (!Array.isArray(list) || list.length === 0) return null;
  return list as RetryAttempt[];
};

// 解析重试序列
const parseRetrySequence = (
  row: LogStat
): {
  channelIds: number[];
  retrySequence: string;
  displayText: string;
} | null => {
  const parsed = parseLogOther(row);
  if (!parsed) return null;

  const info = parsed.admin_info || parsed.adminInfo;
  if (!Array.isArray(info) || info.length === 0) return null;

  const channelIds: number[] = info;
  const retrySequence = channelIds.join('->');
  const displayText =
    retrySequence.length > 15
      ? `${channelIds[0]}->...${
          channelIds.length > 1 ? `(${channelIds.length})` : ''
        }`
      : retrySequence;

  return { channelIds, retrySequence, displayText };
};

/** 类型：标签文案的 key 和颜色，显示在时间下面 */
const LOG_TYPES: Record<number, { label: LogRowLabel; className: string }> = {
  1: { label: 'typeTopUp', className: 'text-sky-600 dark:text-sky-400' },
  2: {
    label: 'typeConsumption',
    className: 'text-emerald-600 dark:text-emerald-400'
  },
  3: {
    label: 'typeManagement',
    className: 'text-amber-600 dark:text-amber-400'
  },
  4: { label: 'typeSystem', className: 'text-muted-foreground' },
  5: { label: 'typeError', className: 'text-rose-600 dark:text-rose-400' }
};
const UNKNOWN_LOG_TYPE: { label: LogRowLabel; className: string } = {
  label: 'typeUnknown',
  className: 'text-muted-foreground'
};
// 后端只在消耗日志上记录 is_stream，其他类型的 false 不代表非流式
const LOG_TYPE_CONSUME = 2;

const processQuota = (quota: number) => {
  // 将quota除以500000，并保留小数点后六位
  const processedQuota = (quota / 500000).toFixed(6);
  // 转换为数值类型，以便去除多余的零
  return `$${parseFloat(processedQuota)}`;
};

export const getTokenSpeedValue = (
  log: Pick<LogStat, 'speed' | 'completion_tokens' | 'duration'>
) => {
  if (
    typeof log.speed === 'number' &&
    Number.isFinite(log.speed) &&
    log.speed > 0
  ) {
    return log.speed;
  }

  if (log.duration > 0 && log.completion_tokens > 0) {
    return log.completion_tokens / log.duration;
  }

  return 0;
};

export const formatTokenSpeed = (
  log: Pick<LogStat, 'speed' | 'completion_tokens' | 'duration'>
) => {
  const speed = getTokenSpeedValue(log);
  return speed > 0 ? `${speed.toFixed(2)} t/s` : '-';
};

// 颜色档位常量
const TIER_EMERALD =
  'bg-emerald-50 text-emerald-600 ring-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/30';
const TIER_AMBER =
  'bg-amber-50 text-amber-600 ring-amber-500/20 dark:bg-amber-500/10 dark:text-amber-400 dark:ring-amber-500/30';
const TIER_ROSE =
  'bg-rose-50 text-rose-600 ring-rose-500/20 dark:bg-rose-500/10 dark:text-rose-400 dark:ring-rose-500/30';

/** Duration 颜色：越低越好 */
export const getDurationTier = (duration: number) =>
  duration >= 100 ? TIER_ROSE : duration >= 50 ? TIER_AMBER : TIER_EMERALD;

/** Speed 颜色：越高越好 */
export const getSpeedTier = (speed: number) =>
  speed >= 50 ? TIER_EMERALD : speed >= 20 ? TIER_AMBER : TIER_ROSE;

/** HTTP 状态码颜色:2xx 绿 / 4xx 黄 / 5xx 红 / 无 灰 */
export const getStatusTier = (status?: number) => {
  if (!status) {
    return 'bg-gray-100 text-gray-600 ring-gray-300 dark:bg-gray-500/10 dark:text-gray-400 dark:ring-gray-500/30';
  }
  if (status >= 200 && status < 300) return TIER_EMERALD;
  if (status >= 500) return TIER_ROSE;
  return TIER_AMBER;
};

// 日志行的 token 计数；各渠道缓存字段的口径差异见 lib/log-tokens.ts
export const getLogTokens = (row: LogStat): LogTokenBreakdown =>
  getLogTokenBreakdown(row, parseUsageDetails(row), parseBillingDetails(row));

const formatCount = (value: number) => value.toLocaleString('en-US');

// 点击复制原始数值，和表格里其他单元格一致
const CopyableCount = ({ value, label }: { value: number; label: string }) => {
  const { copyToClipboard } = useCopyToClipboard();
  return (
    <button
      type="button"
      aria-label={`${label}: ${value}`}
      onClick={() => copyToClipboard(value, label)}
      className="-mx-0.5 rounded px-0.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-800"
    >
      {formatCount(value)}
    </button>
  );
};

const BreakdownRow = ({
  label,
  value,
  sub = false
}: {
  label: string;
  value: string;
  sub?: boolean;
}) => (
  <div
    className={`flex items-baseline justify-between gap-6 ${
      sub ? 'pl-3 text-muted-foreground' : 'font-medium'
    }`}
  >
    <span>{label}</span>
    <span className="font-mono">{value}</span>
  </div>
);

// 第一行是日志记录的输入 / 输出，第二行是缓存读取（↓）和写入（↑），悬浮显示完整拆分
const TokensCell = ({ log }: { log: LogStat }) => {
  const { t } = useLocale();
  const lt = t.logTokens;
  const tokens = getLogTokens(log);
  const hasCache = tokens.cacheRead > 0 || tokens.cacheWrite > 0;

  if (tokens.prompt === 0 && tokens.completion === 0 && !hasCache) {
    return <div className="text-muted-foreground">-</div>;
  }

  const summary = (
    <div className="inline-flex flex-col gap-0.5 text-left tabular-nums">
      <div>
        <CopyableCount value={tokens.prompt} label="Prompt tokens" />
        <span className="mx-1 text-muted-foreground">/</span>
        <CopyableCount value={tokens.completion} label="Completion tokens" />
      </div>
      {hasCache && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span>{lt.cache}</span>
          {tokens.cacheRead > 0 && (
            <span>
              ↓{' '}
              <CopyableCount
                value={tokens.cacheRead}
                label="Cache read tokens"
              />
            </span>
          )}
          {tokens.cacheWrite > 0 && (
            <span>
              ↑{' '}
              <CopyableCount
                value={tokens.cacheWrite}
                label="Cache write tokens"
              />
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (!hasCache && tokens.reasoning === 0) return summary;

  const cacheReadPercent = getCacheReadPercent(tokens);
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{summary}</TooltipTrigger>
        <TooltipContent
          side="top"
          align="start"
          className="border bg-popover px-3 py-2 text-popover-foreground shadow-md"
        >
          <div className="min-w-[11rem] space-y-1 tabular-nums">
            <BreakdownRow
              label={hasCache ? lt.inputWithCache : lt.input}
              value={formatCount(tokens.totalInput)}
            />
            {hasCache && (
              <>
                <BreakdownRow
                  sub
                  label={lt.uncached}
                  value={formatCount(tokens.uncachedInput)}
                />
                <BreakdownRow
                  sub
                  label={`${lt.cacheRead} ↓`}
                  value={formatCount(tokens.cacheRead)}
                />
                <BreakdownRow
                  sub
                  label={`${lt.cacheWrite} ↑`}
                  value={formatCount(tokens.cacheWrite)}
                />
              </>
            )}
            <BreakdownRow
              label={lt.output}
              value={formatCount(tokens.completion)}
            />
            {tokens.reasoning > 0 && (
              <BreakdownRow
                sub
                label={lt.reasoning}
                value={formatCount(tokens.reasoning)}
              />
            )}
            {cacheReadPercent !== null && (
              <div className="border-t pt-1">
                <BreakdownRow
                  label={lt.cacheReadShare}
                  value={`${cacheReadPercent}%`}
                />
              </div>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

// 时间下面带类型标签，类型不再单独占一列
const TimeCell = ({ log }: { log: LogStat }) => {
  const { t } = useLocale();
  const formattedTime = dayjs(Number(log.created_at) * 1000).format(
    'YYYY-MM-DD HH:mm:ss'
  );
  const type = LOG_TYPES[log.type] || UNKNOWN_LOG_TYPE;
  return (
    <div className="flex flex-col items-start gap-0.5 text-left">
      <CopyableCell value={formattedTime} label="Time">
        {formattedTime}
      </CopyableCell>
      <span className={`text-xs font-medium ${type.className}`}>
        {t.logRow[type.label]}
      </span>
    </div>
  );
};

const PILL =
  'inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums ring-1 ring-inset';

const formatSeconds = (seconds: number) => `${parseFloat(seconds.toFixed(2))}s`;

// 第一行是耗时和生成速度，颜色档位沿用原来的两列；第二行是流式标记和首字延迟
const TimingCell = ({ log }: { log: LogStat }) => {
  const { t } = useLocale();
  const lr = t.logRow;
  const duration =
    typeof log.duration === 'number' && Number.isFinite(log.duration)
      ? log.duration
      : 0;
  // 数据库里的 is_stream 可能是 1/0
  const isStream = (log.is_stream as any) === 1 || log.is_stream === true;
  const firstToken =
    typeof log.first_word_latency === 'number' ? log.first_word_latency : 0;
  const speedValue = getTokenSpeedValue(log);

  if (duration <= 0 && !isStream && speedValue <= 0) {
    return <div className="text-muted-foreground">-</div>;
  }

  const formattedSpeed = formatTokenSpeed(log);
  let streamLabel = '';
  if (isStream) {
    streamLabel =
      firstToken > 0
        ? `${lr.stream} · ${lr.firstToken} ${firstToken.toFixed(2)}s`
        : lr.stream;
  } else if (log.type === LOG_TYPE_CONSUME) {
    streamLabel = lr.nonStream;
  }

  return (
    <div className="inline-flex flex-col items-start gap-1 text-left">
      <div className="flex items-center gap-1.5">
        <span className={`${PILL} ${getDurationTier(duration)}`}>
          {formatSeconds(duration)}
        </span>
        {speedValue > 0 && (
          <CopyableCell
            value={formattedSpeed}
            label="Token generation speed"
            className="inline-flex"
          >
            <span className={`${PILL} ${getSpeedTier(speedValue)}`}>
              {formattedSpeed}
            </span>
          </CopyableCell>
        )}
      </div>
      {streamLabel && (
        <div className="text-xs tabular-nums text-muted-foreground">
          {streamLabel}
        </div>
      )}
    </div>
  );
};

export const columns: ColumnDef<LogStat>[] = [
  {
    id: 'select',
    size: 50,
    minSize: 50,
    maxSize: 50,
    header: ({ table }) => (
      <Checkbox
        checked={table.getIsAllPageRowsSelected()}
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false
  },
  {
    accessorKey: 'created_at',
    size: 180,
    minSize: 160,
    header: () => <div className="text-center">Time</div>,
    cell: ({ row }) => <TimeCell log={row.original} />,
    enableHiding: true
  },
  // 管理员
  {
    id: 'channel',
    accessorKey: 'channel',
    size: 100,
    minSize: 80,
    header: () => <div className="text-center">Channel</div>,
    cell: ({ row }) => {
      const channel = row.getValue('channel') as number;
      return (
        <div className="text-center">
          <CopyableCell value={channel} label="Channel ID">
            {channel}
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  {
    accessorKey: 'username',
    size: 150,
    minSize: 120,
    header: () => <div className="text-left">User</div>,
    cell: ({ row }) => {
      const username = row.getValue('username') as string;
      return (
        <div className="text-left">
          <CopyableCell value={username} label="Username">
            {username}
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  {
    accessorKey: 'token_name',
    size: 150,
    minSize: 120,
    header: () => <div className="text-left">Token</div>,
    cell: ({ row }) => {
      const tokenName = row.getValue('token_name') as string;
      return (
        <div className="text-left">
          <CopyableCell value={tokenName} label="Token name">
            {tokenName}
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  {
    accessorKey: 'model_name',
    size: 320,
    minSize: 280,
    header: () => <div className="text-center">Model</div>,
    cell: ({ row }) => {
      const modelName = row.getValue('model_name') as string;
      const mappingInfo = getModelMappingInfo(row.original);

      if (mappingInfo) {
        const { upstreamModelName } = mappingInfo;
        const copyValue = `${modelName} → ${upstreamModelName}`;
        return (
          <div className="text-center">
            <CopyableCell value={copyValue} label="Model name">
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex items-center gap-1">
                      <Badge variant="outline">
                        {truncateStr(modelName, 25)}
                      </Badge>
                      <span className="text-muted-foreground">→</span>
                      <Badge variant="secondary">
                        {truncateStr(upstreamModelName, 25)}
                      </Badge>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-sm">
                    <div className="space-y-1 text-xs">
                      <p>
                        <span className="text-muted-foreground">
                          Requested model:
                        </span>
                        {modelName}
                      </p>
                      <p>
                        <span className="text-muted-foreground">
                          Forwarded model:
                        </span>
                        {upstreamModelName}
                      </p>
                    </div>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </CopyableCell>
          </div>
        );
      }

      // 无重定向：正常显示
      return (
        <div className="text-center">
          <CopyableCell value={modelName} label="Model name">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge variant="outline">{truncateStr(modelName, 40)}</Badge>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{modelName}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  // The provider that handled the request, so users can check their key's provider routing.
  {
    id: 'source',
    accessorKey: 'source',
    size: 140,
    minSize: 110,
    header: () => <div className="text-center">Source</div>,
    cell: ({ row }) => {
      const source = row.original.source;
      if (!source) {
        return <div className="text-center text-muted-foreground">-</div>;
      }
      return (
        <div className="text-center">
          <CopyableCell value={source} label="Source">
            <Badge variant="outline">{truncateStr(source, 24)}</Badge>
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  {
    id: 'tokens',
    accessorKey: 'prompt_tokens',
    header: () => (
      <div className="text-left">
        Tokens{' '}
        <span className="text-xs font-normal text-muted-foreground">
          In / Out
        </span>
      </div>
    ),
    cell: ({ row }) => <TokensCell log={row.original} />,
    enableHiding: true
  },
  {
    id: 'retry',
    accessorKey: 'other',
    header: () => <div className="w-20 text-center">Retries</div>,
    size: 100,
    cell: ({ row }) => {
      const parsed = parseRetrySequence(row.original);
      const history = parseRetryHistory(row.original);

      if (!parsed && !history) {
        return <div className="w-20 text-center text-muted-foreground">-</div>;
      }

      const attemptCount = history?.length ?? parsed!.channelIds.length;
      // 单次成功（attemptCount===1）不视为重试，直接显示 "-"
      if (attemptCount <= 1) {
        return <div className="w-20 text-center text-muted-foreground">-</div>;
      }

      // 最终结果：优先看 history 最后一条的 status，否则用 row.type==2 (Consume) 推断成功
      const lastAttempt = history?.[history.length - 1];
      const finalSuccess = lastAttempt
        ? lastAttempt.status !== undefined &&
          lastAttempt.status >= 200 &&
          lastAttempt.status < 300
        : row.original.type === 2;

      const totalDuration = history?.reduce((s, a) => s + (a.duration ?? 0), 0);

      const badgeColor = finalSuccess
        ? 'bg-emerald-50 text-emerald-700 ring-emerald-500/30 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-500/30 dark:hover:bg-emerald-500/20'
        : 'bg-rose-50 text-rose-700 ring-rose-500/30 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:ring-rose-500/30 dark:hover:bg-rose-500/20';

      return (
        <div className="w-20 text-center">
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`View ${attemptCount} retry details`}
                onClick={(e) => e.stopPropagation()}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-medium ring-1 ring-inset transition-colors ${badgeColor}`}
              >
                <span className="text-[10px]">↻</span>
                <span>{attemptCount}</span>
                <span>{finalSuccess ? '✓' : '✗'}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent
              side="left"
              align="start"
              className="w-[28rem] max-w-[90vw] p-0"
            >
              <div className="flex items-center justify-between border-b px-4 py-2.5">
                <p className="text-sm font-semibold">Retry details</p>
                <span className="text-xs text-muted-foreground">
                  {`${attemptCount} attempts`}
                  {typeof totalDuration === 'number' && totalDuration > 0
                    ? ` · total ${totalDuration.toFixed(2)}s`
                    : ''}
                </span>
              </div>

              {history ? (
                <div className="max-h-[24rem] overflow-y-auto">
                  {history.map((a, i) => {
                    const isSuccess =
                      a.status !== undefined &&
                      a.status >= 200 &&
                      a.status < 300;
                    const isLast = i === history.length - 1;
                    const rowBg = isLast
                      ? isSuccess
                        ? 'bg-emerald-50/40 dark:bg-emerald-500/5'
                        : 'bg-rose-50/40 dark:bg-rose-500/5'
                      : '';
                    return (
                      <div
                        key={a.attempt}
                        className={`flex gap-3 px-4 py-2.5 text-xs ${
                          i > 0 ? 'border-t' : ''
                        } ${rowBg}`}
                      >
                        <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                          {a.attempt}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="truncate font-medium">
                              {a.channel_name || `#${a.channel_id}`}
                            </span>
                            <span className="text-muted-foreground">
                              #{a.channel_id}
                            </span>
                            {typeof a.key_index === 'number' &&
                              a.key_index > 0 && (
                                <span className="rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                                  key{a.key_index}
                                </span>
                              )}
                            <span
                              className={`ml-auto inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ring-1 ring-inset ${getStatusTier(
                                a.status
                              )}`}
                            >
                              {a.status ?? '-'}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {typeof a.duration === 'number'
                                ? `${a.duration.toFixed(2)}s`
                                : '-'}
                            </span>
                          </div>
                          {a.error ? (
                            <p className="break-words text-muted-foreground">
                              {a.error}
                            </p>
                          ) : isLast && isSuccess ? (
                            <p className="text-emerald-600 dark:text-emerald-400">
                              ✓ Success
                            </p>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1.5 px-4 py-3">
                  <p className="text-xs text-muted-foreground">
                    Channel sequence
                  </p>
                  <p className="break-all font-mono text-xs">
                    {parsed!.channelIds.join(' → ')}
                  </p>
                </div>
              )}
            </PopoverContent>
          </Popover>
        </div>
      );
    },
    enableHiding: true
  },
  {
    accessorKey: 'quota',
    header: () => <div className="text-center">Quota</div>,
    cell: ({ row }) => {
      const quota = row.getValue('quota') as number;
      const processedQuota = processQuota(quota);
      return (
        <div className="text-center">
          <CopyableCell value={processedQuota} label="Quota">
            {processedQuota}
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  {
    accessorKey: 'duration',
    header: () => (
      <div className="text-left">
        Timing{' '}
        <span className="text-xs font-normal text-muted-foreground">
          Duration / Speed
        </span>
      </div>
    ),
    cell: ({ row }) => <TimingCell log={row.original} />,
    enableHiding: true
  },
  {
    accessorKey: 'x_request_id',
    header: () => <div className="text-left">X-Request-ID</div>,
    cell: ({ row }) => {
      const xRequestId = row.getValue('x_request_id') as string;
      if (!xRequestId) return <div className="text-left">-</div>;
      const truncatedId =
        xRequestId.length > 12
          ? `${xRequestId.substring(0, 12)}...`
          : xRequestId;

      return (
        <div className="text-left">
          <CopyableCell value={xRequestId} label="X-Request-ID">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="cursor-help font-mono text-xs">
                    {truncatedId}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-mono">{xRequestId}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  {
    accessorKey: 'x_response_id',
    header: () => <div className="text-left">X-Response-ID</div>,
    cell: ({ row }) => {
      const xResponseId = row.getValue('x_response_id') as string;
      if (!xResponseId) return <div className="text-left">-</div>;
      const truncatedId =
        xResponseId.length > 12
          ? `${xResponseId.substring(0, 12)}...`
          : xResponseId;

      return (
        <div className="text-left">
          <CopyableCell value={xResponseId} label="X-Response-ID">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="cursor-help font-mono text-xs">
                    {truncatedId}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-mono">{xResponseId}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  },
  {
    id: 'content',
    accessorKey: 'content',
    size: 300,
    minSize: 250,
    header: () => <div className="text-left">Details</div>,
    cell: ({ row }) => {
      const content = row.getValue('content') as string;
      const truncatedContent =
        content.length > 50 ? `${content.substring(0, 50)}...` : content;

      return (
        <div className="text-left">
          <CopyableCell value={content} label="Details">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>{truncatedContent}</span>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{content}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </CopyableCell>
        </div>
      );
    },
    enableHiding: true
  }
];
