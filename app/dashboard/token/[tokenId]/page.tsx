import { ViewPage } from '@/sections/token/views';

export const metadata = {
  title: 'Token View'
};

export default function Page({ params }: { params: { tokenId: string } }) {
  return <ViewPage tokenId={params.tokenId} />;
}
