'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Activity, Coins, Gauge } from 'lucide-react';
import request from '@/app/lib/clientFetch';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { UsageMetrics, UsageMetricsResult } from '@/lib/types/dashboard';
import { renderQuota } from '@/utils/render';

const isAdmin = (role: unknown) => [10, 100].includes(Number(role));

export default function UsageSummary() {
  const { data: session, status } = useSession();
  const [metrics, setMetrics] = useState<UsageMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const userId = session?.user?.id;
  const admin = isAdmin(session?.user?.role);

  useEffect(() => {
    if (status !== 'authenticated' || !userId) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setMetrics(null);
    const endpoint = admin
      ? '/api/dashboard/usage-metrics'
      : '/api/dashboard/usage-metrics/self';
    const loadMetrics = async () => {
      if (signal.aborted) return;
      try {
        const response = await request.get<unknown, UsageMetricsResult>(
          endpoint,
          { signal, timeout: 10000 }
        );
        if (!signal.aborted && response?.success && response.data) {
          setMetrics(response.data);
        }
      } catch {
        // 超时保留上次统计，首次失败用占位符，不能把未获取的消费显示成零。
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };
    void Promise.resolve().then(loadMetrics);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadMetrics();
    }, 30000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [admin, status, userId]);

  const cards = [
    {
      title: 'RPM',
      value: metrics?.rpm?.toLocaleString() ?? '—',
      description: 'Requests in the last 60 seconds',
      icon: Gauge
    },
    {
      title: 'TPM',
      value: metrics?.tpm?.toLocaleString() ?? '—',
      description: 'Tokens in the last 60 seconds',
      icon: Activity
    },
    {
      title: "Today's Spend",
      value: metrics ? renderQuota(metrics.today_spend) : '—',
      description: 'From 00:00 to now',
      icon: Coins
    }
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.title}>
            <CardContent className="flex items-start justify-between p-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {card.title}
                </p>
                {loading ? (
                  <Skeleton className="mt-2 h-8 w-24" />
                ) : (
                  <p className="mt-1 text-2xl font-bold tabular-nums tracking-tight">
                    {card.value}
                  </p>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {card.description}
                </p>
              </div>
              <Icon className="h-4 w-4 text-muted-foreground" />
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
