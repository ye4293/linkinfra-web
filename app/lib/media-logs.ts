import { serverAuth } from '@/auth';
import { consoleHeaders } from './console-security';
import { searchParamsCache } from '@/lib/searchparams';
import type { ImageStat } from '@/lib/types/image';
import type { VideoStat } from '@/lib/types/video';

type MediaLog = { image: ImageStat; video: VideoStat };

export async function loadMediaLogs<K extends keyof MediaLog>(
  kind: K
): Promise<{ list: MediaLog[K][]; total: number } | null> {
  const session = await serverAuth();
  const admin = [10, 100].includes(Number(session?.user?.role));
  // Gin 的管理员列表路由以 / 结尾，漏掉它会触发带认证请求禁止跟随的 301。
  const path = admin ? `/api/${kind}/` : `/api/${kind}/self`;
  const filters = searchParamsCache.all();
  const params = new URLSearchParams({
    page: String(filters.page),
    pagesize: String(filters.limit),
    ...(filters.q && { keyword: filters.q }),
    ...(filters.task_id && { taskid: filters.task_id }),
    ...(filters.channel && { channel_id: filters.channel }),
    ...(filters.username && { username: filters.username }),
    ...(filters.provider && { provider: filters.provider }),
    ...(filters.model_name && { model_name: filters.model_name }),
    ...(filters.start_timestamp && {
      start_timestamp: filters.start_timestamp
    }),
    ...(filters.end_timestamp && { end_timestamp: filters.end_timestamp })
  });

  const headers = consoleHeaders(session);
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_BASE_URL}${path}?${params}`,
      {
        cache: 'no-store',
        headers,
        redirect: 'error'
      }
    );
    if (!res.ok) return null;
    const result = await res.json();
    const data = result?.data;
    if (
      !result?.success ||
      !Array.isArray(data?.list) ||
      typeof data.total !== 'number'
    ) {
      return null;
    }
    return { list: data.list, total: data.total };
  } catch {
    return null;
  }
}
