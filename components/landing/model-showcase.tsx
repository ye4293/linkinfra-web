'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowRight,
  ArrowUpRight,
  Pause,
  Play,
  RefreshCw,
  LayoutGrid,
  Coins,
  Clock3,
  Hash,
  Copy
} from 'lucide-react';
import { useLocale } from '@/components/providers/locale-provider';
import { ProviderLogoMark } from '@/sections/model-plaza/components/provider-logo';
import type {
  GroupConfigItem,
  ModelPlazaItem,
  ProviderInfo
} from '@/lib/types/model-plaza';
import {
  formatPrice,
  type modelCollections,
  modelDetailHref,
  modelPrices,
  modelTitle,
  showcaseModels
} from './catalog';
import s from './home.module.css';

function providerLabel(provider: string) {
  const name = provider.split('/')[0].trim();
  switch (name.toLowerCase()) {
    case 'claude':
      return 'Claude';
    case 'zhipu':
      return 'Z.ai';
    case 'minimax':
      return 'MiniMax';
    default:
      return name || provider;
  }
}

function providerHref(name: string) {
  return { pathname: '/model-plaza', query: { provider: name } };
}

export function ProviderNodes({ providers }: { providers: ProviderInfo[] }) {
  const { lang } = useLocale();
  if (!providers.length) return null;
  return (
    <div className={s.providerNodes}>
      {providers.slice(0, 6).map(({ name }) => (
        <Link
          key={name}
          href={providerHref(name)}
          prefetch={false}
          aria-label={
            lang === 'zh'
              ? `查看 ${name} 的模型`
              : `Explore models from ${name}`
          }
        >
          <ProviderLogoMark provider={name} size={22} />
          <span>{providerLabel(name)}</span>
        </Link>
      ))}
    </div>
  );
}

function ProviderStrip({ providers }: { providers: ProviderInfo[] }) {
  const { lang } = useLocale();
  const [paused, setPaused] = useState(false);
  const zh = lang === 'zh';
  const scrolling = providers.length >= 8;

  return (
    <section className={s.providers} aria-labelledby="provider-heading">
      <h2 id="provider-heading">{zh ? '模型供应商' : 'Model providers'}</h2>
      <div
        className={s.providerViewport}
        data-scroll={scrolling}
        data-paused={paused}
      >
        <div className={s.providerTrack}>
          {(scrolling ? [0, 1] : [0]).map((copy) => (
            <div className={s.providerList} key={copy} aria-hidden={copy === 1}>
              {providers.map(({ name }) => (
                <Link
                  key={name}
                  tabIndex={copy ? -1 : undefined}
                  href={providerHref(name)}
                  prefetch={false}
                  title={name}
                >
                  <span aria-hidden>
                    <ProviderLogoMark provider={name} size={22} />
                  </span>
                  {providerLabel(name)}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
      {scrolling && (
        <button
          type="button"
          className={s.pause}
          onClick={() => setPaused((value) => !value)}
          aria-label={
            paused
              ? zh
                ? '继续滚动'
                : 'Resume scrolling'
              : zh
              ? '暂停滚动'
              : 'Pause scrolling'
          }
        >
          {paused ? <Play size={13} /> : <Pause size={13} />}
        </button>
      )}
    </section>
  );
}

function ModelCard({
  model,
  group
}: {
  model: ModelPlazaItem;
  group?: GroupConfigItem;
}) {
  const { lang, t } = useLocale();
  const zh = lang === 'zh';
  const prices = modelPrices(model, group?.group_key || '');
  const ratio = model.price_type === 'ratio';
  const duration = model.price_type === 'duration';
  const copyLabel = zh ? '复制模型 ID' : 'Copy model ID';
  async function copyId() {
    try {
      await navigator.clipboard.writeText(model.model_name);
      toast.success(zh ? '已复制模型 ID' : 'Model ID copied');
    } catch {
      toast.error(
        zh
          ? '复制失败，请手动复制模型 ID。'
          : 'Select and copy the model ID manually.'
      );
    }
  }
  return (
    <article className={s.modelCard}>
      <div className={s.cardTop}>
        <span className={s.providerIcon} aria-hidden>
          <ProviderLogoMark provider={model.provider} size={20} />
        </span>
        <span title={model.provider}>{providerLabel(model.provider)}</span>
        <span className={s.unit}>
          {ratio
            ? zh
              ? '每百万 Token'
              : 'Per 1M tokens'
            : duration
            ? zh
              ? '每分钟'
              : 'Per minute'
            : t.modelPlaza.perUnit}
        </span>
      </div>
      <h3>
        <Link
          href={modelDetailHref(model)}
          prefetch={false}
          title={modelTitle(model.model_name)}
        >
          {modelTitle(model.model_name)}
        </Link>
      </h3>
      <div className={s.modelId}>
        <code title={model.model_name}>{model.model_name}</code>
        <button
          type="button"
          aria-label={copyLabel + ' ' + model.model_name}
          title={copyLabel}
          onClick={copyId}
        >
          <Copy size={13} />
        </button>
      </div>
      <div className={s.priceRow}>
        {ratio ? (
          <>
            <span>
              {t.modelPlaza.input} <strong>{formatPrice(prices.input)}</strong>
            </span>
            <span>
              {t.modelPlaza.output}{' '}
              <strong>{formatPrice(prices.output)}</strong>
            </span>
          </>
        ) : (
          <span>
            {zh ? '价格' : 'Price'}{' '}
            <strong>
              {formatPrice(duration ? prices.duration : prices.fixed)}
            </strong>
          </span>
        )}
        <ArrowUpRight size={16} aria-hidden />
      </div>
    </article>
  );
}

type Collections = ReturnType<typeof modelCollections>;

export function ModelShowcase({
  collections,
  providers,
  group,
  loading,
  error,
  retry
}: {
  collections: Collections;
  providers: ProviderInfo[];
  group?: GroupConfigItem;
  loading: boolean;
  error: boolean;
  retry: () => void;
}) {
  const { lang } = useLocale();
  const c = (cn: string, en: string) => (lang === 'zh' ? cn : en);

  const [billing, setBilling] = useState<keyof Collections>('all');
  const filters = [
    { key: 'all', label: c('全部', 'All'), Icon: LayoutGrid },
    { key: 'ratio', label: c('按 Token', 'Per token'), Icon: Coins },
    { key: 'fixed', label: c('按次', 'Per call'), Icon: Hash },
    { key: 'duration', label: c('按时长', 'Per minute'), Icon: Clock3 }
  ] as const;
  const models = collections[billing];
  return (
    <>
      {providers.length > 0 && <ProviderStrip providers={providers} />}
      <section
        className={`${s.container} ${s.showcase}`}
        aria-labelledby="models-heading"
      >
        <div className={s.showcaseHeading}>
          <div>
            <h2 id="models-heading">{c('模型与价格', 'Explore models')}</h2>
            <p>
              {c(
                '选择模型，查看详细价格和运行指标。',
                'Select a model to see full pricing and performance.'
              )}
            </p>
          </div>
          <Link
            href={
              billing === 'all'
                ? '/model-plaza'
                : '/model-plaza?billing=' + billing
            }
            className={s.textLink}
          >
            {c('查看全部', 'View all')} <ArrowRight size={16} />
          </Link>
        </div>
        {collections.all.length > 0 && (
          <div
            className={s.filters}
            role="group"
            aria-label={c('计费方式', 'Billing type')}
          >
            {filters.map(({ key, label, Icon }) => (
              <button
                type="button"
                key={key}
                aria-pressed={billing === key}
                disabled={collections[key].length === 0}
                onClick={() => setBilling(key)}
              >
                <Icon size={16} aria-hidden />
                {label} <span>{collections[key].length}</span>
              </button>
            ))}
          </div>
        )}
        {loading ? (
          <div
            className={s.modelGrid}
            role="status"
            aria-label={c('正在读取模型', 'Loading models')}
          >
            {[0, 1, 2, 3].map((n) => (
              <div className={s.skeleton} key={n} />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className={s.empty}>
            {c('暂时无法读取模型', 'Models are temporarily unavailable')}
            <button type="button" onClick={retry} className={s.textLink}>
              <RefreshCw size={14} /> {c('重试', 'Retry')}
            </button>
          </div>
        ) : models.length === 0 ? (
          <p className={s.empty}>{c('暂无公开模型', 'No public models yet')}</p>
        ) : (
          <div className={s.modelGrid}>
            {showcaseModels(models).map((model) => (
              <ModelCard key={model.model_name} model={model} group={group} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
