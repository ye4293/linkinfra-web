'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Ticket, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function TopupForm() {
  const router = useRouter();
  const tr = useText();
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);

  async function redeem() {
    if (!code.trim() || pending) return;
    setPending(true);
    try {
      const res = await fetch('/api/user/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: code.trim() })
      });
      const { message, success } = await res.json();
      if (res.ok && success) {
        toast.success(tr(message || 'Code redeemed.'));
        setCode('');
        router.refresh();
      } else {
        toast.error(tr(message || 'Could not redeem this code.'));
      }
    } catch {
      toast.error(tr('Could not redeem this code.'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="flex min-w-0 flex-col justify-center rounded-2xl p-5 shadow-sm sm:p-7">
      <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <Ticket className="size-5 text-primary" aria-hidden />
        {tr('Redeem code')}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {tr('Enter a redemption code to add credit to your balance.')}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void redeem();
        }}
        className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] gap-2"
      >
        <Input
          aria-label={tr('Redemption code')}
          autoComplete="off"
          placeholder={tr('Enter code')}
          value={code}
          disabled={pending}
          onChange={(e) => setCode(e.target.value)}
          className="h-10 rounded-lg shadow-none"
        />
        <Button
          type="submit"
          variant="outline"
          disabled={!code.trim() || pending}
          className="h-10 gap-1 rounded-lg px-3"
        >
          {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
          {tr('Redeem')}
        </Button>
      </form>
    </Card>
  );
}
