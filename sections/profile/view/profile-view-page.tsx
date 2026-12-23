import { Breadcrumbs } from '@/components/breadcrumbs';
import PageContainer from '@/components/layout/page-container';
import { LogoutEverywhere, SecuritySettingsLink } from '@/components/mfa-gate';
import { SystemTokenCard } from '../system-token-card';

const breadcrumbItems = [
  { title: 'Dashboard', link: '/dashboard' },
  { title: 'Profile', link: '/dashboard/profile' }
];

export default function ProfileViewPage() {
  return (
    <PageContainer>
      <div className="mx-auto w-full max-w-4xl space-y-4 px-2 py-2 sm:space-y-5 sm:px-0">
        <Breadcrumbs items={breadcrumbItems} />
        <SecuritySettingsLink />
        <SystemTokenCard />
        <LogoutEverywhere />
      </div>
    </PageContainer>
  );
}
