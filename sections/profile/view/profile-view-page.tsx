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
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <Breadcrumbs items={breadcrumbItems} />
        <SecuritySettingsLink />
        <SystemTokenCard />
        <LogoutEverywhere />
      </div>
    </PageContainer>
  );
}
