'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Copy,
  KeyRound,
  Layers3,
  Loader2,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { AlertModal } from '@/components/modal/alert-modal';
import { useLocale } from '@/components/providers/locale-provider';
import { testChannel, type ChannelTestResult } from '@/lib/channel-test';
import { TestFailureDialog } from './test-failure';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import type { ChannelListItem } from '../views/listing-page';

export async function channelRequest(
  path: string,
  method: string,
  body?: object
) {
  const response = await fetch('/api/channel' + path, {
    method,
    cache: 'no-store',
    ...(body && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
  });
  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(
      result.message || result.error?.message || 'HTTP ' + response.status
    );
  }
  return result;
}

export type ChannelDialog = 'models' | 'keys';

export function CellAction({
  channel,
  onDialog,
  refresh
}: {
  channel: ChannelListItem;
  onDialog: (name: ChannelDialog) => void;
  refresh: () => void;
}) {
  const zh = useLocale().lang === 'zh';
  const [confirm, setConfirm] = useState<'copy' | 'delete' | 'clear' | null>(
    null
  );
  const [busy, setBusy] = useState<'test' | 'confirm' | null>(null);
  const [failure, setFailure] = useState<ChannelTestResult | null>(null);
  const { id, name } = channel;
  const test = zh ? '测试渠道' : 'Test channel';
  const edit = zh ? '编辑渠道' : 'Edit channel';
  const actions = {
    copy: {
      title: zh ? '复制渠道' : 'Duplicate channel',
      description: zh
        ? `复制「${name}」？新渠道默认为禁用状态。`
        : `Duplicate “${name}”? The copy will be disabled by default.`,
      request: () => channelRequest('/copy/' + id, 'POST')
    },
    delete: {
      title: zh ? '删除渠道' : 'Delete channel',
      description: zh
        ? `确定删除「${name}」？此操作无法撤销。`
        : `Delete “${name}”? This cannot be undone.`,
      request: () => channelRequest('/' + id, 'DELETE')
    },
    clear: {
      title: zh ? '清空已用额度' : 'Reset used quota',
      description: zh
        ? `清空「${name}」的已用额度？此操作无法撤销。`
        : `Reset the used quota for “${name}”? This cannot be undone.`,
      request: () => channelRequest('/clear_quota/' + id, 'GET')
    }
  };

  async function runAction() {
    setBusy(confirm ? 'confirm' : 'test');
    try {
      if (confirm) {
        await actions[confirm].request();
        toast.success(zh ? '操作成功' : 'Done');
        setConfirm(null);
      } else {
        const result = await testChannel(id);
        if (!result.success) {
          setFailure(result);
          return;
        }
        toast.success(
          [
            name,
            zh ? '测试通过' : 'Test passed',
            result.model,
            result.time.toFixed(2) + ' s'
          ]
            .filter(Boolean)
            .join(' · ')
        );
      }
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
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center justify-end gap-0.5 text-muted-foreground">
      <Button
        variant="ghost"
        size="icon"
        className="size-8 hover:text-primary"
        aria-label={test}
        title={test}
        disabled={!!busy}
        onClick={runAction}
      >
        {busy === 'test' ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <Activity className="size-4" />
        )}
      </Button>
      <Button
        asChild
        variant="ghost"
        size="icon"
        className="size-8 hover:text-primary"
      >
        <Link href={'/dashboard/channel/' + id} aria-label={edit} title={edit}>
          <Pencil className="size-4" />
        </Link>
      </Button>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label={zh ? '更多操作' : 'More actions'}
            disabled={!!busy}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-44 [&_[role=menuitem]]:gap-2"
        >
          <DropdownMenuItem onSelect={() => onDialog('models')}>
            <Layers3 className="size-4" />
            {zh ? '查看模型' : 'View models'}
          </DropdownMenuItem>
          {channel.multi_key_info && (
            <DropdownMenuItem onSelect={() => onDialog('keys')}>
              <KeyRound className="size-4" />
              {zh ? '管理密钥' : 'Manage keys'}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setConfirm('copy')}>
            <Copy className="size-4" />
            {actions.copy.title}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setConfirm('clear')}>
            <RotateCcw className="size-4" />
            {actions.clear.title}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => setConfirm('delete')}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="size-4" />
            {actions.delete.title}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {failure && (
        <TestFailureDialog
          channel={name}
          result={failure}
          onClose={() => setFailure(null)}
        />
      )}
      {confirm && (
        <AlertModal
          isOpen
          title={actions[confirm].title}
          description={actions[confirm].description}
          onClose={() => !busy && setConfirm(null)}
          onConfirm={runAction}
          loading={!!busy}
        />
      )}
    </div>
  );
}
