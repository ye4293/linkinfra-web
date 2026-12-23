import { loadMediaLogs } from '@/app/lib/media-logs';
import { Breadcrumbs } from '@/components/breadcrumbs';
import PageContainer from '@/components/layout/page-container';
import { LocaleText } from '@/components/locale-text';
import { Separator } from '@/components/ui/separator';
import VideoTable from '../tables';

const breadcrumbItems = [
  { title: 'Dashboard', link: '/dashboard' },
  { title: 'Video', link: '/dashboard/video' }
];

export default async function VideoListingPage() {
  const data = await loadMediaLogs('video');

  return (
    <PageContainer scrollable>
      <div className="space-y-4">
        <Breadcrumbs items={breadcrumbItems} />
        <Separator />
        {data ? (
          <VideoTable data={data.list} totalData={data.total} />
        ) : (
          <p role="alert" className="text-sm text-destructive">
            <LocaleText>Request failed. Please try again.</LocaleText>{' '}
            <a href="" className="underline">
              <LocaleText>Retry</LocaleText>
            </a>
          </p>
        )}
      </div>
    </PageContainer>
  );
}
