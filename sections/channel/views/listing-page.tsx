import { serverAuth } from '@/auth';
import { consoleHeaders } from '@/app/lib/console-security';
import { Breadcrumbs } from '@/components/breadcrumbs';
import PageContainer from '@/components/layout/page-container';
import { Channel } from '@/lib/types/channel';
import { searchParamsCache } from '@/lib/searchparams';
import ChannelTable from '../tables';

const breadcrumbItems = [
  { title: 'Dashboard', link: '/dashboard' },
  { title: 'Channel', link: '/dashboard/channel' }
];

// Only send fields used by the list to the browser. Keys and connection
// settings belong to the authenticated edit page.
function listItem(channel: Channel) {
  const keys = channel.multi_key_info;
  return {
    id: channel.id!,
    name: channel.name,
    type: channel.type,
    group: channel.group,
    modelCount: channel.models?.split(',').filter((m) => m.trim()).length ?? 0,
    status: channel.status,
    auto_disabled_reason: channel.auto_disabled_reason,
    auto_disabled_model: channel.auto_disabled_model,
    auto_disabled_time: channel.auto_disabled_time,
    response_time: channel.response_time,
    test_time: channel.test_time,
    used_quota: channel.used_quota,
    priority: channel.priority,
    weight: channel.weight,
    multi_key_info: keys?.is_multi_key
      ? {
          is_multi_key: true,
          key_count: keys.key_count,
          enabled_key_count: keys.enabled_key_count,
          key_selection_mode: keys.key_selection_mode
        }
      : undefined
  };
}

export type ChannelListItem = ReturnType<typeof listItem>;

async function getChannelData(headers: Record<string, string>) {
  const { page, limit, q, status, type } = searchParamsCache.all();
  const params = new URLSearchParams({
    page: String(page),
    pagesize: String(limit),
    ...(q && { keyword: q }),
    ...(status && { status }),
    ...(type && { type })
  });
  try {
    const response = await fetch(
      process.env.NEXT_PUBLIC_API_BASE_URL + '/api/channel/search?' + params,
      { headers, cache: 'no-store', redirect: 'error' }
    );
    if (!response.ok) return null;
    const { data, success } = await response.json();
    if (!success || !Array.isArray(data?.list)) return null;
    return {
      channels: (data.list as Channel[]).map(listItem),
      total: data.total as number,
      typeCounts: (data.type_counts ?? {}) as Record<number, number>
    };
  } catch {
    return null;
  }
}

export default async function ChannelListingPage() {
  const session = await serverAuth();
  if (!session?.user?.accessToken) {
    return (
      <PageContainer>
        <p className="py-8 text-center text-destructive">
          Authentication failed. Please sign in again.
        </p>
      </PageContainer>
    );
  }
  const result = await getChannelData(consoleHeaders(session));
  return (
    <PageContainer scrollable={false}>
      <div className="space-y-5 px-1 py-2 md:p-0">
        <Breadcrumbs items={breadcrumbItems} />
        <ChannelTable
          result={result}
          canEditSettings={session.user.role === 100}
        />
      </div>
    </PageContainer>
  );
}
