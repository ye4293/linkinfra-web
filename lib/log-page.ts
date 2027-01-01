import type { LogStat } from './types/log';

export interface LogPage {
  list: LogStat[];
  total: number | null;
  has_more?: boolean;
}

// 请求限时也涵盖响应体读取。新筛选会取消上一页及其尚未结束的统计。
async function read(url: string, signal: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(
    () => controller.abort(new DOMException('Timed out', 'TimeoutError')),
    15000
  );
  try {
    if (signal.aborted) cancel();
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'include',
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('Failed to load logs.');
    const result = await response.json();
    if (result.success !== true || !Array.isArray(result.data?.list)) {
      throw new Error(result.message || 'Failed to load logs.');
    }
    return result.data as LogPage;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}

export async function loadLogPage(
  url: string,
  split: boolean,
  signal: AbortSignal,
  onPage: (value: LogPage) => void,
  onTotal: (total: number) => void
) {
  // 让同一轮更新中已被替换的查询在发起网络请求前退出。
  await Promise.resolve();
  if (signal.aborted) return;
  const page = await read(split ? url + '&view=page' : url, signal);
  if (signal.aborted) return;
  onPage(page);
  // 旧后端、团队接口及已知末页都直接带有总数。
  if (!split || page.total !== null) return;
  try {
    const count = await read(url + '&view=count', signal);
    if (!signal.aborted && typeof count.total === 'number')
      onTotal(count.total);
  } catch {
    // 总数不可用时仍能根据 has_more 翻页，不能让统计失败清空已经显示的本页。
  }
}
