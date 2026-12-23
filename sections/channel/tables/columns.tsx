'use client';

import { memo, useState } from 'react';
import Link from 'next/link';
import dayjs from 'dayjs';
import {
  CircleAlert,
  KeyRound,
  Layers3,
  Loader2,
  PencilLine
} from 'lucide-react';
import { toast } from 'sonner';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { ProviderLogoMark } from '@/sections/model-plaza/components/provider-logo';
import type { ChannelListItem } from '../views/listing-page';
import { CellAction, channelRequest, type ChannelDialog } from './cell-action';
import styles from './channel-table.module.css';

export type ChannelType = { value: number; text: string };

const providerNames: Record<string, string> = {
  'Xiaomi MiMo': 'MiMo',
  'Vertex AI': 'Google',
  ZAI: 'Zhipu',
  qianfanv2: 'Baidu'
};

function disableReason(reason: string) {
  try {
    const parsed = JSON.parse(reason);
    const message = parsed?.error?.message ?? parsed?.message;
    return typeof message === 'string' ? message : reason;
  } catch {
    return reason;
  }
}

function ChannelStatus({
  channel,
  refresh
}: {
  channel: ChannelListItem;
  refresh: () => void;
}) {
  const { t, lang } = useLocale();
  const [saving, setSaving] = useState(false);
  const labels = t.channelPage.status;
  const enabled = channel.status === 1;
  const auto = channel.status === 3;
  const label = enabled
    ? labels.enabled
    : auto
    ? labels.autoDisabled
    : channel.status === 2
    ? labels.manuallyDisabled
    : labels.unknown;
  async function toggle(checked: boolean) {
    setSaving(true);
    try {
      await channelRequest('/', 'PUT', {
        id: channel.id,
        status: checked ? 1 : 2
      });
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : labels.unknown);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <Switch
        className="data-[state=checked]:bg-emerald-600"
        checked={enabled}
        aria-label={channel.name + ' · ' + label}
        disabled={saving}
        onCheckedChange={toggle}
      />
      {auto ? (
        <Popover>
          <PopoverTrigger className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
            <CircleAlert className="size-3" />
            {label}
          </PopoverTrigger>
          <PopoverContent className="max-h-64 space-y-2 overflow-auto break-words text-sm">
            <p className="font-medium">{label}</p>
            {!!channel.auto_disabled_time && (
              <p className="text-xs text-muted-foreground">
                {dayjs
                  .unix(channel.auto_disabled_time)
                  .format('YYYY-MM-DD HH:mm:ss')}
              </p>
            )}
            {channel.auto_disabled_model && (
              <p>{channel.auto_disabled_model}</p>
            )}
            <p>
              {channel.auto_disabled_reason
                ? disableReason(channel.auto_disabled_reason)
                : lang === 'zh'
                ? '未记录原因'
                : 'No reason recorded'}
            </p>
          </PopoverContent>
        </Popover>
      ) : (
        <span
          className={cn(
            'text-xs',
            enabled
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-muted-foreground'
          )}
        >
          {saving ? labels.updating : label}
        </span>
      )}
    </div>
  );
}

function Routing({
  channel,
  refresh
}: {
  channel: ChannelListItem;
  refresh: () => void;
}) {
  const { lang, t } = useLocale();
  const zh = lang === 'zh';
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const label = zh ? '编辑优先级与权重' : 'Edit priority and weight';
  const columns = t.channelPage.columns;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        title={label}
        aria-label={label}
        className="inline-flex h-8 items-center gap-2 rounded-md px-1.5 text-sm tabular-nums hover:bg-accent hover:text-primary"
      >
        {channel.priority ?? 0}
        <span className="text-muted-foreground/60">/</span>
        {channel.weight ?? 0}
        <PencilLine className="size-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <form
          className="space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            setSaving(true);
            try {
              await channelRequest('/', 'PUT', {
                id: channel.id,
                priority: Number(values.get('priority')),
                weight: Number(values.get('weight'))
              });
              setOpen(false);
              refresh();
            } catch (err) {
              toast.error(
                err instanceof Error
                  ? err.message
                  : zh
                  ? '保存失败'
                  : 'Save failed'
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            {(['priority', 'weight'] as const).map((field) => (
              <label key={field} className="space-y-2 text-sm">
                {columns[field]}
                <Input
                  name={field}
                  type="number"
                  min={0}
                  max={100}
                  required
                  defaultValue={channel[field] ?? 0}
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
            >
              {zh ? '取消' : 'Cancel'}
            </Button>
            <Button size="sm" type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-1 size-4 animate-spin" />}
              {zh ? '保存' : 'Save'}
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function ResponseTime({ channel }: { channel: ChannelListItem }) {
  const labels = useLocale().t.channelPage.response;
  const ms = channel.response_time ?? 0;
  const last = channel.test_time
    ? labels.lastTest +
      ' · ' +
      dayjs.unix(channel.test_time).format('YYYY-MM-DD HH:mm:ss')
    : '';
  if (ms <= 0)
    return (
      <span title={last} className="text-xs text-muted-foreground">
        {labels.untested}
      </span>
    );
  const level = ms < 1000 ? 4 : ms < 3000 ? 3 : ms < 10000 ? 2 : 1;
  const quality = [labels.slow, labels.fair, labels.good, labels.excellent][
    level - 1
  ];
  return (
    <span
      title={[quality, last].filter(Boolean).join(' · ')}
      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap tabular-nums"
    >
      <span
        aria-hidden
        className={cn(
          'inline-flex h-3 items-end gap-px',
          level >= 3
            ? 'text-emerald-600 dark:text-emerald-400'
            : level === 2
            ? 'text-amber-500'
            : 'text-red-500'
        )}
      >
        {[1, 2, 3, 4].map((n) => (
          <span
            key={n}
            className={cn(
              'w-0.5 rounded-sm',
              n > level ? 'bg-muted-foreground/20' : 'bg-current'
            )}
            style={{ height: n * 3 }}
          />
        ))}
      </span>
      {ms < 1000 ? ms + ' ms' : (ms / 1000).toFixed(2) + ' s'}
    </span>
  );
}

export const ChannelRow = memo(function ChannelRow({
  channel,
  type,
  selected,
  onSelect,
  openDialog,
  refresh
}: {
  channel: ChannelListItem;
  type: string;
  selected: boolean;
  onSelect: (id: number, selected: boolean) => void;
  openDialog: (dialog: {
    name: ChannelDialog;
    channel: ChannelListItem;
  }) => void;
  refresh: () => void;
}) {
  const { lang, t } = useLocale();
  const zh = lang === 'zh';
  const onDialog = (name: ChannelDialog) => openDialog({ name, channel });
  const keys = channel.multi_key_info;
  const groups = channel.group?.split(',').filter(Boolean) ?? [];
  const columns = t.channelPage.columns;
  return (
    <tr
      className={cn(
        styles.row,
        'border-b transition-colors hover:bg-muted/40',
        selected && 'bg-primary/5'
      )}
      aria-selected={selected}
    >
      <td className={styles.check}>
        <Checkbox
          className="border-muted-foreground/50 align-middle data-[state=checked]:border-primary"
          checked={selected}
          onCheckedChange={(v) => onSelect(channel.id, v === true)}
          aria-label={(zh ? '选择 ' : 'Select ') + channel.name}
        />
      </td>
      <td className={styles.identity}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border bg-white shadow-sm">
            <ProviderLogoMark
              provider={providerNames[type] ?? type.split(' ')[0]}
              size={21}
            />
          </span>
          <div className="min-w-0 space-y-1">
            <Link
              title={channel.name}
              className="block truncate font-medium hover:text-primary"
              href={'/dashboard/channel/' + channel.id}
            >
              {channel.name || '#' + channel.id}
            </Link>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="shrink-0 tabular-nums">#{channel.id}</span>
              <span>·</span>
              <span title={type} className="truncate">
                {type}
              </span>
              {keys && (
                <button
                  onClick={() => onDialog('keys')}
                  title={zh ? '管理密钥' : 'Manage keys'}
                  className="inline-flex shrink-0 items-center gap-1 text-primary hover:underline"
                >
                  <KeyRound className="size-3" />
                  {keys.enabled_key_count ?? 0}/{keys.key_count ?? 0}
                </button>
              )}
            </div>
          </div>
        </div>
      </td>
      <td className={styles.models}>
        <div className={styles.group}>
          {groups.length ? (
            <Popover>
              <PopoverTrigger
                title={channel.group}
                className="inline-flex max-w-full items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-medium hover:text-primary"
              >
                <span className="truncate">{groups[0]}</span>
                {groups.length > 1 && (
                  <span className="text-muted-foreground">
                    +{groups.length - 1}
                  </span>
                )}
              </PopoverTrigger>
              <PopoverContent className="max-h-60 w-56 overflow-auto break-words text-sm">
                {groups.join(' · ')}
              </PopoverContent>
            </Popover>
          ) : (
            <span>—</span>
          )}
          <button
            className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-primary"
            onClick={() => onDialog('models')}
          >
            <Layers3 className="size-3.5" />
            {channel.modelCount} {zh ? '个模型' : 'models'}
          </button>
        </div>
      </td>
      <td className={styles.status}>
        <ChannelStatus channel={channel} refresh={refresh} />
      </td>
      <td className={styles.routing}>
        <span className={styles.caption}>
          {columns.priority} / {columns.weight}
        </span>
        <Routing channel={channel} refresh={refresh} />
      </td>
      <td className={styles.latency}>
        <span className={styles.caption}>{columns.responseTime}</span>
        <ResponseTime channel={channel} />
      </td>
      <td className={styles.quota}>
        <span className={styles.caption}>{columns.usedQuota}</span>
        <span
          className="block truncate tabular-nums leading-8"
          title={channel.used_quota?.toLocaleString()}
        >
          {channel.used_quota == null
            ? '—'
            : (channel.used_quota / 500000).toFixed(2)}
        </span>
      </td>
      <td className={styles.actions}>
        <CellAction channel={channel} onDialog={onDialog} refresh={refresh} />
      </td>
    </tr>
  );
});
