'use client';

import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { useLocale } from '@/components/providers/locale-provider';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import type { ChannelTestResult } from '@/lib/channel-test';

export function TestFailureDialog({
  channel,
  result,
  onClose
}: {
  channel?: string;
  result: ChannelTestResult;
  onClose: () => void;
}) {
  const zh = useLocale().lang === 'zh';
  const target = [channel, result.model, result.time.toFixed(2) + ' s']
    .filter(Boolean)
    .join(' · ');

  async function copyError() {
    try {
      await navigator.clipboard.writeText(target + '\n' + result.message);
      toast.success(zh ? '已复制错误详情' : 'Error details copied');
    } catch {
      toast.error(
        zh ? '复制失败，请手动选择文本' : 'Select the text to copy it manually.'
      );
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[92vw] max-w-lg gap-4 rounded-lg">
        <DialogHeader className="min-w-0 pr-6 text-left">
          <DialogTitle>
            {zh ? '渠道测试失败' : 'Channel test failed'}
          </DialogTitle>
          <DialogDescription className="break-words [overflow-wrap:anywhere]">
            {target}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] min-w-0 select-text overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
          {result.message}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="justify-self-end"
          onClick={copyError}
        >
          <Copy className="mr-2 size-4" />
          {zh ? '复制错误详情' : 'Copy error details'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
