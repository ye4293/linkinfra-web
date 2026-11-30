import { searchParamsCache } from '@/lib/searchparams';
import MembersView from '@/sections/team/members/members-view';
import { TeamShell } from '@/sections/team/team-shell';
import { SearchParams } from 'nuqs/parsers';

type pageProps = {
  searchParams: SearchParams;
};

export const metadata = {
  title: 'Team'
};

// 团队：主账号管理名下的成员账号（后端叫子用户）。数据在浏览器里取，
// 成员账号直接打开这个地址时接口返回 403，页面显示说明。
export default async function Page({ searchParams }: pageProps) {
  searchParamsCache.parse(searchParams);

  return (
    <TeamShell>
      <MembersView />
    </TeamShell>
  );
}
