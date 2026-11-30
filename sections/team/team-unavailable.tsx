'use client';

import Link from 'next/link';
import { Users } from 'lucide-react';
import { useText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

/**
 * 团队页面不可用时的说明。
 *   member：成员账号（子用户）打开了团队页面，接口返回 403；
 *   no-seats：主账号没有席位，名下也没有成员。
 */
export function TeamUnavailable({ reason }: { reason: 'member' | 'no-seats' }) {
  const tr = useText();
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <div className="rounded-full bg-muted p-3">
          <Users className="h-6 w-6 text-muted-foreground" />
        </div>
        <h2 className="text-lg font-semibold">
          {tr(
            reason === 'member'
              ? 'Team management is for the account owner'
              : 'Your account has no team seats'
          )}
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          {tr(
            reason === 'member'
              ? 'This is a team member account. Members, balances and usage are managed by the owner of your team.'
              : 'Team seats let you create member accounts, give each one a balance and see their usage. Seats depend on your tier; contact support if you need them.'
          )}
        </p>
        <Button asChild variant="outline">
          <Link href="/dashboard">{tr('Back to console')}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
