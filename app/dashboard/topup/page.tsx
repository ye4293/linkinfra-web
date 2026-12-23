import { TopupPageView } from '@/sections/topup/view';

export const metadata = {
  title: 'Top up'
};

export default function page({
  searchParams
}: {
  searchParams: { paid?: string };
}) {
  return <TopupPageView paid={searchParams.paid} />;
}
