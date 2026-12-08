import { Breadcrumbs } from '@/components/breadcrumbs';
import PageContainer from '@/components/layout/page-container';
import { SystemTokenCard } from '../system-token-card';

const breadcrumbItems = [
  { title: 'Dashboard', link: '/dashboard' },
  { title: 'Profile', link: '/dashboard/profile' }
];

export default function ProfileViewPage() {
  return (
    <PageContainer>
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <Breadcrumbs items={breadcrumbItems} />
        <SystemTokenCard />
      </div>
    </PageContainer>
  );
}
