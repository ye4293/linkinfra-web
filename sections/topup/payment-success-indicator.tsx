'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';

export default function PaymentSuccessIndicator() {
  const router = useRouter();
  const tr = useText();

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('paid') !== '1') return;
    // 回跳参数不能代表已到账，入账结果以订单记录为准。
    url.searchParams.delete('paid');
    // 由 Next 同步更新路由和服务端数据，避免刷新时把旧的 paid 参数写回地址栏。
    router.replace(url.pathname + url.search + url.hash, { scroll: false });
    toast.info(tr('Check Orders & receipts for your payment status.'), {
      id: 'payment-return'
    });
  }, [router, tr]);

  return null;
}
