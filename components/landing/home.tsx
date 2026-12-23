'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSession } from 'next-auth/react';
import { apiKeyHref } from '@/lib/api-key-navigation';
import { docsHref } from '@/lib/public-navigation';
import {
  ArrowRight,
  Layers3,
  LayoutGrid,
  Network,
  KeyRound,
  ChartNoAxesColumn,
  Code2
} from 'lucide-react';
import { useLocale } from '@/components/providers/locale-provider';
import { useSystemConfig } from '@/hooks/use-system-config';
import { ModelShowcase, ProviderNodes } from './model-showcase';
import { ModelSearch } from './model-search';
import type { ModelPlazaResponse } from '@/lib/types/model-plaza';
import {
  fetchCatalog,
  modelTitle,
  modelCollections,
  modelDetailHref
} from './catalog';
import { HomeFeatures, HomeSections } from './home-sections';
import s from './home.module.css';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteNotice } from '@/components/site-notice';
import { NewsletterSignup } from './newsletter-signup';

// Add future community channels here to keep the footer links together.
const socialLinks = [
  {
    label: 'Discord',
    href: 'https://discord.gg/sUsmHckkA9',
    icon: '/discord.svg'
  }
];

const emptyCatalog: ModelPlazaResponse = {
  models: [],
  groups: [],
  providers: [],
  total: 0,
  page: 1,
  page_size: 100
};

export function LandingHome() {
  const { lang } = useLocale();
  const zh = lang === 'zh';
  const c = (cn: string, en: string) => (zh ? cn : en);
  const { data: session } = useSession();
  const { systemName } = useSystemConfig();
  const brand = systemName.trim() || 'LinkInfra';
  const start = apiKeyHref(Boolean(session), undefined, lang);
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    setLoading(true);
    setError(false);
    fetchCatalog(controller.signal)
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        clearTimeout(timeout);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [reload]);

  const collections = useMemo(
    () => modelCollections(catalog.models),
    [catalog.models]
  );
  const featured = collections.all[0];

  return (
    <div className={s.page} lang={zh ? 'zh-CN' : 'en'}>
      <a href="#main-content" className={s.skip}>
        {c('跳转到主要内容', 'Skip to content')}
      </a>
      <SiteHeader
        search={
          <ModelSearch
            models={catalog.models}
            loading={loading}
            error={error}
          />
        }
      />
      <main id="main-content">
        <SiteNotice className={s.notice} />
        <section className={s.hero} aria-labelledby="home-heading">
          <div className={s.heroCopy}>
            <Link
              className={s.announcement}
              href={featured ? modelDetailHref(featured) : '/model-plaza'}
            >
              <Network size={15} aria-hidden />
              <span>
                {featured
                  ? c('模型精选 · ', 'Featured · ') +
                    modelTitle(featured.model_name)
                  : c('AI 模型聚合网关', 'Unified AI gateway')}
              </span>
              <ArrowRight size={14} aria-hidden />
            </Link>
            <h1 id="home-heading">
              {c('一个 API', 'One API.')}
              <br />
              <span>{c('连接多种模型', 'Many models.')}</span>
            </h1>
            <p className={s.heroDescription}>
              {zh ? (
                <>
                  使用 OpenAI SDK，接入文本、图像和<span>语音模型。</span>
                  <br />
                  随时切换模型，按实际用量付费。
                </>
              ) : (
                'Use the OpenAI SDK to access text, image, and audio models through one endpoint. Switch models and pay only for what you use.'
              )}
            </p>
            <div className={s.heroButtons}>
              <Link href={start} className={s.primary}>
                {c('获取 API Key', 'Get API key')}
                <ArrowRight size={17} aria-hidden />
              </Link>
              <Link href="/model-plaza" className={s.secondary}>
                <LayoutGrid size={16} aria-hidden />
                {c('探索模型广场', 'Explore models')}
              </Link>
            </div>
            {error ? (
              <div className={s.shortcuts}>
                <Link href={docsHref()}>
                  <Code2 size={17} />
                  {c('接入文档', 'API docs')}
                </Link>
                <Link href="/getting-started">
                  <KeyRound size={16} />
                  {c('新手指引', 'Quickstart')}
                </Link>
                <Link href="/rankings">
                  <ChartNoAxesColumn size={17} />
                  {c('模型排行', 'Rankings')}
                </Link>
              </div>
            ) : (
              <dl className={s.stats} aria-busy={loading}>
                <div>
                  <dt>{c('可用模型', 'AI models')}</dt>
                  <dd>
                    {loading
                      ? '—'
                      : collections.all.length.toLocaleString('en-US')}
                  </dd>
                </div>
                <div>
                  <dt>{c('模型供应商', 'Providers')}</dt>
                  <dd>{loading ? '—' : catalog.providers.length}</dd>
                </div>
                <div>
                  <dt>{c('统一 API Key', 'Unified API key')}</dt>
                  <dd>1</dd>
                </div>
              </dl>
            )}
          </div>
          <ProviderNodes providers={catalog.providers} />
        </section>
        <ModelShowcase
          collections={collections}
          providers={catalog.providers}
          group={catalog.groups[0]}
          loading={loading}
          error={error}
          retry={() => setReload((v) => v + 1)}
        />
        <HomeFeatures />
        <HomeSections
          sampleModel={
            catalog.models.find((m) => m.price_type === 'ratio')?.model_name ||
            'YOUR_MODEL_ID'
          }
        />
      </main>
      <footer className={s.footer}>
        <NewsletterSignup brand={brand} />
        <div className={s.container}>
          <div className={s.footerTop}>
            <div>
              <Link href="/" className={s.brand}>
                <span className={s.brandMark}>
                  <Layers3 size={23} />
                </span>
                {brand}
              </Link>
              <p>
                {c(
                  '连接智能，构建新可能。',
                  'Connect to intelligence. Build what’s next.'
                )}
              </p>
            </div>
            <div>
              <strong>{c('探索', 'Explore')}</strong>
              <Link href="/model-plaza">
                {c('模型与价格', 'Models & pricing')}
              </Link>
              <a href="#platform">{c('平台能力', 'Platform')}</a>
            </div>
            <div>
              <strong>{c('开发', 'Build')}</strong>
              <Link href={docsHref()}>{c('接入文档', 'Documentation')}</Link>
              <Link href="/dashboard/playground">Playground</Link>
              <Link href="/getting-started">
                {c('新手指引', 'Getting started')}
              </Link>
            </div>
            <div>
              <strong>{c('管理', 'Manage')}</strong>
              <Link href="/dashboard">{c('控制台', 'Dashboard')}</Link>
              <Link href="/dashboard/token">API Keys</Link>
            </div>
            <div id="contact" className={s.footerContact}>
              <strong>{c('联系我们', 'Connect')}</strong>
              {socialLinks.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  className={s.socialLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Image src={link.icon} alt="" width={16} height={16} />
                  {link.label}
                </a>
              ))}
            </div>
          </div>
          <div className={s.footerBottom}>
            <span>
              © {new Date().getFullYear()} {brand}. All rights reserved.
            </span>

            <a href="#main-content">{c('回到顶部', 'Back to top')} ↑</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
