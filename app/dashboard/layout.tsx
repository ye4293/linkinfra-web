import Header from '@/components/layout/header';
import { ConsoleSession } from '@/components/mfa-gate';
import Sidebar from '@/components/layout/sidebar';
import { TeamNavHintProvider } from '@/components/providers/team-nav-hint';
import { TEAM_NAV_COOKIE } from '@/lib/team';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';

export const metadata: Metadata = {
  title: 'Console',
  description: 'Console'
};

export default function DashboardLayout({
  children
}: {
  children: React.ReactNode;
}) {
  // 上一次记下的“侧栏要不要显示团队入口”。和根布局读语言偏好一样，在服务端读出来，
  // 首屏渲染出来的菜单就是对的；是不是当前账号的、格式对不对，由用它的地方判断。
  const teamNavHint = cookies().get(TEAM_NAV_COOKIE)?.value ?? null;
  return (
    <TeamNavHintProvider hint={teamNavHint}>
      <div className="flex h-dvh w-full max-w-[100vw] flex-col overflow-hidden">
        <Header />
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <main className="min-w-0 flex-1 overflow-y-auto">
            <ConsoleSession>{children}</ConsoleSession>
          </main>
        </div>
      </div>
    </TeamNavHintProvider>
  );
}
