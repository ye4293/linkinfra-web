import { Breadcrumbs } from '@/components/breadcrumbs';
import TokenForm from '../token-form';

export default function TokenViewPage({ tokenId }: { tokenId: string }) {
  const items = [
    { title: 'Dashboard', link: '/dashboard' },
    { title: 'Token', link: '/dashboard/token' },
    {
      title: tokenId === 'create' ? 'Create API key' : 'Edit API key',
      link: `/dashboard/token/${tokenId}`
    }
  ];
  return (
    <div className="h-[calc(100dvh-56px)] overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        <Breadcrumbs items={items} />
        <TokenForm />
      </div>
    </div>
  );
}
