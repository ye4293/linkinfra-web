'use client';
import { useText } from '@/components/locale-text';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import {
  CalendarDays,
  KeyRound,
  Loader2,
  SlidersHorizontal
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import styles from './token-form.module.css';
import { addDays, format, addMonths, addHours, addMinutes } from 'date-fns';
import { getQuotaPerUnit, renderQuotaNum } from '@/utils/render';
import { Token, TokenProviderRouting, TokenSource } from '@/lib/types/token';
import {
  EMPTY_PROVIDER_ROUTING,
  isProviderRoutingEmpty,
  readProviderRouting,
  writeProviderRouting
} from '@/lib/provider-routing';
import { ProviderRoutingField } from './provider-routing-field';
import { useLocale } from '@/components/providers/locale-provider';
import { zhCN, enUS } from 'date-fns/locale';
import { toast } from 'sonner';

const makeFormSchema = (required: string) =>
  z.object({
    name: z.string().min(1, {
      message: required
    }),
    expired_time: z.date().optional(),
    remain_quota: z.number().optional(), // 新增: 剩余配额
    unlimited_quota: z.boolean().optional() // 新增: 是否是无限配额
  });

const expiryPresets = [
  { label: '1 minute', from: addMinutes },
  { label: '1 hour', from: addHours },
  { label: '1 day', from: addDays },
  { label: '1 month', from: addMonths }
];

export default function TokenForm({
  create = false,
  onCreated,
  onCancel
}: {
  create?: boolean;
  onCreated?: (token?: Token) => void;
  onCancel?: () => void;
} = {}) {
  const tr = useText();
  const router = useRouter();
  const { lang } = useLocale();
  const selectedModel = useSearchParams().get('model');
  const listHref = `/dashboard/token${
    selectedModel ? `?${new URLSearchParams({ model: selectedModel })}` : ''
  }`;
  const formSchema = makeFormSchema(tr('Name is required.'));
  const params = useParams();
  const tokenId = create ? 'create' : params.tokenId;

  const [isLoading, setIsLoading] = useState(true);
  const [preset, setPreset] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tokenData, setTokenData] = useState<Token | null>(null);
  const [displayValue, setDisplayValue] = useState<string>(''); // 用于管理显示的美元金额
  // Provider routing lives outside the validated form fields: the backend validates it on save.
  const [routing, setRouting] = useState<TokenProviderRouting>(
    EMPTY_PROVIDER_ROUTING
  );
  const [sources, setSources] = useState<TokenSource[]>([]);
  const [sourcesFailed, setSourcesFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/token/sources?hierarchy=1', { credentials: 'include' })
      .then((res) => res.json())
      .then(({ success, data }) => {
        if (cancelled) return;
        if (success && Array.isArray(data)) setSources(data);
        else setSourcesFailed(true);
      })
      .catch(() => {
        if (!cancelled) setSourcesFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  // Without the provider list the section is only shown for keys that already have routing,
  // so it can still be reviewed and cleared. A backend that predates routing has no list.
  const showRouting = !sourcesFailed || !isProviderRoutingEmpty(routing);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: create && selectedModel ? selectedModel.slice(0, 30) : '',
      expired_time: undefined,
      remain_quota: undefined,
      unlimited_quota: false
    }
  });
  const unlimitedQuota = form.watch('unlimited_quota');

  useEffect(() => {
    setIsLoading(true);

    // 获取令牌详情
    const getTokenDetail = async () => {
      if (tokenId === 'create') {
        form.setValue('remain_quota', 500000);
        setDisplayValue(renderQuotaNum(500000).toString());
        setIsLoading(false);
        return;
      }
      if (!tokenId || tokenId === 'create') return;

      const res = await fetch(`/api/token/${tokenId}`, {
        credentials: 'include'
      });
      const { data } = await res.json();
      setTokenData(data);
      setRouting(readProviderRouting(data.provider_routing));
      setPreset(null);
      setIsLoading(false);

      // 填充表单数据
      form.reset({
        /** 名称 */
        name: data.name,
        /** 过期时间 */
        expired_time:
          data.expired_time === -1
            ? undefined
            : new Date(data.expired_time * 1000),
        /** 额度 */
        remain_quota: data.remain_quota,
        /** 是否是无限额度 */
        unlimited_quota: data.unlimited_quota
        /** token_remind_threshold */
        // token_remind_threshold: data.token_remind_threshold
      });

      // 初始化显示值
      setDisplayValue(renderQuotaNum(data.remain_quota || 0).toString());
    };

    getTokenDetail();
  }, [tokenId, form]);

  if (isLoading && tokenId !== 'create') {
    return (
      <div className={styles.layout} aria-busy="true">
        <Skeleton className="mb-5 h-11 w-52" />
        <div className={styles.fields}>
          {[3, 2].map((count) => (
            <div key={count} className="space-y-6 rounded-xl border p-5">
              <Skeleton className="h-5 w-32" />
              {Array.from({ length: count }, (_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  async function onSubmit(values: z.infer<typeof formSchema>) {
    const params: Partial<Token> = {
      ...tokenData,
      ...values,
      expired_time: values.expired_time
        ? Math.floor(values.expired_time.getTime() / 1000)
        : -1
    };
    // Send the routing only while its section is on screen; otherwise leave it as saved.
    if (showRouting) params.provider_routing = writeProviderRouting(routing);
    else delete params.provider_routing;
    try {
      const res = await fetch(`/api/token`, {
        method: params.id ? 'PUT' : 'POST',
        body: JSON.stringify(params),
        credentials: 'include'
      });
      const { success, message, data } = await res.json();
      // console.log('data', data);
      if (success) {
        if (onCreated) onCreated(data?.key ? data : undefined);
        else router.push(listHref);
        router.refresh();
      } else {
        toast.error(message || tr('Submit failed'));
      }
    } catch {
      toast.error(tr('Submit failed'));
    }
  }

  const title = tr(tokenId === 'create' ? 'Create API key' : 'Edit API key');
  return (
    <div className={styles.layout}>
      <header className="mb-5 flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <KeyRound size={21} aria-hidden />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      </header>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)}>
          <div className={styles.fields}>
            <section className="min-w-0 rounded-xl border bg-card text-card-foreground shadow-sm">
              <h2 className="flex items-center gap-2 border-b px-4 py-4 text-base font-semibold sm:px-5">
                <SlidersHorizontal
                  size={17}
                  className="text-primary"
                  aria-hidden
                />
                {tr('Key settings')}
              </h2>
              <div className="space-y-5 p-4 sm:p-5">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{tr('Key name')}</FormLabel>
                      <FormControl>
                        <Input placeholder={tr('Enter your name')} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="remain_quota"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center justify-between gap-3">
                        <FormLabel>{tr('Spending limit')}</FormLabel>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                          {tr('Unlimited')}
                          <Switch
                            checked={Boolean(unlimitedQuota)}
                            onCheckedChange={(v) =>
                              form.setValue('unlimited_quota', v, {
                                shouldDirty: true
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="relative">
                        <FormControl>
                          <Input
                            ref={field.ref}
                            name={field.name}
                            type="number"
                            step="0.01"
                            className="pr-14 tabular-nums"
                            value={displayValue}
                            onChange={(e) => {
                              setDisplayValue(e.target.value);
                              field.onChange(
                                Math.round(
                                  (parseFloat(e.target.value) || 0) *
                                    getQuotaPerUnit()
                                )
                              );
                            }}
                            onBlur={() => {
                              field.onBlur();
                              setDisplayValue(
                                String(parseFloat(displayValue) || 0)
                              );
                            }}
                            disabled={unlimitedQuota}
                          />
                        </FormControl>
                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
                          USD
                        </span>
                      </div>
                      <FormDescription>
                        {tr(
                          'Usage is also limited by the available account balance.'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="expired_time"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{tr('Expiration date')}</FormLabel>
                      <div
                        role="group"
                        aria-label={tr('Expiration date')}
                        className="flex flex-wrap gap-1.5"
                      >
                        {[
                          { label: 'Never expires', from: null },
                          ...expiryPresets
                        ].map(({ label, from }) => {
                          const active = from
                            ? !!field.value && preset === label
                            : !field.value;
                          return (
                            <button
                              type="button"
                              key={label}
                              aria-pressed={active}
                              className={cn(
                                'min-h-9 rounded-md border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:transition-colors',
                                active
                                  ? 'border-primary/40 bg-primary/10 text-primary'
                                  : 'border-input hover:bg-muted'
                              )}
                              onClick={() => {
                                field.onChange(
                                  from ? from(new Date(), 1) : undefined
                                );
                                setPreset(label);
                              }}
                            >
                              {tr(label)}
                            </button>
                          );
                        })}
                      </div>
                      <Popover
                        open={calendarOpen}
                        onOpenChange={setCalendarOpen}
                      >
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              type="button"
                              variant="outline"
                              className="w-full justify-start gap-2 font-normal"
                            >
                              <CalendarDays
                                size={16}
                                className="text-muted-foreground"
                                aria-hidden
                              />
                              {field.value
                                ? format(field.value, 'PPp', {
                                    locale: lang === 'zh' ? zhCN : enUS
                                  })
                                : tr('Choose a custom date')}
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            locale={lang === 'zh' ? zhCN : enUS}
                            mode="single"
                            defaultMonth={field.value}
                            selected={field.value}
                            onSelect={(date) => {
                              field.onChange(date);
                              setPreset(null);
                              setCalendarOpen(false);
                            }}
                            disabled={(date) => date < new Date()}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </section>
            {showRouting && (
              <ProviderRoutingField
                value={routing}
                onChange={setRouting}
                sources={sources}
                loadFailed={sourcesFailed}
              />
            )}
          </div>
          <footer className="sticky bottom-0 z-10 mt-5 flex items-center justify-end gap-2 border-t bg-background py-3">
            <Button
              type="button"
              variant="ghost"
              disabled={form.formState.isSubmitting}
              onClick={() => (onCancel ? onCancel() : router.push(listHref))}
            >
              {tr('Cancel')}
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && (
                <Loader2
                  size={15}
                  className="mr-2 motion-safe:animate-spin"
                  aria-hidden
                />
              )}
              {form.formState.isSubmitting
                ? tr('Saving…')
                : tokenId === 'create'
                ? tr('Create API key')
                : tr('Save changes')}
            </Button>
          </footer>
        </form>
      </Form>
    </div>
  );
}
