import { searchParamsCache } from '@/lib/searchparams';
import { TeamShell } from '@/sections/team/team-shell';
import TransfersView from '@/sections/team/transfers/transfers-view';
import { SearchParams } from 'nuqs/parsers';

type pageProps = {
  searchParams: SearchParams;
};

export const metadata = {
  title: 'Team balance history'
};

export default async function Page({ searchParams }: pageProps) {
  searchParamsCache.parse(searchParams);

  return (
    <TeamShell>
      <TransfersView />
    </TeamShell>
  );
}
