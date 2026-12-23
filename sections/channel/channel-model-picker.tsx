'use client';

import { useMemo, useState } from 'react';
import { Check, Download, Loader2, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface ModelPickerProps {
  options: { id: string }[];
  related?: string[];
  selected: string[];
  onChange: (models: string[]) => void;
  fetchModels: () => void;
  fetching: boolean;
}

export default function ChannelModelPicker({
  options,
  related = [],
  selected,
  onChange,
  fetchModels,
  fetching
}: ModelPickerProps) {
  const zh = useLocale().lang === 'zh';
  const [query, setQuery] = useState('');
  const all = useMemo(() => options.map((item) => item.id), [options]);
  const matches = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return keyword
      ? all.filter((id) => id.toLowerCase().includes(keyword))
      : all;
  }, [all, query]);
  const chosen = new Set(selected);
  const remove = (id: string) =>
    onChange(selected.filter((item) => item !== id));
  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success(zh ? '模型名称已复制' : 'Model name copied');
    } catch {
      toast.error(zh ? '复制失败' : 'Copy failed');
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">
          {zh ? '已选模型' : 'Selected models'}{' '}
          <span className="ml-1 text-primary">{selected.length}</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!related.length}
            onClick={() => {
              const relatedIds = new Set(related);
              onChange(all.filter((id) => relatedIds.has(id)));
            }}
          >
            {zh ? '填入关联模型' : 'Fill with related models'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={fetchModels}
            disabled={fetching}
          >
            {fetching ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
            {zh ? '获取上游模型' : 'Fetch model list'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            disabled={!selected.length}
            onClick={() => onChange([])}
          >
            {zh ? '清空' : 'Clear all'}
          </Button>
        </div>
      </div>
      <div className="flex max-h-40 min-h-14 flex-wrap items-center gap-2 overflow-y-auto rounded-lg border border-dashed bg-muted/30 p-3">
        {!selected.length && (
          <p className="text-sm text-muted-foreground">
            {zh
              ? '从下方选择模型，或从上游获取模型列表。'
              : 'Select models below or fetch the list from your upstream.'}
          </p>
        )}
        {selected.map((id) => (
          <span
            key={id}
            className="inline-flex max-w-full items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-xs text-primary"
          >
            <button
              type="button"
              className="truncate"
              title={zh ? '复制模型名称' : 'Copy model name'}
              onClick={() => copy(id)}
            >
              {id}
            </button>
            <button
              type="button"
              className="rounded p-0.5 hover:bg-primary/10"
              aria-label={(zh ? '移除 ' : 'Remove ') + id}
              onClick={() => remove(id)}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Input
            className="px-9"
            aria-label={zh ? '搜索模型' : 'Search models'}
            placeholder={zh ? '搜索可用模型' : 'Search available models'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
            }}
          />
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          {query && (
            <button
              type="button"
              aria-label={zh ? '清除搜索' : 'Clear search'}
              className="absolute right-3 top-2.5"
              onClick={() => setQuery('')}
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          className="text-sm font-medium text-primary disabled:text-muted-foreground"
          disabled={!matches.length}
          onClick={() =>
            onChange(Array.from(new Set([...selected, ...matches])))
          }
        >
          {query.trim()
            ? zh
              ? '添加匹配项'
              : 'Add matches'
            : zh
            ? '全选'
            : 'Select all'}{' '}
          ({matches.length})
        </button>
      </div>
      <div className="grid max-h-72 grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-2 overflow-y-auto p-0.5">
        {!matches.length && (
          <span className="col-span-full py-4 text-center text-sm text-muted-foreground">
            {zh ? '没有匹配的模型' : 'No matching models'}
          </span>
        )}
        {matches.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={chosen.has(id)}
            title={id}
            className={cn(
              'flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm',
              chosen.has(id)
                ? 'border-primary/40 bg-primary/5 text-primary'
                : 'hover:bg-muted'
            )}
            onContextMenu={(e) => {
              e.preventDefault();
              void copy(id);
            }}
            onDoubleClick={() => copy(id)}
            onClick={() =>
              chosen.has(id) ? remove(id) : onChange([...selected, id])
            }
          >
            <span
              className={cn(
                'grid size-4 shrink-0 place-items-center rounded border',
                chosen.has(id) &&
                  'border-primary bg-primary text-primary-foreground'
              )}
            >
              {chosen.has(id) && <Check className="size-3" />}
            </span>
            <span className="truncate">{id}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
