'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, ArrowUpRight, Search } from 'lucide-react';
import { Command } from 'cmdk';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog';
import { useLocale } from '@/components/providers/locale-provider';
import { ProviderLogoMark } from '@/sections/model-plaza/components/provider-logo';
import type { ModelPlazaItem } from '@/lib/types/model-plaza';
import { modelDetailHref, modelTitle, searchModels } from './catalog';
import s from './home.module.css';

export function ModelSearch({
  models,
  loading,
  error
}: {
  models: ModelPlazaItem[];
  loading: boolean;
  error: boolean;
}) {
  const { lang } = useLocale();
  const c = (cn: string, en: string) => (lang === 'zh' ? cn : en);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [modifier, setModifier] = useState('Ctrl');

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setModifier('⌘');
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !event.isComposing
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const keyword = query.trim();
  const results = open ? searchModels(models, keyword) : [];
  const showMatches = keyword && results.length > 0;
  const label = c('搜索模型', 'Search models');
  function navigate(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setQuery('');
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className={s.searchTrigger}
          aria-label={label}
          aria-keyshortcuts="Control+k Meta+k"
        >
          <Search size={16} aria-hidden />
          <span>{label}</span>
          <kbd>{modifier} K</kbd>
        </button>
      </DialogTrigger>
      <DialogContent className={s.searchDialog} aria-describedby={undefined}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <Command label={label} shouldFilter={false} loop>
          <div className={s.searchInput}>
            <Search size={18} aria-hidden />
            <Command.Input
              placeholder={c(
                '搜索模型名称、ID 或供应商',
                'Search by model, ID, or provider'
              )}
              value={query}
              onValueChange={setQuery}
              autoFocus
            />
          </div>
          <Command.List className={s.searchResults}>
            {results.length > 0 ? (
              <Command.Group
                heading={
                  keyword
                    ? c('匹配模型', 'Matching models')
                    : c('精选模型', 'Featured models')
                }
              >
                {results.slice(0, 6).map((model) => (
                  <Command.Item
                    key={model.model_name}
                    value={model.model_name}
                    onSelect={() => navigate(modelDetailHref(model))}
                  >
                    <span className={s.providerIcon} aria-hidden>
                      <ProviderLogoMark provider={model.provider} size={20} />
                    </span>
                    <span>
                      <strong>{modelTitle(model.model_name)}</strong>
                      <small>
                        {model.provider} · {model.model_name}
                      </small>
                    </span>
                    <ArrowUpRight size={16} />
                  </Command.Item>
                ))}
              </Command.Group>
            ) : (
              <p role="status">
                {loading
                  ? c('正在读取模型…', 'Loading models…')
                  : error
                  ? c('暂时无法读取模型', 'Models are temporarily unavailable')
                  : c(
                      '没有匹配的模型，试试其他名称。',
                      'No matching models. Try a different name.'
                    )}
              </p>
            )}
            <Command.Item
              className={s.searchAll}
              value=":catalog"
              onSelect={() =>
                navigate(
                  showMatches
                    ? '/model-plaza?q=' + encodeURIComponent(keyword)
                    : '/model-plaza'
                )
              }
            >
              {showMatches
                ? c(
                    `查看全部 ${results.length} 个结果`,
                    `View all results (${results.length})`
                  )
                : c('进入模型广场', 'Explore all models')}
              <ArrowRight size={15} />
            </Command.Item>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
