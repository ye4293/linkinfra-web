import Link from 'next/link';
import { ChevronRight, Fingerprint } from 'lucide-react';
import { LocaleText } from '@/components/locale-text';
import { LogoutEverywhere, SecuritySettingsLink } from '@/components/mfa-gate';
import UpdateUserForm from '@/sections/setting/update-user-form';

export default function ProfileViewPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <UpdateUserForm />
      <div className="grid gap-5 xl:grid-cols-2">
        <SecuritySettingsLink />
        <Link
          href="/dashboard/access-tokens"
          className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-5 text-sm shadow-sm transition-colors hover:border-primary/40 sm:px-6"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Fingerprint className="size-5" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-base font-semibold sm:text-lg">
              <LocaleText>Personal access tokens</LocaleText>
            </span>
            <span className="block leading-relaxed text-muted-foreground">
              <LocaleText>
                Manage read-only access to console data for scripts.
              </LocaleText>
            </span>
          </span>
          <ChevronRight
            className="size-[18px] shrink-0 text-muted-foreground"
            aria-hidden
          />
        </Link>
      </div>
      <LogoutEverywhere />
    </div>
  );
}
