import BillingPage from '@/sections/topup/billing-page';
import InviteCard, {
  type ReferralStats,
  type RewardHistory
} from '@/sections/topup/invite-card';

export const metadata = { title: 'Referrals' };

export default function ReferralsPage({
  searchParams
}: {
  searchParams: { page?: string };
}) {
  const requested = Number(searchParams.page);
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  const pageSize = 10;

  return (
    <BillingPage title="Referrals">
      {async ({ user, quotaPerUnit, read }) => {
        const [stats, history] = await Promise.all([
          read<ReferralStats>('/api/user/aff/stats'),
          read<RewardHistory>(
            `/api/user/aff/records?page=${page}&pagesize=${pageSize}`
          )
        ]);
        return (
          <InviteCard
            affCode={user.aff_code || stats?.aff_code}
            quotaPerUnit={quotaPerUnit}
            stats={stats}
            history={history}
            page={page}
            pageSize={pageSize}
          />
        );
      }}
    </BillingPage>
  );
}
