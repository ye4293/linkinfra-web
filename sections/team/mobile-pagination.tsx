'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { renderNumber } from '@/utils/render';

interface MobilePaginationProps {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
}

/** 移动端卡片列表底部的分页栏：控制总条数、每页条数与上下翻页，保证触控热区与边界安全。 */
export function MobilePagination({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 50, 100]
}: MobilePaginationProps) {
  const tr = useText();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);
  const canPrev = currentPage > 1;
  const canNext = currentPage < pageCount && total > 0;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card/60 p-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground sm:justify-start sm:gap-3">
        <span className="tabular-nums">
          {tr('Total')}{' '}
          <strong className="font-medium text-foreground">
            {renderNumber(total)}
          </strong>
        </span>
        <div className="flex items-center gap-1.5">
          <span>{tr('Rows per page')}</span>
          <Select
            value={String(pageSize)}
            onValueChange={(val) => {
              onPageSizeChange(Number(val));
              onPageChange(1);
            }}
          >
            <SelectTrigger className="h-8 w-[68px] text-xs tabular-nums">
              <SelectValue placeholder={String(pageSize)} />
            </SelectTrigger>
            <SelectContent side="top">
              {pageSizeOptions.map((opt) => (
                <SelectItem
                  key={opt}
                  value={String(opt)}
                  className="tabular-nums"
                >
                  {opt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <span className="text-xs font-medium tabular-nums text-muted-foreground">
          {tr('Page {page} of {count}', {
            page: total === 0 ? 0 : currentPage,
            count: total === 0 ? 0 : pageCount
          })}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 px-2.5 text-xs"
            disabled={!canPrev}
            onClick={() => onPageChange(currentPage - 1)}
            aria-label={tr('Previous page')}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {tr('Prev')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 px-2.5 text-xs"
            disabled={!canNext}
            onClick={() => onPageChange(currentPage + 1)}
            aria-label={tr('Next page')}
          >
            {tr('Next')}
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
