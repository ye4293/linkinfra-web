'use client';
import { useText } from '@/components/locale-text';
import {
  modelPrices,
  fetchCatalog,
  modelEntryKey,
  modelDetailHref,
  formatPrice as tokenPrice
} from '@/components/landing/catalog';
import { DiscountPrice } from '@/components/discount-price';
import { DurationPrice } from '@/components/duration-price';

import { useCallback, useEffect, useState, useRef } from 'react';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, KeyRound, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { apiKeyHref } from '@/lib/api-key-navigation';
import { SHOW_PUBLIC_USER_TIERS } from '@/lib/public-navigation';

import { get } from '@/app/lib/clientFetch';
import { useLocale } from '@/components/providers/locale-provider';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

import MetricCard from './components/metric-card';
import MetricsChart from './components/metrics-chart';
import StatusBadge from './components/status-badge';
import TimeRangeSelector from './components/time-range-selector';
import ChannelDetailTable from './components/channel-detail-table';
import type { ModelPlazaItem } from '@/lib/types/model-plaza';
import ProviderLogo, { ModelLogo } from './components/provider-logo';

import type {
  ModelMetricsDetail,
  MetricsTimeSeriesPoint,
  MetricsPeriod,
  ChannelMetrics
} from '@/lib/types/model-metrics';

const isAdmin = (role: unknown) => [10, 100].includes(Number(role));

function formatTimestamp(ts: number, period: MetricsPeriod): string {
  const date = new Date(ts * 1000);
  if (period === '1h' || period === '24h') {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatPrice(price: number): string {
  if (price === 0) return '$0';
  if (price < 0.001) return `$${price.toFixed(6)}`;
  if (price < 1) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(2)}`;
}

export default function ModelDetailView({
  channelId,
  sourceKey,
  returnTo = '/model-plaza'
}: {
  channelId?: string;
  sourceKey?: string;
  returnTo?: string;
}) {
  const tr = useText();
  const params = useParams();
  const { data: session } = useSession();
  const { t, lang } = useLocale();
  useDocumentTitle('Model details');

  const modelName = decodeURIComponent(params.model as string);
  const userIsAdmin = session?.user?.role ? isAdmin(session.user.role) : false;

  const [detail, setDetail] = useState<ModelMetricsDetail | null>(null);
  const [timeSeries, setTimeSeries] = useState<MetricsTimeSeriesPoint[]>([]);
  const [period, setPeriod] = useState<MetricsPeriod>('24h');
  const [loading, setLoading] = useState(true);
  const [tsLoading, setTsLoading] = useState(true);

  const detailGeneration = useRef(0);
  const seriesGeneration = useRef(0);
  const metric = (v: number | null | undefined, digits: number, unit = '') =>
    typeof v === 'number' ? `${v.toFixed(digits)}${unit}` : '—';

  const [offers, setOffers] = useState<ModelPlazaItem[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCatalogError(false);
    fetchCatalog(controller.signal, modelName)
      .then((data) => {
        if (!controller.signal.aborted)
          setOffers(data.models.filter((m) => m.model_name === modelName));
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogError(true);
      });
    return () => controller.abort();
  }, [modelName, retry]);

  // Fetch detail
  const fetchDetail = useCallback(async () => {
    const generation = ++detailGeneration.current;
    try {
      const res: any = await get('/api/model-plaza/metrics/detail', {
        model_name: modelName,
        period,
        ...(sourceKey ? { source_key: sourceKey } : {}),
        ...(channelId ? { channel_id: channelId } : {})
      });
      if (generation === detailGeneration.current && res?.success && res.data) {
        setDetail(res.data);
      }
    } catch {
      // ignore
    } finally {
      if (generation === detailGeneration.current) setLoading(false);
    }
  }, [modelName, channelId, sourceKey, period]);

  // Fetch time series
  const fetchTimeSeries = useCallback(async () => {
    const generation = ++seriesGeneration.current;
    setTsLoading(true);
    try {
      const res: any = await get('/api/model-plaza/metrics/timeseries', {
        model_name: modelName,
        period,
        ...(sourceKey ? { source_key: sourceKey } : {}),
        ...(channelId ? { channel_id: channelId } : {})
      });
      if (
        generation === seriesGeneration.current &&
        res?.success &&
        res.data?.points
      ) {
        setTimeSeries(res.data.points);
      }
    } catch {
      // ignore
    } finally {
      if (generation === seriesGeneration.current) setTsLoading(false);
    }
  }, [modelName, period, sourceKey, channelId]);

  useEffect(() => {
    setDetail(null);
    fetchDetail();
    return () => {
      detailGeneration.current++;
    };
  }, [fetchDetail]);

  useEffect(() => {
    setTimeSeries([]);
    fetchTimeSeries();
    return () => {
      seriesGeneration.current++;
    };
  }, [fetchTimeSeries]);

  // Auto-refresh every 5 minutes
  useEffect(() => {
    const interval = setInterval(
      () => {
        fetchDetail();
        fetchTimeSeries();
      },
      5 * 60 * 1000
    );
    return () => clearInterval(interval);
  }, [fetchDetail, fetchTimeSeries]);

  const current = detail?.current;
  const period24h = detail?.period_24h;
  const pricing = detail?.pricing;
  const context = pricing?.context_pricing;
  const claude = modelName.startsWith('claude-');
  const longWrite = claude ? context?.write_1h : context?.write_12h;
  const showWrites =
    !/^(qwen|gemini-)/i.test(modelName) &&
    context?.write != null &&
    longWrite != null;
  const prices = pricing ? modelPrices(pricing, '') : null;

  // Prepare chart data
  const chartData = timeSeries.map((p) => ({
    time: formatTimestamp(p.timestamp, period),
    latency: p.avg_latency == null ? null : Number(p.avg_latency.toFixed(2)),
    speed: p.avg_speed == null ? null : Number(p.avg_speed.toFixed(1)),
    success_rate:
      p.success_rate == null ? null : Number((p.success_rate * 100).toFixed(1)),
    requests: p.total_requests,
    prompt_tokens: p.prompt_tokens,
    completion_tokens: p.completion_tokens
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-6">
        <Button variant="ghost" size="sm" className="-ml-2 mb-3" asChild>
          <Link href={returnTo}>
            <ArrowLeft className="mr-1 h-4 w-4" />
            {t.modelDetail?.back || 'Back'}
          </Link>
        </Button>

        <div className="flex flex-wrap items-center gap-3">
          <ModelLogo
            name={modelName}
            provider={detail?.provider || modelName}
          />
          <h1 className="break-all text-2xl font-bold tracking-tight">
            {modelName}
          </h1>
          {detail?.provider && <ProviderLogo provider={detail.provider} />}
          {detail && current && (
            <StatusBadge
              status={
                detail.stale
                  ? 'no_data'
                  : current.status ??
                    (current.success_rate == null
                      ? 'no_data'
                      : current.success_rate >= 0.95
                      ? 'healthy'
                      : current.success_rate >= 0.8
                      ? 'degraded'
                      : 'down')
              }
              showLabel
            />
          )}
        </div>
        <p className="mt-1 break-all font-mono text-sm text-muted-foreground">
          {detail?.provider?.toLowerCase() || ''}/{modelName}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild>
            <Link href={apiKeyHref(Boolean(session), modelName, lang)}>
              <KeyRound className="mr-2 h-4 w-4" />
              {tr('Get API key')}
            </Link>
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              navigator.clipboard
                .writeText(modelName)
                .then(() => toast.success(tr('Model ID copied')))
                .catch(() => toast.error(tr('Unable to copy model ID')))
            }
          >
            <Copy className="mr-2 h-4 w-4" />
            {tr('Copy model ID')}
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {tr(
            'Already have a key? Use it with this model ID. The same key works across models available to your account.'
          )}
        </p>
      </div>

      {catalogError && (
        <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
          {lang === 'zh' ? '重新加载供应商' : 'Retry loading providers'}
        </Button>
      )}
      {offers.length > 0 && offers[0].model_name === modelName && (
        <section className="mb-6">
          <h2 className="mb-3 font-semibold">
            {t.modelPlaza.provider} ({offers.length})
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {offers.map((m) => {
              const href = modelDetailHref(m);
              const active = sourceKey
                ? sourceKey === m.source_key
                : !!channelId && channelId === String(m.channel_id);
              const p = modelPrices(m, '');
              return (
                <Link
                  key={modelEntryKey(m)}
                  prefetch={false}
                  scroll={false}
                  aria-current={active ? 'page' : undefined}
                  href={
                    href +
                    (href.includes('?') ? '&' : '?') +
                    'returnTo=' +
                    encodeURIComponent(returnTo)
                  }
                  className={`rounded-xl border p-4 transition hover:border-primary ${
                    active ? 'border-primary bg-primary/5' : 'bg-card'
                  }`}
                >
                  <ProviderLogo provider={m.provider} />
                  <div className="mt-2 text-sm font-medium tabular-nums">
                    {m.price_type === 'ratio' ? (
                      <>
                        {lang === 'zh' ? '输入' : 'Input'} {tokenPrice(p.input)}
                        /M · {lang === 'zh' ? '输出' : 'Output'}{' '}
                        {tokenPrice(p.output)}/M
                      </>
                    ) : m.price_type === 'fixed' ? (
                      tokenPrice(p.fixed) + (lang === 'zh' ? '/次' : '/call')
                    ) : (
                      tokenPrice(p.duration) +
                      (lang === 'zh' ? '/分钟' : '/min')
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-lg" />
        </div>
      ) : (
        <>
          {/* Pricing summary */}
          {pricing && (
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricCard
                title={
                  pricing.price_type === 'duration'
                    ? t.durationPricing.price
                    : t.modelDetail?.inputPrice || 'Input Price'
                }
                value={
                  <DiscountPrice
                    original={
                      pricing.price_type === 'duration'
                        ? pricing.base_duration_price_per_minute
                        : pricing.price_type === 'fixed'
                        ? pricing.base_fixed_price
                        : pricing.base_input_price
                    }
                    final={
                      pricing.price_type === 'duration'
                        ? prices?.duration
                        : pricing.price_type === 'fixed'
                        ? prices?.fixed
                        : prices?.input
                    }
                    unit={
                      pricing.price_type === 'duration'
                        ? ' / min'
                        : pricing.price_type === 'fixed'
                        ? ' / call'
                        : '/M'
                    }
                  />
                }
              />
              <MetricCard
                title={t.modelDetail?.outputPrice || 'Output Price'}
                value={
                  pricing.price_type !== 'ratio' ? (
                    '-'
                  ) : (
                    <DiscountPrice
                      original={pricing.base_output_price}
                      final={prices?.output}
                      unit="/M"
                    />
                  )
                }
              />
              <MetricCard
                title={t.modelDetail?.priceType || 'Type'}
                value={
                  pricing.price_type === 'duration'
                    ? t.durationPricing.perDuration
                    : pricing.price_type === 'fixed'
                    ? t.modelPlaza.perCall
                    : t.modelPlaza.tokenBased
                }
              />
              <MetricCard
                title={
                  detail?.as_of
                    ? lang === 'zh'
                      ? '24h 上游调用'
                      : '24h upstream calls'
                    : t.modelDetail?.requests24h || '24h Requests'
                }
                value={
                  period24h ? period24h.total_requests.toLocaleString() : '—'
                }
                subtitle={
                  period24h?.final_requests != null
                    ? `${
                        lang === 'zh' ? '最终请求' : 'Final requests'
                      }: ${period24h.final_requests.toLocaleString()}`
                    : undefined
                }
              />
            </div>
          )}

          {pricing?.context_pricing && prices && (
            <Card className="mb-6">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">
                  {lang === 'zh'
                    ? '上下文阶梯价 · 美元 / 百万 token'
                    : 'Context pricing · USD / 1M tokens'}
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
                  <thead className="text-muted-foreground">
                    <tr>
                      {(lang === 'zh'
                        ? [
                            '输入 token',
                            '输入',
                            '输出',
                            '缓存读取',
                            claude ? '写入 5 分钟' : '写入 30 分钟',
                            claude ? '写入 1 小时' : '写入 12 小时'
                          ]
                        : [
                            'Input tokens',
                            'Input',
                            'Output',
                            'Read',
                            claude ? '5m write' : '30m write',
                            claude ? '1h write' : '12h write'
                          ]
                      )
                        .slice(0, showWrites ? 6 : 4)
                        .map((label) => (
                          <th
                            className="px-3 py-2 font-medium first:text-left"
                            key={label}
                          >
                            {label}
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { after: 0, input: 1, output: 1 },
                      ...(pricing.context_pricing.tiers ?? [])
                    ].map((tier, i, rows) => {
                      const rates = pricing.context_pricing!;
                      const input = prices.input * tier.input;
                      const upper = rows[i + 1]?.after;
                      return (
                        <tr key={tier.after} className="border-t">
                          <td className="px-3 py-2 text-left">
                            {(tier.after + (i ? 1 : 0)).toLocaleString('en-US')}{' '}
                            – {upper?.toLocaleString('en-US') ?? '∞'}
                          </td>
                          <td className="px-3">{tokenPrice(input)}</td>
                          <td className="px-3">
                            {tokenPrice(prices.output * tier.output)}
                          </td>
                          <td className="px-3">
                            {tokenPrice(input * rates.read)}
                          </td>
                          {showWrites && rates.write != null && (
                            <>
                              {' '}
                              <td className="px-3">
                                {tokenPrice(input * rates.write)}
                              </td>
                              <td className="px-3">
                                {tokenPrice(input * longWrite)}
                              </td>
                            </>
                          )}{' '}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {/* Performance metrics */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {t.modelDetail?.performance || tr('Performance')}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                {lang === 'zh'
                  ? detail?.source_key
                    ? '当前来源全部渠道 · 上游调用统计'
                    : '该模型所有渠道的汇总'
                  : detail?.as_of
                  ? 'All channels for this source · upstream attempts'
                  : 'All channels for this model'}
              </span>
            </h2>
            <div className="flex items-center gap-2">
              <TimeRangeSelector value={period} onChange={setPeriod} />
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => {
                  fetchDetail();
                  fetchTimeSeries();
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {detail?.as_of && (
            <p className="mb-3 text-xs text-muted-foreground">
              {tr('Updated through')}:{' '}
              {new Date(detail.as_of * 1000).toLocaleString()}
              {detail.stale
                ? ' · ' + (lang === 'zh' ? '数据延迟' : 'Data delayed')
                : ''}
              {detail.partial
                ? ' · ' + (lang === 'zh' ? '部分覆盖' : 'Partial coverage')
                : ''}
            </p>
          )}
          {/* Metric cards row 1 */}
          {current && (
            <>
              <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricCard
                  title={t.modelDetail?.successRate || 'Success Rate'}
                  value={metric(
                    current.success_rate == null
                      ? null
                      : current.success_rate * 100,
                    1,
                    '%'
                  )}
                />
                <MetricCard
                  title={t.modelDetail?.avgLatency || 'Avg Latency'}
                  value={metric(current.avg_latency, 2, 's')}
                />
                <MetricCard
                  title={t.modelDetail?.avgSpeed || 'Avg Speed'}
                  value={metric(current.avg_speed, 1, ' t/s')}
                />
                <MetricCard
                  title={detail?.as_of ? tr('Calls/min') : 'RPM'}
                  value={current.rpm.toFixed(1)}
                />
              </div>
              <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <MetricCard
                  title="P50"
                  value={metric(current.p50_latency, 2, 's')}
                />
                <MetricCard
                  title="P95"
                  value={metric(current.p95_latency, 2, 's')}
                />
                <MetricCard
                  title="P99"
                  value={`${current.percentile_capped ? '≥ ' : ''}${metric(
                    current.p99_latency,
                    2,
                    's'
                  )}`}
                />
                <MetricCard
                  title="TTFT"
                  value={metric(current.avg_first_word, 2, 's')}
                  subtitle={t.modelDetail?.ttftDesc || 'First Token'}
                />
              </div>
            </>
          )}

          {/* Charts */}
          {chartData.length > 0 && (
            <div className="space-y-4">
              {/* Latency trend */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">
                    {t.modelDetail?.latencyTrend || 'Latency Trend'}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <MetricsChart
                    type="area"
                    data={chartData}
                    dataKeys={[
                      {
                        key: 'latency',
                        label: t.modelDetail?.avgLatency || 'Avg Latency',
                        color: 'hsl(var(--chart-1))'
                      }
                    ]}
                    xAxisKey="time"
                    yAxisFormatter={(v) => `${v}s`}
                  />
                </CardContent>
              </Card>

              {/* Speed + Success rate side by side */}
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">
                      {t.modelDetail?.speedTrend || tr('Speed (TPS)')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <MetricsChart
                      type="area"
                      data={chartData}
                      dataKeys={[
                        {
                          key: 'speed',
                          label: t.modelDetail?.avgSpeed || 'Speed',
                          color: 'hsl(var(--chart-2))'
                        }
                      ]}
                      xAxisKey="time"
                      yAxisFormatter={(v) => `${v}`}
                      height={200}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium">
                      {t.modelDetail?.successRateTrend || 'Success Rate'}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <MetricsChart
                      type="area"
                      data={chartData}
                      dataKeys={[
                        {
                          key: 'success_rate',
                          label: t.modelDetail?.successRate || 'Success Rate',
                          color: 'hsl(var(--chart-3))'
                        }
                      ]}
                      xAxisKey="time"
                      yAxisFormatter={(v) => `${v}%`}
                      height={200}
                    />
                  </CardContent>
                </Card>
              </div>

              {/* Token usage */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">
                    {t.modelDetail?.tokenUsage || 'Token Usage'}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <MetricsChart
                    type="bar"
                    data={chartData}
                    dataKeys={[
                      {
                        key: 'prompt_tokens',
                        label: 'Prompt',
                        color: 'hsl(var(--chart-4))',
                        stacked: true
                      },
                      {
                        key: 'completion_tokens',
                        label: 'Completion',
                        color: 'hsl(var(--chart-5))',
                        stacked: true
                      }
                    ]}
                    xAxisKey="time"
                    yAxisFormatter={(v) =>
                      v >= 1000000
                        ? `${(v / 1000000).toFixed(1)}M`
                        : v >= 1000
                        ? `${(v / 1000).toFixed(0)}K`
                        : `${v}`
                    }
                  />
                </CardContent>
              </Card>
            </div>
          )}

          {/* Pricing detail table */}
          {pricing &&
            SHOW_PUBLIC_USER_TIERS &&
            pricing.group_prices &&
            pricing.group_prices.length > 0 && (
              <Card className="mt-4">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    {t.modelDetail?.pricingDetail || 'Pricing Detail'}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="pb-2 text-left font-medium text-muted-foreground">
                            {t.modelDetail?.userTier || 'Tier'}
                          </th>
                          <th className="pb-2 text-right font-medium text-muted-foreground">
                            {pricing.price_type === 'duration'
                              ? t.durationPricing.price
                              : t.modelDetail?.inputPrice || tr('Input')}
                          </th>
                          <th className="pb-2 text-right font-medium text-muted-foreground">
                            {t.modelDetail?.outputPrice || tr('Output')}
                          </th>
                          <th className="pb-2 text-right font-medium text-muted-foreground">
                            {t.modelPlaza?.discount || tr('Discount')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {pricing.group_prices.map((gp) => (
                          <tr
                            key={gp.group_key}
                            className="border-b last:border-0"
                          >
                            <td className="py-2">{gp.display_name}</td>
                            <td className="py-2 text-right">
                              {pricing.price_type === 'duration' ? (
                                <DurationPrice
                                  value={gp.final_duration_price_per_minute}
                                />
                              ) : pricing.price_type === 'fixed' ? (
                                formatPrice(gp.final_fixed_price)
                              ) : (
                                `${formatPrice(gp.final_input_price)}/M`
                              )}
                            </td>
                            <td className="py-2 text-right">
                              {pricing.price_type !== 'ratio'
                                ? '-'
                                : `${formatPrice(gp.final_output_price)}/M`}
                            </td>
                            <td className="py-2 text-right">
                              {gp.combined_discount < 1
                                ? `${Math.round(
                                    (1 - gp.combined_discount) * 100
                                  )}% OFF`
                                : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

          {/* Admin channel detail */}
          {/* 渠道明细：仅当后端返回 channels 时显示（后端已做权限校验） */}
          {detail?.channels !== undefined && detail?.channels !== null && (
            <div className="mt-4">
              <ChannelDetailTable channels={detail.channels} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
