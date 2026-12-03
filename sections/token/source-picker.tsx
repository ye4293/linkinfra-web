'use client';

import { useState } from 'react';
import { Check, Minus, ChevronDown, Search, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
  DialogTrigger
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useText } from '@/components/locale-text';
import { useLocale } from '@/components/providers/locale-provider';
import { cn } from '@/lib/utils';
import {
  editSourceSelection,
  sourceChecked,
  type SourceGroup
} from '@/lib/provider-routing';
import type { TokenSource, TokenProviderRouting } from '@/lib/types/token';

const priceFormats = {
  en: new Intl.NumberFormat('en', { maximumFractionDigits: 2 }),
  zh: new Intl.NumberFormat('zh', { maximumFractionDigits: 2 })
};

function Tick({ state }: { state: boolean | 'mixed' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-4 shrink-0 items-center justify-center rounded border border-input bg-background',
        state && 'border-primary bg-primary text-primary-foreground'
      )}
    >
      {state === 'mixed' ? <Minus size={12} /> : state && <Check size={13} />}
    </span>
  );
}

export function SourcePrice({
  discount
}: {
  discount: TokenSource['effective_discount'];
}) {
  const tr = useText();
  const { lang } = useLocale();
  if (!discount) return null;
  const { min, max } = discount;
  const fmt = priceFormats[lang].format;
  let label = tr('List price');
  if (min !== 1 || max !== 1) {
    if (max <= 1) {
      const range = (lo: number, hi: number) =>
        lo === hi ? fmt(lo) : fmt(lo) + '–' + fmt(hi);
      label =
        lang === 'zh'
          ? range(min * 10, max * 10) + ' 折'
          : range((1 - max) * 100, (1 - min) * 100) + '% off';
    } else label = (min === max ? fmt(min) : fmt(min) + '–' + fmt(max)) + '×';
  }
  return (
    <span
      title={tr('Your effective discount')}
      className={cn(
        'shrink-0 text-xs tabular-nums text-muted-foreground sm:text-sm',
        max < 1 && 'text-emerald-700 dark:text-emerald-400'
      )}
    >
      {label}
    </span>
  );
}

export function SourcePicker({
  groups,
  value,
  onChange,
  mode,
  disabled
}: {
  groups: SourceGroup[];
  value: TokenProviderRouting;
  onChange: (v: TokenProviderRouting) => void;
  mode: 'order' | 'ignore';
  disabled?: boolean;
}) {
  const tr = useText();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [error, setError] = useState('');
  const title = mode === 'order' ? tr('Select sources') : tr('Exclude sources');
  const needle = query.trim().toLowerCase();
  const visible = !open
    ? []
    : groups.flatMap((group) => {
        const parentMatch =
          group.label.toLowerCase().includes(needle) ||
          group.key.toLowerCase().includes(needle);
        const children = parentMatch
          ? group.children
          : group.children.filter((row) =>
              row.display_name.toLowerCase().includes(needle)
            );
        if (!parentMatch && !children.length) return [];
        return [
          {
            group,
            children,
            whole: parentMatch
          }
        ];
      });
  function apply(next: TokenProviderRouting) {
    if (next.order.length > 32 || next.ignore.length > 32) {
      setError(tr('Choose up to 32 routing entries.'));
      return;
    }
    setError('');
    onChange(next);
  }
  const keysFor = (group: SourceGroup) =>
    group.children.length ? group.children.map((s) => s.name) : [group.key];
  const count = !open
    ? 0
    : groups.reduce(
        (n, g) =>
          n + keysFor(g).filter((k) => sourceChecked(value, mode, g, k)).length,
        0
      );
  function bulk(on: boolean) {
    if (!on && !needle) {
      apply({
        ...value,
        [mode]: [],
        only: mode === 'order' ? false : value.only
      });
      return;
    }
    let next = value;
    for (const { group, children, whole } of visible)
      next = editSourceSelection(
        next,
        mode,
        group,
        whole ? [group.key] : children.map((c) => c.name),
        on
      );
    apply(next);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery('');
          setError('');
          setCollapsed([]);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn(
            'shrink-0 whitespace-nowrap',
            mode === 'order' &&
              'border-primary/30 text-primary hover:bg-primary/5 hover:text-primary'
          )}
          size="sm"
          disabled={disabled}
        >
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[min(85dvh,720px)] w-[calc(100vw-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-xl p-0">
        <header className="border-b px-5 py-4 pr-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="mt-1">
            {tr(
              'Discounts include your account pricing. A range means the rate varies by channel or model.'
            )}
          </DialogDescription>
        </header>
        <div className="flex items-center gap-3 border-b px-5">
          <Search size={17} className="text-muted-foreground" />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCollapsed([]);
            }}
            aria-label={tr('Search providers or sources')}
            placeholder={tr('Search providers or sources')}
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label={tr('Clear search')}
              onClick={() => setQuery('')}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
          {visible.map(({ group, children, whole }) => {
            const keys = children.length
              ? children.map((c) => c.name)
              : [group.key];
            const checked = keys.filter((k) =>
              sourceChecked(value, mode, group, k)
            ).length;
            const state =
              checked === keys.length ? true : checked ? 'mixed' : false;
            const expanded = !collapsed.includes(group.key);
            const toggleParent = () =>
              apply(
                editSourceSelection(
                  value,
                  mode,
                  group,
                  whole ? [group.key] : keys,
                  state !== true
                )
              );
            return (
              <section key={group.key} aria-label={group.label}>
                <div className="flex min-h-10 items-center rounded-md px-2 hover:bg-muted/60">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={state}
                    aria-label={group.label}
                    onClick={toggleParent}
                    className="grid size-9 shrink-0 place-items-center"
                  >
                    <Tick state={state} />
                  </button>
                  <button
                    type="button"
                    aria-expanded={children.length ? expanded : undefined}
                    onClick={() =>
                      children.length
                        ? setCollapsed((prev) =>
                            prev.includes(group.key)
                              ? prev.filter((k) => k !== group.key)
                              : [...prev, group.key]
                          )
                        : toggleParent()
                    }
                    className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold"
                  >
                    {!!children.length && (
                      <ChevronDown
                        size={15}
                        className={cn(
                          'shrink-0 motion-safe:transition-transform',
                          !expanded && '-rotate-90'
                        )}
                      />
                    )}
                    <span className="break-words">{group.label}</span>
                  </button>
                  {!!children.length && (
                    <span className="px-2 text-xs tabular-nums text-muted-foreground">
                      {checked}/{keys.length}
                    </span>
                  )}
                  <SourcePrice discount={group.effective_discount} />
                </div>
                {expanded &&
                  children.map((child) => {
                    const selected = sourceChecked(
                      value,
                      mode,
                      group,
                      child.name
                    );
                    return (
                      <button
                        key={child.name}
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        aria-label={group.label + ' / ' + child.display_name}
                        onClick={() =>
                          apply(
                            editSourceSelection(
                              value,
                              mode,
                              group,
                              [child.name],
                              !selected
                            )
                          )
                        }
                        className={cn(
                          'flex min-h-11 w-full items-center gap-3 rounded-md py-2 pl-12 pr-4 text-left text-sm hover:bg-muted focus-visible:ring-inset',
                          selected && 'bg-primary/5'
                        )}
                      >
                        <Tick state={selected} />
                        <span className="min-w-0 flex-1 break-words">
                          {child.display_name}
                        </span>
                        <SourcePrice discount={child.effective_discount} />
                      </button>
                    );
                  })}
              </section>
            );
          })}
          {!visible.length && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              {tr('No sources found.')}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="px-5 py-1 text-sm text-destructive">
            {error}
          </p>
        )}
        <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
          <span
            aria-live="polite"
            className="mr-auto text-xs text-muted-foreground"
          >
            {tr('{count} selected', { count })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!visible.length}
            onClick={() => bulk(true)}
          >
            {needle ? tr('Select matches') : tr('Select all')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => bulk(false)}
          >
            {needle ? tr('Clear matches') : tr('Clear')}
          </Button>
          <DialogClose asChild>
            <Button type="button" size="sm">
              {tr('Done')}
            </Button>
          </DialogClose>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
