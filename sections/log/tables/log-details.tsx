'use client';

import dayjs from 'dayjs';
import { useLocale } from '@/components/providers/locale-provider';
import { SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  elapsed,
  logText,
  logTiming,
  modelPrices,
  unitPrice
} from '@/lib/log-details';
import { retryStopLabel } from '@/lib/log-retry';
import type { LogStat } from '@/lib/types/log';
import { ModelLogo } from '@/sections/model-plaza/components/provider-logo';
import { DurationBilling } from '../duration-billing';
import {
  getLogTokens,
  getModelMappingInfo,
  getStatusTier,
  getTokenSpeedValue,
  getUsageDetailsLabels,
  LogType,
  parseBillingDetails,
  parseLogOther,
  parseRetryHistory,
  parseUsageDetails,
  RetryAttempt,
  usageCountKeys
} from './columns';

const stamp = (ms: number) => dayjs(ms).format('YYYY/MM/DD HH:mm:ss');

function ResponseTiming({
  timing,
  output,
  zh
}: {
  timing: ReturnType<typeof logTiming>;
  output: number;
  zh: boolean;
}) {
  const { total, gateway, first, generation, speed } = timing;
  if (!total) return null;
  const gatewayTitle = zh ? '网关' : 'Gateway';
  const upstreamTitle = zh ? '上游' : 'Upstream';
  const upstream = gateway === null ? null : total - gateway;
  const bar = (
    label: string,
    start: number,
    width: number,
    color: string,
    detail?: string
  ) => (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono text-[11px]">
          {detail || elapsed(width)}
        </span>
      </div>
      <div
        className="relative h-2 overflow-hidden rounded-full bg-muted"
        aria-hidden
      >
        <div
          className={'absolute inset-y-0 rounded-full ' + color}
          style={{
            left: (start / total) * 100 + '%',
            width: (width / total) * 100 + '%',
            minWidth: width > 0 ? '4px' : 0
          }}
        />
      </div>
    </div>
  );
  const heading = (name: string, seconds: number, color: string) => (
    <div className="flex items-center gap-1.5 font-medium">
      <span className={'size-2 rounded-full ' + color} />
      {name}
      <span className="ml-auto font-mono text-[11px] font-normal text-muted-foreground">
        {elapsed(seconds)}
      </span>
    </div>
  );
  return (
    <section className="space-y-3 rounded-xl border bg-muted/15 p-4 text-xs tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <h3 className="font-medium uppercase tracking-wider">
          {zh ? '响应耗时' : 'Response Timing'}
        </h3>
        <span className="font-mono">
          {gateway !== null &&
            upstream !== null &&
            gatewayTitle +
              ' ' +
              elapsed(gateway) +
              ' · ' +
              upstreamTitle +
              ' ' +
              elapsed(upstream) +
              ' · '}
          {zh ? '总计' : 'Total'} {elapsed(total)}
        </span>
      </div>
      {gateway !== null && (
        <div className="space-y-2">
          {heading(gatewayTitle, gateway, 'bg-slate-500')}
          {bar(
            zh ? '解析与分发' : 'Parse & dispatch',
            0,
            gateway,
            'bg-slate-500'
          )}
        </div>
      )}
      <div className="space-y-2">
        {upstream !== null && heading(upstreamTitle, upstream, 'bg-blue-500')}
        {first !== null && generation !== null ? (
          <>
            {bar(
              gateway === null ? 'TTFT' : zh ? '上游首字时间' : 'Upstream TTFT',
              gateway ?? 0,
              first - (gateway ?? 0),
              'bg-amber-500'
            )}
            {bar(
              zh ? '生成' : 'Generation',
              first,
              generation,
              'bg-blue-500',
              speed > 0
                ? output.toLocaleString() +
                    ' tokens · ' +
                    speed.toFixed(1) +
                    ' tok/s'
                : undefined
            )}
          </>
        ) : (
          bar(
            upstream !== null
              ? zh
                ? '请求与响应'
                : 'Request & response'
              : zh
              ? '总耗时'
              : 'Total duration',
            gateway ?? 0,
            upstream ?? total,
            'bg-blue-500'
          )
        )}
      </div>
    </section>
  );
}

export function LogDetails({ log, admin }: { log: LogStat; admin: boolean }) {
  const { t, lang } = useLocale();
  const ld = t.logDetail;
  const zh = lang === 'zh';
  const tokens = getLogTokens(log);
  const billing = parseBillingDetails(log);
  const request = billing?.request;
  const timing = logTiming(log, request);
  const { total, first, gateway } = timing;
  const { path, note } = logText(log, billing);
  const started = request?.started_at_ms;
  const speed = timing.speed || getTokenSpeedValue(log);
  const cost = '$' + Number((log.quota / 500000).toFixed(6));
  const retryHistory = admin ? parseRetryHistory(log) : null;
  const stopLabel = retryStopLabel(
    retryHistory?.[retryHistory.length - 1]?.stop_reason,
    zh
  );
  const other = parseLogOther(log);
  const channels = admin && (other?.admin_info || other?.adminInfo);
  const channelIds = Array.isArray(channels) ? channels : [];
  const success = log.type === 2 && !!request;
  const fields = [
    [zh ? '记录时间' : 'Created At', stamp(log.created_at * 1000)],
    [zh ? '开始时间' : 'Started At', started ? stamp(started) : null],
    [
      zh ? '完成时间' : 'Completed At',
      started && total ? stamp(started + total * 1000) : null
    ],
    [zh ? '来源' : 'Token Provider', log.source],
    [
      zh ? '状态' : 'Status',
      log.type === 5 ? 'ERROR' : success ? 'SUCCESS' : null
    ],
    [zh ? '进度' : 'Progress', success && started ? '100%' : null],
    [zh ? '推理强度' : 'Reasoning Effort', request?.effort],
    [
      zh ? '最大输出' : 'Max Output',
      request?.max_output
        ? request.max_output.toLocaleString() + ' tokens'
        : null
    ],
    [
      zh ? '提示缓存' : 'Prompt Cache',
      request?.cache_breakpoints
        ? request.cache_breakpoints +
          (zh
            ? ' 个缓存断点'
            : request.cache_breakpoints === 1
            ? ' cache breakpoint'
            : ' cache breakpoints')
        : null
    ],
    [
      zh ? '请求大小' : 'Request Size',
      request?.size_bytes
        ? request.size_bytes < 1024
          ? request.size_bytes + ' B'
          : (request.size_bytes / 1024).toFixed(1) + ' KB'
        : null
    ],
    [zh ? '耗时' : 'Use Time', total ? elapsed(total) : null],
    [
      zh ? '网关耗时' : 'Gateway Time',
      gateway !== null ? elapsed(gateway) : null
    ],
    [
      zh ? '首字时间' : 'First Response Time',
      first ? first.toFixed(3) + 's' : null
    ],
    [ld.cost, cost],
    [
      zh ? '上游模型' : 'Upstream Model',
      getModelMappingInfo(log)?.upstreamModelName
    ],
    [zh ? '用户' : 'User', log.username],
    [zh ? '令牌' : 'Token', log.token_name],
    [zh ? '渠道' : 'Channel', admin ? log.channel : null],
    [
      ld.keyIndex,
      admin && billing?.is_multi_key && billing.key_index !== undefined
        ? '#' + billing.key_index
        : null
    ],
    [ld.channelInfo, channelIds.length > 1 ? channelIds.join(' → ') : null]
  ];
  const metrics = [
    [
      zh ? '耗时' : 'Duration',
      total ? elapsed(total) : '—',
      first ? 'TTFT ' + elapsed(first) : null
    ],
    [ld.speed, speed > 0 ? speed.toFixed(1) + ' tok/s' : '—'],
    [
      'Tokens',
      tokens.prompt.toLocaleString() +
        ' → ' +
        tokens.completion.toLocaleString()
    ],
    [ld.cost, cost]
  ];
  return (
    <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
      <header className="space-y-4 px-5 pb-4 pt-5 sm:px-6">
        <SheetTitle className="flex flex-wrap items-center gap-2 pr-6 text-base font-medium">
          {log.model_name && (
            <ModelLogo
              name={log.model_name}
              provider={log.source || log.model_name}
            />
          )}
          {log.model_name || ld.logContent}
          {log.type !== 2 && <LogType log={log} />}
          {!!log.is_stream && (
            <span className="ml-1 rounded-full border px-2 py-0.5 text-xs">
              Stream
            </span>
          )}
        </SheetTitle>
        <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
          <span>ID: {log.x_response_id || log.id}</span>
          {log.x_request_id && <span>RequestID: {log.x_request_id}</span>}
        </div>
        {path && (
          <p className="font-mono text-xs text-muted-foreground">{path}</p>
        )}
      </header>
      <div className="grid grid-cols-2 gap-px border-y bg-border sm:grid-cols-4">
        {metrics.map(([title, value, detail]) => (
          <div
            key={title}
            className="min-w-0 space-y-1 bg-card px-4 py-3 tabular-nums dark:bg-[#0a0d11]"
          >
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
              {title}
            </div>
            <div className="text-sm font-semibold">{value}</div>
            {detail && (
              <div className="font-mono text-[11px] text-muted-foreground">
                {detail}
              </div>
            )}
          </div>
        ))}
      </div>
      <Tabs defaultValue="basic">
        <div className="border-b px-5 py-4 sm:px-6">
          <TabsList className="grid h-9 w-full grid-cols-2 rounded-xl p-[3px]">
            <TabsTrigger
              className="rounded-[9px] px-1 dark:data-[state=active]:bg-[#2e343e]"
              value="basic"
            >
              {zh ? '基本信息' : 'Basic Info'}
            </TabsTrigger>
            <TabsTrigger
              className="rounded-[9px] px-1 dark:data-[state=active]:bg-[#2e343e]"
              value="billing"
            >
              {zh ? '计费与用量' : 'Billing & Usage'}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="basic" className="mt-0 space-y-6 p-5 sm:p-6">
          {admin && note && (
            <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-4 text-sm">
              {note}
            </p>
          )}
          <ResponseTiming timing={timing} output={tokens.completion} zh={zh} />
          <dl className="grid grid-cols-[minmax(0,36%)_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm leading-5 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
            {fields.map(([key, value]) =>
              value != null && value !== '' ? (
                <div className="contents" key={key}>
                  <dt className="text-muted-foreground">{key}:</dt>
                  <dd className="min-w-0 font-medium tabular-nums">{value}</dd>
                </div>
              ) : null
            )}
          </dl>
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
        <TabsContent value="billing" className="mt-0 p-5 sm:p-6">
          <BillingUsage log={log} cost={cost} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function BillingUsage({ log, cost }: { log: LogStat; cost: string }) {
  const { t, lang } = useLocale();
  const zh = lang === 'zh';
  const ld = t.logDetail;
  const tokens = getLogTokens(log);
  const billing = parseBillingDetails(log);
  const usage = parseUsageDetails(log);
  const other = parseLogOther(log);
  const duration = other?.billing_mode === 'duration';
  const { unit, metered, summary, rates } = modelPrices(billing, log);
  const labels = getUsageDetailsLabels(ld);
  const extras = Object.entries(rates.length ? {} : usage || {}).filter(
    ([key, count]) =>
      count != null &&
      count > 0 &&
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
  const rows: [string, number, string][] = rates.length
    ? rates.map((r) => [r.item, r.tokens, unitPrice(r.usd_per_million)])
    : [
        [
          zh ? '输入合计（含缓存）' : 'Input incl. cache',
          tokens.totalInput,
          ''
        ],
        [zh ? '未缓存输入' : 'Uncached input', tokens.uncachedInput, unit(1)]
      ];
  if (!rates.length && tokens.cacheRead)
    rows.push([
      zh ? '缓存读取' : 'Cache read',
      tokens.cacheRead,
      unit(billing?.claude_cache_read_ratio ?? billing?.cache_ratio)
    ]);
  if (!rates.length && tokens.cacheWrite) {
    const write = zh ? '缓存写入' : 'Cache write';
    const five = usage?.claude_cache_creation_5_m_tokens;
    const hour = usage?.claude_cache_creation_1_h_tokens;
    if (five || hour) {
      if (five)
        rows.push([
          write + ' · 5m',
          five,
          unit(billing?.claude_cache_5m_ratio)
        ]);
      if (hour)
        rows.push([
          write + ' · 1h',
          hour,
          unit(billing?.claude_cache_1h_ratio)
        ]);
    } else {
      const kimi = billing?.cache_write_tokens_1h != null;
      const long = Math.min(
        tokens.cacheWrite,
        Math.max(
          0,
          billing?.cache_write_tokens_1h ?? billing?.cache_write_tokens_12h ?? 0
        )
      );
      const short = tokens.cacheWrite - long;
      if (short)
        rows.push([
          write + (long ? (kimi ? ' · 5m' : ' · 30m') : ''),
          short,
          unit(billing?.create_cache_ratio)
        ]);
      if (long)
        rows.push([
          write + (kimi ? ' · 1h' : ' · 12h'),
          long,
          unit(
            kimi
              ? billing?.create_cache_ratio_1h
              : billing?.create_cache_ratio_12h
          )
        ]);
    }
  }
  if (!rates.length)
    rows.push([
      zh ? '输出' : 'Output',
      tokens.completion,
      unit(billing?.completion_ratio)
    ]);
  return (
    <div className="space-y-5 text-sm">
      {duration ? (
        <DurationBilling other={other} quota={log.quota} />
      ) : (
        <>
          {summary && !rates.length && (
            <div className="space-y-2 rounded-xl border bg-muted/20 p-4">
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {ld.modelPrice}
              </h3>
              <p className="font-medium tabular-nums">{summary}</p>
            </div>
          )}
          <table className="w-full text-right tabular-nums">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-3 text-left font-medium">
                  {zh ? '项目' : 'Item'}
                </th>
                <th className="font-medium">{zh ? '用量' : 'Usage'}</th>
                {metered && (
                  <th className="font-medium">
                    {zh ? '单价 / 百万' : 'Price / 1M'}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, count, price], i) => (
                <tr
                  key={label}
                  className={
                    'border-t ' +
                    (rates.length || !i || i === rows.length - 1
                      ? 'font-medium'
                      : 'text-muted-foreground [&>td:first-child]:pl-3')
                  }
                >
                  <td className="py-3 text-left">{label}</td>
                  <td className="pl-2">{count.toLocaleString()}</td>
                  {metered && <td className="pl-2">{price}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {extras.length > 0 && (
        <dl className="divide-y border-t">
          {extras.map(([key, count]) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 py-2"
            >
              <dt className="text-muted-foreground">{labels[key] || key}</dt>
              <dd className="tabular-nums">
                {count?.toLocaleString()}
                {usageCountKeys.has(key) ? '' : ' tokens'}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex justify-between border-t py-4 font-semibold">
        <span>{ld.cost}</span>
        <span className="tabular-nums">{cost}</span>
      </div>
    </div>
  );
}
