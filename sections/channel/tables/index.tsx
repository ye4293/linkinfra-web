'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleAlert,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { AlertModal } from '@/components/modal/alert-modal';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import MultiKeyManagementModal from '../multi-key-modal';
import ChannelPageHeader from '../views/channel-page-header';
import type { ChannelListItem } from '../views/listing-page';
import { channelRequest, type ChannelDialog } from './cell-action';
import { ChannelRow, type ChannelType } from './columns';
import { ModelsModal } from './models-modal';
import { useTableFilters } from './use-table-filters';
import styles from './channel-table.module.css';

type ChannelResult = {
  channels: ChannelListItem[];
  total: number;
  typeCounts: Record<number, number>;
};

export default function ChannelTable({
  result,
  canEditSettings
}: {
  result: ChannelResult | null;
  canEditSettings: boolean;
}) {
  const { lang, t } = useLocale();
  const zh = lang === 'zh';
  const labels = t.channelPage;
  const { columns } = labels;
  const { query, pending, update, refresh } = useTableFilters();
  const { page, limit, status, q, type } = query;
  const [search, setSearch] = useState(q ?? '');
  const [types, setTypes] = useState<ChannelType[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [dialog, setDialog] = useState<{
    name: ChannelDialog;
    channel: ChannelListItem;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const channels = result?.channels ?? [];
  const total = result?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / Math.max(limit, 1)));
  const hasFilters = !!(q || type || status);
  const ids = channels.map((c) => c.id);
  const selectedIds = new Set(selected);
  const checked = ids.filter((id) => selectedIds.has(id));
  const selectChannel = useCallback((id: number, value: boolean) => {
    setSelected((current) =>
      value ? [...current, id] : current.filter((key) => key !== id)
    );
  }, []);
  const allChecked = checked.length > 0 && checked.length === channels.length;
  const statusTabs = [
    ['', zh ? '全部渠道' : 'All channels', ''],
    ['1', labels.status.enabled, 'bg-emerald-500'],
    ['2', labels.status.manuallyDisabled, 'bg-slate-400'],
    ['3', labels.status.autoDisabled, 'bg-amber-500']
  ];

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/channel/types', { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.data)) setTypes(data.data);
      })
      .catch(() => {}); // Numeric types still work when the catalog is unavailable.
    return () => controller.abort();
  }, []);

  useEffect(() => setSearch(q ?? ''), [q]);
  useEffect(() => {
    setSelected([]);
    setDeleting(false);
  }, [page, limit, type, status, q]);

  useEffect(() => {
    if (result && !pending && page > pageCount)
      void update({ page: pageCount });
  }, [page, pageCount, pending, result, update]);

  const typeName = (id: number) =>
    types.find((item) => item.value === id)?.text ?? columns.type + ' ' + id;
  const typeIds = Object.keys(result?.typeCounts ?? {}).map(Number);
  if (type && !typeIds.includes(Number(type))) typeIds.push(Number(type));
  function reset() {
    setSearch('');
    void update({ q: null, type: null, status: null, page: 1 });
  }
  function goTo(value: number) {
    void update({ page: value });
    panel.current?.scrollIntoView({ block: 'start' });
  }

  async function batch(action: 'delete' | 'enable' | 'disable') {
    if (!checked.length || busy || pending) return;
    setBusy(true);
    try {
      await channelRequest(
        action === 'delete' ? '/batchdelete' : '/disabled',
        action === 'enable' ? 'DELETE' : 'POST',
        { ids: checked }
      );
      toast.success(zh ? '操作成功' : 'Done');
      setSelected([]);
      setDeleting(false);
      refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : zh
          ? '操作失败'
          : 'Operation failed'
      );
    } finally {
      setBusy(false);
    }
  }

  const selectAll = (
    <Checkbox
      checked={allChecked ? true : checked.length ? 'indeterminate' : false}
      disabled={pending || busy || !channels.length}
      onCheckedChange={() => setSelected(allChecked ? [] : ids)}
      className="border-muted-foreground/50 align-middle data-[state=checked]:border-primary"
      aria-label={zh ? '选择本页全部渠道' : 'Select all on this page'}
    />
  );
  const refreshText = zh ? '刷新列表' : 'Refresh channels';
  const allTypes = zh ? '全部类型' : 'All types';

  return (
    <div className={cn(styles.workspace, 'space-y-5')}>
      <ChannelPageHeader
        total={result?.total}
        canEditSettings={canEditSettings}
      />
      <div
        ref={panel}
        className="scroll-mt-4 rounded-xl border bg-card shadow-sm"
        aria-busy={pending || busy}
      >
        <div className={styles.toolbar}>
          <div
            className={styles.tabs}
            lang={lang}
            role="group"
            aria-label={columns.status}
          >
            {statusTabs.map(([value, label, dot]) => (
              <button
                key={value}
                aria-pressed={(status ?? '') === value}
                onClick={() => update({ status: value || null, page: 1 })}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap border-b-2 border-transparent text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-primary aria-pressed:text-primary"
              >
                {dot && <span className={cn('size-1.5 rounded-full', dot)} />}
                {label}
              </button>
            ))}
          </div>
          <div className={styles.filters}>
            <form
              role="search"
              className="relative min-w-0 flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                void update({ q: search.trim() || null, page: 1 });
              }}
            >
              <Input
                placeholder={zh ? '名称或 ID' : 'Name or ID'}
                aria-label={zh ? '搜索渠道' : 'Search channels'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="px-8"
              />
              <button
                type="submit"
                aria-label={zh ? '搜索' : 'Search'}
                className="absolute inset-y-0 left-0 grid w-8 place-items-center text-muted-foreground hover:text-primary"
              >
                <Search className="size-4" />
              </button>
              {(search || q) && (
                <button
                  type="button"
                  aria-label={zh ? '清除搜索' : 'Clear search'}
                  className="absolute inset-y-0 right-0 grid w-8 place-items-center text-muted-foreground hover:text-primary"
                  onClick={() => {
                    setSearch('');
                    void update({ q: null, page: 1 });
                  }}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </form>
            <Select
              value={type || 'all'}
              onValueChange={(value) =>
                update({ type: value === 'all' ? null : value, page: 1 })
              }
            >
              <SelectTrigger
                aria-label={columns.type}
                className="w-28 gap-1 sm:w-36 [&>span]:truncate"
              >
                <SelectValue>
                  {type ? typeName(Number(type)) : allTypes}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value="all">{allTypes}</SelectItem>
                {typeIds.map((id) => (
                  <SelectItem key={id} value={String(id)}>
                    {typeName(id)} · {result?.typeCounts[id] ?? 0}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              aria-label={refreshText}
              title={refreshText}
              disabled={pending}
              onClick={refresh}
            >
              <RefreshCw className={cn('size-4', pending && 'animate-spin')} />
            </Button>
          </div>
        </div>
        {!!checked.length && (
          <div className="flex flex-wrap items-center gap-1 border-b bg-primary/5 px-3 py-2 text-sm">
            <span className="mr-auto font-medium text-primary">
              {zh
                ? '已选 ' + checked.length + ' 项'
                : checked.length + ' selected'}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="gap-1 px-2"
              disabled={pending || busy}
              onClick={() => batch('enable')}
            >
              <CheckCircle2 className="size-4" />
              {labels.bulk.enable}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="gap-1 px-2"
              disabled={pending || busy}
              onClick={() => batch('disable')}
            >
              <Ban className="size-4" />
              {labels.bulk.disable}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="gap-1 px-2 text-destructive hover:text-destructive"
              disabled={pending || busy}
              onClick={() => setDeleting(true)}
            >
              <Trash2 className="size-4" />
              {labels.bulk.delete}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              aria-label={zh ? '取消选择' : 'Clear selection'}
              disabled={busy}
              onClick={() => setSelected([])}
            >
              <X className="size-4" />
            </Button>
          </div>
        )}
        {channels.length ? (
          <>
            <table
              className={cn(
                styles.table,
                'w-full table-fixed text-sm',
                (pending || busy) && 'pointer-events-none opacity-60'
              )}
              aria-label={labels.title}
            >
              <thead className="bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th className={styles.check}>
                    {selectAll}
                    <span className={styles.selectLabel}>
                      {zh ? '全选本页' : 'Select page'}
                    </span>
                  </th>
                  <th className={styles.identity}>{columns.name}</th>
                  <th className={styles.models}>
                    {columns.group} / {zh ? '模型' : 'Models'}
                  </th>
                  <th className={styles.status}>{columns.status}</th>
                  <th className={styles.routing}>
                    {columns.priority} / {columns.weight}
                  </th>
                  <th className={styles.latency}>{columns.responseTime}</th>
                  <th className={styles.quota}>{columns.usedQuota}</th>
                  <th className={styles.actions}>{columns.actions}</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((channel) => (
                  <ChannelRow
                    key={channel.id}
                    channel={channel}
                    type={typeName(channel.type ?? 0)}
                    selected={selectedIds.has(channel.id)}
                    onSelect={selectChannel}
                    openDialog={setDialog}
                    refresh={refresh}
                  />
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <div
            role="status"
            className="flex min-h-60 flex-col items-center justify-center gap-3 border-b px-4 text-center"
          >
            {result ? (
              <SearchX className="size-8 text-muted-foreground" />
            ) : (
              <CircleAlert className="size-8 text-destructive" />
            )}
            <p className="font-medium">
              {!result
                ? zh
                  ? '渠道加载失败'
                  : 'Unable to load channels'
                : hasFilters
                ? zh
                  ? '没有符合条件的渠道'
                  : 'No matching channels'
                : zh
                ? '还没有渠道'
                : 'No channels yet'}
            </p>
            {!result ? (
              <Button variant="outline" onClick={refresh}>
                {refreshText}
              </Button>
            ) : (
              hasFilters && (
                <Button variant="outline" onClick={reset}>
                  {zh ? '清空筛选' : 'Clear filters'}
                </Button>
              )
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-muted-foreground sm:px-5">
          <div className="flex items-center gap-2">
            <span className="hidden tabular-nums sm:inline" aria-live="polite">
              {total ? (page - 1) * limit + 1 : 0}–
              {Math.min(total, page * limit)} / {total}
            </span>
            <Select
              value={String(limit)}
              onValueChange={(value) =>
                update({ limit: Number(value), page: 1 })
              }
            >
              <SelectTrigger
                className="h-8 w-auto gap-1 px-2 text-xs"
                aria-label={zh ? '每页条数' : 'Page size'}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 50, 100, 500].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} {zh ? '条 / 页' : '/ page'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasFilters && (
              <button className="text-primary hover:underline" onClick={reset}>
                {zh ? '重置' : 'Reset'}
              </button>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              className="hidden size-8 sm:inline-flex"
              aria-label={zh ? '首页' : 'First page'}
              disabled={pending || page <= 1}
              onClick={() => goTo(1)}
            >
              <ChevronsLeft className="size-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              className="size-8"
              aria-label={zh ? '上一页' : 'Previous page'}
              disabled={pending || page <= 1}
              onClick={() => goTo(page - 1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="px-2 tabular-nums">
              {page} / {pageCount}
            </span>
            <Button
              size="icon"
              variant="outline"
              className="size-8"
              aria-label={zh ? '下一页' : 'Next page'}
              disabled={pending || page >= pageCount}
              onClick={() => goTo(page + 1)}
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="hidden size-8 sm:inline-flex"
              aria-label={zh ? '末页' : 'Last page'}
              disabled={pending || page >= pageCount}
              onClick={() => goTo(pageCount)}
            >
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
      <AlertModal
        isOpen={deleting}
        loading={busy}
        onClose={() => !busy && setDeleting(false)}
        onConfirm={() => batch('delete')}
        title={zh ? '批量删除渠道' : 'Delete channels'}
        description={
          zh
            ? `将删除选中的 ${checked.length} 个渠道，此操作无法撤销。`
            : `Delete ${checked.length} selected channels? This cannot be undone.`
        }
      />
      {dialog?.name === 'models' && (
        <ModelsModal
          isOpen
          channel={dialog.channel}
          onClose={() => {
            setDialog(null);
            refresh();
          }}
        />
      )}
      {dialog?.name === 'keys' && (
        <MultiKeyManagementModal
          open
          channel={dialog.channel}
          onOpenChange={(open) => {
            if (!open) {
              setDialog(null);
              refresh();
            }
          }}
        />
      )}
    </div>
  );
}
