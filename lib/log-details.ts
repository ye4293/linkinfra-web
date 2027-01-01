import type { LogStat } from './types/log';
import type { BillingDetails } from '@/sections/log/tables/columns';

export interface LogRequest {
  path?: string;
  started_at_ms?: number;
  gateway_ms?: number;
  first_token_ms?: number;
  max_output?: number;
  size_bytes?: number;
  effort?: string;
  cache_breakpoints?: number;
}

const valid = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0;

const dollars = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 10,
  useGrouping: false
});

export function unitPrice(price?: number) {
  if (!valid(price)) return '—';
  const formatted = dollars.format(price);
  return '$' + (price > 0 && formatted === '0' ? price.toString() : formatted);
}

// 音频和图片的单价写在正文中。只允许完整的单价行，避免把其他管理诊断带入个人页或导出。
function recordedPrice(log?: LogStat) {
  if (log?.type !== 2 || !log.content) return '';
  const line = log.content;
  if (/^\$\d+(?:\.\d+)? \/ (?:request|image|minute)$/.test(line)) return line;
  const entries = line.split(', ');
  return entries.length <= 3 &&
    entries.every((entry) =>
      /^(?:(?:text|image|audio) )?(?:input|output) \$\d+(?:\.\d+)? \/ 1M tokens$/i.test(
        entry
      )
    )
    ? line
    : '';
}

// 单价取请求记录的阶梯，实扣金额另用 quota，不能用当前模型配置回算历史价格。
export function modelPrices(billing: BillingDetails | null, log?: LogStat) {
  const input =
    billing?.billing_type === 'token' && valid(billing.model_ratio)
      ? billing.model_ratio * 2
      : undefined;
  const unit = (factor?: number) =>
    input !== undefined && valid(factor) ? unitPrice(input * factor) : '—';
  // 多模态用量的缓存也按模态结算，不能给所有输入都套用文字单价。
  const recordedRates = billing?.token_rates;
  const rates = Array.isArray(recordedRates)
    ? recordedRates.filter(
        (r) =>
          r &&
          typeof r.item === 'string' &&
          /^(?:(?:Text|Audio|Image) (?:input|output)|Cached (?:text|audio|image)|Reasoning)$/.test(
            r.item
          ) &&
          valid(r.tokens) &&
          valid(r.usd_per_million)
      )
    : [];
  let summary = '';
  if (rates.length) {
    summary = rates
      .map((r) => r.item + ' ' + unitPrice(r.usd_per_million) + ' / 1M tokens')
      .join(', ');
  } else if (input !== undefined) {
    const prices = ['Input ' + unit(1) + ' / 1M tokens'];
    if (valid(billing?.completion_ratio))
      prices.push('output ' + unit(billing?.completion_ratio) + ' / 1M tokens');
    summary = prices.join(', ');
  } else if (
    billing?.billing_type === 'fixed_price' &&
    valid(billing.model_price)
  ) {
    summary = unitPrice(billing.model_price) + ' / request';
  } else {
    summary = recordedPrice(log);
  }
  return {
    metered: input !== undefined || rates.length > 0,
    unit,
    summary,
    rates
  };
}

function safePath(value?: string) {
  if (typeof value !== 'string' || !/^\/(?!\/)/.test(value)) return '';
  const [path, query] = value.split(/[?#]/);
  return (
    path +
    (new URLSearchParams(query).get('beta') === 'true' ? '?beta=true' : '')
  );
}

// 只替换已知的旧计费文案，保留诊断及错误正文。旧记录缺少精确单价时不反推舍入过的倍率。
export function logText(log: LogStat, billing: BillingDetails | null) {
  const raw = log.content || '';
  if (log.type !== 2) return { note: raw, path: '', csv: raw };
  const { summary } = modelPrices(billing, log);
  const native =
    /^(?:Claude API|Gemini API|openai response API) (\/\S*)$/i.exec(raw);
  const path = safePath(billing?.request?.path || native?.[1]);
  const legacy =
    /^(?:模型倍率|模型固定价格|model (?:ratio|fixed price|price))\s/i.test(
      raw
    ) || /^Gemini (?:Form|JSON) Request - Model: .*?, group ratio:/i.test(raw);
  const priceOnly =
    legacy ||
    native ||
    raw === 'System One usage billing' ||
    raw === summary ||
    (summary && /^Input \$[\d.]+ \/ 1M tokens/.test(raw));
  const note = priceOnly ? '' : raw;
  const csv = priceOnly ? [path, summary].filter(Boolean).join(' · ') : raw;
  return { note, path, csv };
}

export function logTiming(log: LogStat, request?: LogRequest) {
  const total = valid(log.duration) ? log.duration : 0;
  const gatewayMS = request?.gateway_ms;
  const gateway =
    valid(gatewayMS) && gatewayMS < total * 1000 ? gatewayMS / 1000 : null;
  // 原生协议旧行的首字时间可能包含失败重试，新行使用成功尝试的观测值。
  const measured = request
    ? (request.first_token_ms ?? 0) / 1000
    : log.first_word_latency;
  const first = measured > (gateway ?? 0) && measured < total ? measured : null;
  const generation = first === null ? null : total - first;
  const speed =
    generation && log.completion_tokens > 0
      ? log.completion_tokens / generation
      : 0;
  return { total, gateway, first, generation, speed };
}

export function elapsed(seconds: number) {
  if (seconds > 0 && seconds < 0.001) return '<1ms';
  return seconds < 1
    ? Math.round(seconds * 1000) + 'ms'
    : seconds.toFixed(2) + 's';
}
