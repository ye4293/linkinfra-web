import { Breadcrumbs } from '@/components/breadcrumbs';
import { SystemTokenCard } from '@/sections/profile/system-token-card';

export const metadata = { title: 'Personal access tokens' };

export default function AccessTokensPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <Breadcrumbs
        items={[
          { title: 'Dashboard', link: '/dashboard' },
          { title: 'Access tokens', link: '/dashboard/access-tokens' }
        ]}
      />
      <SystemTokenCard />
    </div>
  );
}
