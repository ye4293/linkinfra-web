'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { useLocale } from '@/components/providers/locale-provider';
import {
  contextPayload,
  nextTier,
  type ContextModel,
  type Tier
} from '@/lib/context-pricing';
import { formatPrice } from '@/components/landing/catalog';

export default function ContextEditor({
  model,
  close,
  saved
}: {
  model: ContextModel;
  close: () => void;
  saved: (raw: string) => void;
}) {
  const { lang, t } = useLocale();
  const zh = lang === 'zh';
  const previous = model.context_pricing;
  const [tiers, setTiers] = useState<Tier[]>(previous?.tiers ?? []);
  const [busy, setBusy] = useState(false);
  const [longPrice, setLongPrice] = useState(
    previous?.write_12h_ratio == null
      ? ''
      : String(previous.write_12h_ratio * model.input_price)
  );
  const payload = contextPayload(model, tiers, longPrice);
  const claude = model.model_name.startsWith('claude-');
  const showWrites =
    !/^(gemini-|qwen)/i.test(model.model_name) &&
    (/^gpt-(5\.6-|6)/.test(model.model_name) ||
      model.create_cache_ratio > 0 ||
      previous?.write_12h_ratio != null);
  const write =
    (model.effective_cache_write_ratio ?? model.create_cache_ratio) *
    model.input_price;
  const preview = (input: number, output: number) => {
    const values = [
      model.input_price * input,
      model.output_price * output,
      model.cache_ratio * model.input_price * input
    ];
    if (showWrites)
      values.push(
        write * input,
        (claude
          ? 1.6 * write
          : longPrice === ''
          ? 2 * write
          : Number(longPrice)) * input
      );
    return values.map(formatPrice).join('  /  ');
  };
  async function save() {
    if (!payload) return;
    setBusy(true);
    try {
      const res = await fetch('/api/pricing/context', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await res.json();
      if (!res.ok || !result.success || typeof result.data !== 'string')
        throw new Error(result.message || t.pricing.saveFailed);
      saved(result.data);
      toast.success(t.pricing.saveSuccess);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t.pricing.saveFailed
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{zh ? '阶梯计费' : 'Context tiers'}</DialogTitle>
          <DialogDescription className="break-all font-mono">
            {model.model_name}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1 rounded-lg bg-muted p-3 text-sm">
          <p className="text-muted-foreground">
            {zh
              ? '每百万 token · 输入 / 输出 / 读取'
              : 'Per 1M tokens · Input / Output / Read'}
            {showWrites &&
              (claude
                ? zh
                  ? ' / 写入 5 分钟 / 写入 1 小时'
                  : ' / 5m write / 1h write'
                : zh
                ? ' / 写入 30 分钟 / 写入 12 小时'
                : ' / 30m write / 12h write')}
          </p>
          <p className="font-medium tabular-nums">{preview(1, 1)}</p>
        </div>
        <p className="text-sm text-muted-foreground">
          {zh
            ? '输入总量含缓存。超过阈值后，整次请求使用该档价格，缓存跟随输入倍率。'
            : 'Total input includes cache. Above the threshold, rates apply to the whole request. Cache scales with input.'}
        </p>
        {!claude && (showWrites || previous?.write_12h_ratio != null) && (
          <label className="space-y-1 text-sm">
            {zh
              ? '12 小时写入单价（美元 / 百万 token）'
              : '12h write price (USD / 1M tokens)'}
            <Input
              type="number"
              min="0"
              step="any"
              placeholder={
                (zh ? '自动 · ' : 'Auto · ') + formatPrice(2 * write)
              }
              value={longPrice}
              onChange={(e) => setLongPrice(e.target.value)}
            />
          </label>
        )}
        {tiers.map((tier, i) => (
          <div key={i} className="space-y-2 rounded-lg border p-3">
            <div className="grid grid-cols-3 gap-2">
              {(['after', 'input', 'output'] as const).map((field, j) => (
                <label key={field} className="space-y-1 text-xs">
                  {
                    (zh
                      ? ['超过 token 数', '输入倍率', '输出倍率']
                      : ['Above tokens', 'Input ×', 'Output ×'])[j]
                  }
                  <Input
                    type="number"
                    step={j ? 'any' : 1}
                    min={j ? 0 : 1}
                    value={Number.isFinite(tier[field]) ? tier[field] : ''}
                    onChange={(e) => {
                      const v = e.target.valueAsNumber;
                      setTiers(
                        tiers.map((row, k) =>
                          k === i ? { ...row, [field]: v } : row
                        )
                      );
                    }}
                  />
                </label>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm tabular-nums">
                {preview(tier.input, tier.output)}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setTiers(tiers.filter((_, k) => k !== i))}
              >
                {zh ? '移除' : 'Remove'}
              </Button>
            </div>
          </div>
        ))}
        <Button
          variant="outline"
          onClick={() =>
            setTiers([...tiers, nextTier(model.model_name, tiers)])
          }
        >
          {zh ? '添加阶梯' : 'Add tier'}
        </Button>
        {!payload && (
          <p role="alert" className="text-sm text-destructive">
            {zh
              ? '阈值须为递增正整数，倍率须大于 0 且不超过 1000，价格不能为负。'
              : 'Use increasing positive integer thresholds, multipliers in (0,1000] and nonnegative prices.'}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={close}>
            {zh ? '取消' : 'Cancel'}
          </Button>
          <Button
            disabled={busy || !payload || ('remove' in payload && !previous)}
            onClick={save}
          >
            {payload && 'remove' in payload
              ? zh
                ? '恢复单一价格'
                : 'Restore flat pricing'
              : t.pricing.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
