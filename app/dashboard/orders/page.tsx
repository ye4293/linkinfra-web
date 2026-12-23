import Link from 'next/link';
import { Plus } from 'lucide-react';
import { LocaleText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import BillingPage from '@/sections/topup/billing-page';
import TransactionHistory from '@/sections/topup/transaction-history';

export const metadata = { title: 'Orders & receipts' };

export default function OrdersPage() {
  return (
    <BillingPage
      title="Orders & receipts"
      wide
      action={
        <Button asChild className="gap-1.5 rounded-lg">
          <Link href="/dashboard/topup">
            <Plus className="size-4" aria-hidden />
            <LocaleText>Top up</LocaleText>
          </Link>
        </Button>
      }
    >
      {({ admin }) => <TransactionHistory isAdmin={admin} />}
    </BillingPage>
  );
}
