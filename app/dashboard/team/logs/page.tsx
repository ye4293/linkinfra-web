import { searchParamsCache } from '@/lib/searchparams';
import { TeamShell } from '@/sections/team/team-shell';
import TeamUsageView from '@/sections/team/usage/team-usage-view';
import { SearchParams } from 'nuqs/parsers';

type pageProps = {
  searchParams: SearchParams;
};

export const metadata = {
  title: 'Team usage'
};

export default async function Page({ searchParams }: pageProps) {
  searchParamsCache.parse(searchParams);

  return (
    <TeamShell>
      <TeamUsageView />
    </TeamShell>
  );
}
