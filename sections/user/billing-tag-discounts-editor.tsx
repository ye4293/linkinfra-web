'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Control, useController } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/components/providers/locale-provider';
import { cn } from '@/lib/utils';
import {
  BillingTagRow,
  BillingTagUsage,
  BillingTagDiscounts,
  billingTagKey,
  billingTagRows,
  parseRatioInput,
  withRatioInput
} from '@/lib/billing-tags';
import { X } from 'lucide-react';

interface Props {
  control: Control<any>;
  /** 保存被某一行的无效输入拦住时调用：这一行可能在没显示的页签里，由表单切过来让用户看到 */
  onInvalidInput?: () => void;
}

/** 输入框里还没生效的文本 */
interface RatioDraft {
  text: string;
  /** 不是可用的折扣：不是十进制数，或不大于 0 */
  invalid: boolean;
  /** 已经在这一行上提示过，之后一直显示到改对为止 */
  flagged: boolean;
}

type RatioDraftUpdate = (
  prev: RatioDraft | undefined
) => RatioDraft | undefined;

interface RatioRowProps {
  label: string;
  /** 标签名是标识符，用等宽字体 */
  mono?: boolean;
  hint: string;
  hintClassName: string;
  placeholder: string;
  value: number | undefined;
  /** 这一行还没生效的输入，由编辑器统一保存 */
  draft: RatioDraft | undefined;
  onDraftChange: (update: RatioDraftUpdate) => void;
  onChange: (raw: string) => void;
  /** 保存被这一行的无效输入拦住时调用 */
  onSaveBlocked?: () => void;
}

const INVALID_RATIO_MESSAGE = 'Enter a number greater than 0';

/**
 * 一行折扣输入。值直接读写整个 billing_tag_discounts 对象，不为每一行单独注册表单字段：
 * 按行注册会把没填的 key 写成 undefined，使整个表单校验失败、无法保存；
 * 带点号的标签 key 还会被当成嵌套路径。
 */
function RatioRow({
  label,
  mono,
  hint,
  hintClassName,
  placeholder,
  value,
  draft,
  onDraftChange,
  onChange,
  onSaveBlocked
}: RatioRowProps) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // draft 是正在输入的文本。逐键输入 "0.7" 会先经过 "0" 这种还不是合法折扣的中间态，
  // 这时如果按已生效的值重绘输入框，选中旧值 0.85 再输入 0.7 会变成 0.857。
  // 所以输入期间显示用户输入的文本；离开输入框时，输入有效就回到已生效的值，
  // 无效则留在原处并提示，不悄悄丢掉。
  const committed = value === undefined ? '' : String(value);
  const invalid = draft?.invalid ?? false;
  const showError = invalid && (draft?.flagged ?? false);

  // 无效的输入不会生效。交给浏览器的表单校验拦住保存，而不是按旧值保存后跳走。
  useEffect(() => {
    inputRef.current?.setCustomValidity(invalid ? INVALID_RATIO_MESSAGE : '');
  }, [invalid]);

  return (
    <div className="group flex min-h-14 items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 transition-colors hover:border-primary/40 hover:bg-muted/20">
      <div className="min-w-0 flex-1">
        <Label
          htmlFor={inputId}
          title={label}
          className={cn(
            'm-0 block truncate text-sm font-medium',
            mono && 'font-mono'
          )}
        >
          {label}
        </Label>
        <span
          id={hintId}
          className={cn(
            'block truncate text-xs',
            showError ? 'font-medium text-destructive' : hintClassName
          )}
        >
          {showError ? INVALID_RATIO_MESSAGE : hint}
        </span>
      </div>
      {/* 文本框而不是 type="number"：数字框的方向键、滚轮和步进箭头会按步长改值（步长不限时一次改 1），
          改出来的是合法折扣，会直接生效；浏览器认不出的输入（如 "-"）在数字框里读出来是空串，
          分不清是清空还是没输完。 */}
      <Input
        ref={inputRef}
        id={inputId}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        aria-invalid={showError || undefined}
        aria-describedby={hintId}
        className="h-9 w-24 text-right tabular-nums"
        value={draft ? draft.text : committed}
        onChange={(e) => {
          const raw = e.target.value;
          const isInvalid = parseRatioInput(raw) === null;
          onDraftChange((prev) => ({
            text: raw,
            invalid: isInvalid,
            flagged: isInvalid && !!prev?.flagged
          }));
          if (!isInvalid) onChange(raw);
        }}
        onBlur={() =>
          onDraftChange((prev) =>
            prev?.invalid ? { ...prev, flagged: true } : undefined
          )
        }
        onInvalid={() => {
          onDraftChange((prev) =>
            prev?.invalid ? { ...prev, flagged: true } : prev
          );
          onSaveBlocked?.();
        }}
      />
    </div>
  );
}

function channelCountText(count: number) {
  return `${count} channel${count === 1 ? '' : 's'}`;
}

export default function BillingTagDiscountsEditor({
  control,
  onInvalidInput
}: Props) {
  const { t } = useLocale();
  // null 表示标签列表加载失败，此时无法判断已配置的标签是否还在使用
  const [channelTags, setChannelTags] = useState<BillingTagUsage[] | null>([]);
  const [loading, setLoading] = useState(true);
  // 各行还没生效的输入，key 与 billing_tag_discounts 相同。放在编辑器而不是行里：行被筛选条件隐藏时会卸载，
  // 输入不能跟着丢；筛选也要靠它知道哪些行不能隐藏。
  const [drafts, setDrafts] = useState<Record<string, RatioDraft>>({});

  const { field } = useController({
    control,
    name: 'billing_tag_discounts',
    defaultValue: {}
  });

  useEffect(() => {
    let cancelled = false;
    async function loadTags() {
      try {
        const res = await fetch('/api/channel/billing_tags', {
          credentials: 'include'
        });
        const json = await res.json();
        if (!res.ok || !json.success || !Array.isArray(json.data)) {
          throw new Error(json.message || `HTTP ${res.status}`);
        }
        if (!cancelled) setChannelTags(json.data);
      } catch {
        if (!cancelled) setChannelTags(null);
      }
    }
    loadTags().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const ratios: BillingTagDiscounts = field.value || {};

  const setRatio = (key: string, raw: string) => {
    const next = withRatioInput(ratios, key, raw);
    // 无效的输入不写入表单，由所在的行提示
    if (next) field.onChange(next);
  };

  const updateDraft = (key: string, update: RatioDraftUpdate) => {
    setDrafts((prev) => {
      const next = update(prev[key]);
      if (next === prev[key]) return prev;
      const copy = { ...prev };
      if (next) copy[key] = next;
      else delete copy[key];
      return copy;
    });
  };

  const tagRows = billingTagRows(ratios, channelTags);

  const renderTagRow = (row: BillingTagRow) => {
    const key = billingTagKey(row.tag);
    if (row.status === 'active') {
      const customized = row.ratio !== undefined;
      return (
        <RatioRow
          key={row.tag}
          label={row.tag}
          mono
          hint={`${channelCountText(row.channelCount)} · ${
            customized ? 'Custom discount' : 'Default multiplier (1.0)'
          }`}
          hintClassName={
            customized ? 'font-medium text-primary' : 'text-muted-foreground'
          }
          placeholder="—"
          value={row.ratio}
          draft={drafts[key]}
          onDraftChange={(update) => updateDraft(key, update)}
          onChange={(raw) => setRatio(key, raw)}
          onSaveBlocked={onInvalidInput}
        />
      );
    }
    // 不在渠道标签列表里的已保存折扣：只读，可以移除
    return (
      <div
        key={row.tag}
        className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-dashed bg-card px-3 py-2"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-sm font-medium" title={row.tag}>
            {row.tag}
          </p>
          <span
            className={cn(
              'block truncate text-xs',
              row.status === 'unused'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-muted-foreground'
            )}
          >
            {row.status === 'unused'
              ? 'Not used by any channel'
              : 'Saved discount'}
          </span>
        </div>
        <span className="text-sm tabular-nums">{row.ratio}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          aria-label={`Remove discount for ${row.tag}`}
          onClick={() => setRatio(key, '')}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    );
  };

  return (
    <section className="space-y-4">
      <div className="rounded-xl border bg-muted/35 p-4 sm:p-5">
        <h3 className="text-base font-semibold tracking-tight">
          {t.billingTagDiscounts.tagTitle}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {t.billingTagDiscounts.tagDescription}
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[...Array(2)].map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : (
        <>
          {channelTags === null && (
            <p role="alert" className="text-sm text-destructive">
              {t.billingTagDiscounts.tagLoadFailed}
            </p>
          )}
          {tagRows.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {tagRows.map(renderTagRow)}
            </div>
          ) : (
            channelTags !== null && (
              <div className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
                {t.billingTagDiscounts.tagEmpty}
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}
