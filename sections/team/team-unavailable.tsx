'use client';

import Link from 'next/link';
import { ArrowLeft, ShieldAlert, Users } from 'lucide-react';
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
  const Icon = reason === 'member' ? ShieldAlert : Users;

  return (
    <Card className="overflow-hidden rounded-2xl border-border/80 shadow-sm">
      <div className="h-1.5 w-full bg-gradient-to-r from-primary/60 via-primary/25 to-transparent" />
      <CardContent className="flex flex-col items-center gap-4 px-6 py-14 text-center sm:py-16">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border/80 bg-muted/60 shadow-sm">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            {tr(
              reason === 'member'
                ? 'Team management is for the account owner'
                : 'Your account has no team seats'
            )}
          </h2>
          <p className="mx-auto max-w-md text-sm leading-relaxed text-muted-foreground">
            {tr(
              reason === 'member'
                ? 'This is a team member account. Members, balances and usage are managed by the owner of your team.'
                : 'Team seats let you create member accounts, give each one a balance and see their usage. Seats depend on your tier; contact support if you need them.'
            )}
          </p>
        </div>
        <Button asChild variant="outline" className="mt-1 gap-2 rounded-lg">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" />
            {tr('Back to console')}
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
