'use client';

import { useParams } from 'next/navigation';
import PageContainer from '@/components/layout/page-container';
import { Breadcrumbs } from '@/components/breadcrumbs';
import { useLocale } from '@/components/providers/locale-provider';
import ChannelForm from '../channel-form';

export default function ChannelViewPage() {
  const { channelId } = useParams();
  const zh = useLocale().lang === 'zh';
  return (
    <PageContainer scrollable={false}>
      <div className="mx-auto max-w-6xl px-1 py-2 md:p-0">
        <Breadcrumbs
          items={[
            { title: 'Dashboard', link: '/dashboard' },
            { title: 'Channel', link: '/dashboard/channel' },
            {
              title: channelId === 'create' ? 'Create' : zh ? '编辑' : 'Edit',
              link: '/dashboard/channel/' + channelId
            }
          ]}
        />
        <ChannelForm />
      </div>
    </PageContainer>
  );
}
