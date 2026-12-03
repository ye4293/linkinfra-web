import { Breadcrumbs } from '@/components/breadcrumbs';
import PageContainer from '@/components/layout/page-container';
import { LocaleText } from '@/components/locale-text';
import { Separator } from '@/components/ui/separator';
import { TeamTabs } from './team-tabs';

const breadcrumbItems = [
  { title: 'Dashboard', link: '/dashboard' },
  { title: 'Team', link: '/dashboard/team' }
];

/** 团队三个页面共用的外框：面包屑、标题说明与子页面切换。 */
export function TeamShell({ children }: { children: React.ReactNode }) {
  return (
    <PageContainer scrollable={false}>
      <div className="space-y-5 px-1 py-1 sm:p-0 md:space-y-6">
        <Breadcrumbs items={breadcrumbItems} />

        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              <LocaleText>Team</LocaleText>
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              <LocaleText>
                Create member accounts within your seats, give each one a
                balance, and see what they use.
              </LocaleText>
            </p>
          </div>
          <div className="w-full shrink-0 sm:w-auto">
            <TeamTabs />
          </div>
        </div>

        <Separator className="bg-border/70" />

        {children}
      </div>
    </PageContainer>
  );
}
