import { Breadcrumbs } from '@/components/breadcrumbs';
import PageContainer from '@/components/layout/page-container';
import { LocaleText } from '@/components/locale-text';
import { Separator } from '@/components/ui/separator';
import { TeamTabs } from './team-tabs';

const breadcrumbItems = [
  { title: 'Dashboard', link: '/dashboard' },
  { title: 'Team', link: '/dashboard/team' }
];

/** 团队三个页面共用的外框：面包屑、说明、页面之间的切换。 */
export function TeamShell({ children }: { children: React.ReactNode }) {
  return (
    <PageContainer scrollable={false}>
      <div className="space-y-4">
        <Breadcrumbs items={breadcrumbItems} />
        <Separator />
        <p className="text-sm text-muted-foreground">
          <LocaleText>
            Create member accounts within your seats, give each one a balance,
            and see what they use.
          </LocaleText>
        </p>
        <TeamTabs />
        {children}
      </div>
    </PageContainer>
  );
}
