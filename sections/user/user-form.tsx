'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserSelf } from '@/lib/types/user';
import { renderQuota } from '@/utils/render';
import { toast } from 'sonner';
import {
  ArrowLeft,
  BadgeDollarSign,
  Gift,
  Link2,
  Plus,
  Save,
  UserRound,
  Users
} from 'lucide-react';
import {
  BillingTagDiscounts,
  toBillingTagForm,
  fromBillingTagForm,
  readLegacyBillingTagForm,
  writeLegacyBillingTagForm
} from '@/lib/billing-tags';
import BillingTagDiscountsEditor from './billing-tag-discounts-editor';

function getQuotaPerUnit(): number {
  if (typeof window === 'undefined') return 500000;
  return parseFloat(localStorage.getItem('quota_per_unit') || '500000');
}

function quotaToDollars(quota: number): number {
  return quota / getQuotaPerUnit();
}

function dollarsToQuota(dollars: number): number {
  return Math.round(dollars * getQuotaPerUnit());
}

/** 后端的约定：-1 表示没有给这个账号单独设置席位，按它的等级取。 */
const SEATS_FOLLOW_TIER = -1;
const SEATS_MAX = 500;

/** 席位输入框的内容换成要提交的值；不合法时返回 null。 */
function parseSeatsInput(value: string | undefined): number | null {
  const text = (value ?? '').trim();
  if (text === '') return SEATS_FOLLOW_TIER;
  if (!/^\d{1,3}$/.test(text)) return null;
  const seats = Number(text);
  return seats <= SEATS_MAX ? seats : null;
}

const formSchema = z.object({
  username: z.string().min(1, {
    message: 'Username is required.'
  }),
  display_name: z.string().optional(),
  password: z.string().optional(),
  group: z.string().optional(),
  quota: z.number().optional(),
  github_id: z.string().optional(),
  google_id: z.string().optional(),
  email: z.string().optional(),
  billing_tag_discounts: z.record(z.string(), z.number()).optional(),
  // 团队成员席位。输入框里是文本：留空表示按等级取，否则是 0 到 500 的整数。
  sub_user_seats: z
    .string()
    .optional()
    .refine((value) => parseSeatsInput(value) !== null, {
      message: 'Enter a whole number from 0 to 500, or leave it empty.'
    })
});

type FormValues = z.infer<typeof formSchema>;

interface AdminUser extends UserSelf {
  billing_tag_discounts?: BillingTagDiscounts;
  channel_ratios?: string;
}

interface ParamsOption extends Omit<Partial<AdminUser>, 'sub_user_seats'> {
  group?: string;
  quota?: number;
  password?: string;
  github_id?: string;
  google_id?: string;
  email?: string;
  sub_user_seats?: number | string;
  /** 余额相对表单打开时的差额（额度单位）。新后端按它调整余额，旧后端不认识、只看 quota。 */
  quota_delta?: number;
}

export default function UserForm() {
  const router = useRouter();
  const { userId } = useParams();
  const isCreate = !userId || userId === 'create';

  const [isLoading, setIsLoading] = useState(true);
  const [userData, setUserData] = useState<AdminUser | null>(null);
  const [groupOptions, setGroupOptions] = useState<string[]>([]);

  const [dollarDisplay, setDollarDisplay] = useState('0');
  // 表单打开时读到的余额（额度单位）。保存时提交的是相对它的差额：按读到的余额整个覆盖的话，
  // 表单打开期间发生的充值、扣费和划拨会被盖掉。
  const [baseQuota, setBaseQuota] = useState<number | null>(null);
  // 一次带着余额改动的保存失败之后，没能重新读到当前的余额：不知道那次改动有没有生效，
  // 这时不能再按旧的差额提交。
  const [balanceUnknown, setBalanceUnknown] = useState(false);
  // 一次保存从发出到有结果之前不能再提交第二次：带着余额改动的请求不是幂等的（按差额调整），
  // 重复提交会调整两次。用 ref 是因为要在同一轮事件里同步地拦住第二次点击，state 只管按钮的样子。
  // 保存成功之后一直锁到页面跳走。
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [activeTab, setActiveTab] = useState('basic');

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      username: '',
      display_name: '',
      password: '',
      group: '',
      quota: 0,
      github_id: '',
      google_id: '',
      email: '',
      billing_tag_discounts: {},
      sub_user_seats: ''
    }
  });

  useEffect(() => {
    setIsLoading(true);

    const getUserDetail = async () => {
      if (isCreate) {
        setIsLoading(false);
        return;
      }

      try {
        const res = await fetch(`/api/user/${userId}`, {
          credentials: 'include'
        });
        const { data } = await res.json();
        setUserData(data);

        if (data) {
          const formData: FormValues = {
            username: data.username || '',
            display_name: data.display_name || '',
            password: '',
            group: data.group || '',
            quota: data.quota || 0,
            github_id: data.github_id || '',
            google_id: data.google_id || '',
            email: data.email || '',
            billing_tag_discounts:
              data.billing_tag_discounts != null
                ? toBillingTagForm(data.billing_tag_discounts)
                : readLegacyBillingTagForm(data.channel_ratios),
            // -1（按等级）和旧版本后端没有这个字段的情况都显示为空
            sub_user_seats:
              typeof data.sub_user_seats === 'number' &&
              data.sub_user_seats >= 0
                ? String(data.sub_user_seats)
                : ''
          };
          form.reset(formData, {
            keepDefaultValues: false
          });
          setDollarDisplay(quotaToDollars(data.quota || 0).toFixed(2));
          setBaseQuota(data.quota || 0);
        }
      } catch (error) {
        console.error('Error loading user:', error);
      }
    };

    const searchGroup = async () => {
      try {
        const res = await fetch(`/api/group`, {
          credentials: 'include'
        });
        const { data } = await res.json();
        setGroupOptions(data || []);
      } catch (error) {
        console.error('Error loading groups:', error);
      }
    };

    Promise.all([getUserDetail(), searchGroup()]).finally(() => {
      setIsLoading(false);
    });
  }, [userId, isCreate, form]);

  if (isLoading && !isCreate) {
    return (
      <Card className="mx-auto w-full">
        <CardHeader>
          <CardTitle className="text-left text-2xl font-bold">
            <Skeleton className="h-8 w-48" />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-8">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
          <div className="flex gap-4">
            <Skeleton className="h-10 w-24" />
            <Skeleton className="h-10 w-24" />
          </div>
        </CardContent>
      </Card>
    );
  }

  // 团队成员（后端叫子用户）：等级和渠道折扣跟随主账号，自己不能有席位。
  const ownerId = Number(userData?.parent_id) > 0 ? userData?.parent_id : 0;
  const isMember = !!ownerId;
  const discountsEditable =
    !isCreate &&
    !isMember &&
    (userData?.billing_tag_discounts != null ||
      typeof userData?.channel_ratios === 'string');
  // 席位只对主账号有意义；旧版本的后端不返回这个字段，这时不显示输入框
  // 后端认不认识 quota_delta（按差额改余额），用它返回 sub_user_seats 来识别：两者是同一个版本加的。
  const backendAdjustsByDelta = typeof userData?.sub_user_seats === 'number';
  const seatsEditable =
    !isCreate && !isMember && typeof userData?.sub_user_seats === 'number';

  const handleAdjustBalance = () => {
    const amount = parseFloat(adjustAmount);
    if (isNaN(amount) || amount === 0) {
      toast.error('Enter a valid adjustment amount.');
      return;
    }

    // 在表单里的余额（额度单位的整数）上加减，不用输入框里四舍五入到分的显示值：
    // 余额有不足一分钱的零头时，按显示值算会让实际的调整额偏差最多半分钱。
    const newQuota = (form.getValues('quota') ?? 0) + dollarsToQuota(amount);
    if (newQuota < 0) {
      toast.error('Balance cannot go below zero.');
      return;
    }

    const newDollars = quotaToDollars(newQuota);
    form.setValue('quota', newQuota);
    setDollarDisplay(newDollars.toFixed(2));
    setAdjustAmount('');
    toast.success(
      `Balance adjusted ${amount >= 0 ? '+' : ''}$${amount.toFixed(
        2
      )} → now $${newDollars.toFixed(2)}`
    );
  };

  async function onSubmit(values: FormValues) {
    if (savingRef.current) return;
    const { billing_tag_discounts: discounts, ...profileValues } = values;
    const params: ParamsOption = { ...userData, ...profileValues };
    if (!params.password) delete params.password;
    delete params.billing_tag_discounts;
    delete params.channel_ratios;
    if (
      discountsEditable &&
      discounts &&
      form.getFieldState('billing_tag_discounts').isDirty
    ) {
      if (userData?.billing_tag_discounts != null) {
        params.billing_tag_discounts = fromBillingTagForm(discounts);
      } else if (typeof userData?.channel_ratios === 'string') {
        params.channel_ratios = writeLegacyBillingTagForm(
          userData.channel_ratios,
          discounts
        );
      }
    }
    if (seatsEditable) {
      params.sub_user_seats =
        parseSeatsInput(values.sub_user_seats) ?? SEATS_FOLLOW_TIER;
    } else if (typeof userData?.sub_user_seats === 'number') {
      // 这个账号的席位不在这里改（成员账号）：读到什么带回什么，后端当作没有修改
      params.sub_user_seats = userData.sub_user_seats;
    } else {
      // 旧版本的后端没有这个字段：不提交
      delete params.sub_user_seats;
    }
    if (isCreate) {
      delete params.group;
      delete params.quota;
      delete params.github_id;
      delete params.google_id;
      delete params.email;
      delete params.sub_user_seats;
    }
    // 余额：没有改就不提交（原来是每次都把读到的余额带回去，会盖掉这期间的变化）。
    // 改了就同时提交最终值和差额：新后端按差额调整，旧后端不认识 quota_delta、照旧用 quota。
    //
    // “没有改就不提交”只对认识 quota_delta 的后端这样做，用它返回 sub_user_seats 来识别。
    // 旧版本的后端把请求里没有 quota 当成 quota 是 0：余额不会变，但会给这个用户写一条
    // “余额改成了 $0”的日志。所以对旧后端照旧把余额带回去，请求和原来完全一样。
    let quotaChanged = false;
    if (!isCreate) {
      const finalQuota = values.quota ?? 0;
      if (baseQuota === null || finalQuota === baseQuota) {
        if (backendAdjustsByDelta) delete params.quota;
        else params.quota = finalQuota;
      } else {
        quotaChanged = true;
        params.quota = finalQuota;
        params.quota_delta = finalQuota - baseQuota;
      }
    }
    if (balanceUnknown) {
      toast.error(
        'Reload this page to check the current balance before saving again.'
      );
      return;
    }
    // 三种结果：saved 保存成功；rejected 后端明确拒绝了（HTTP 200、success 为 false），
    // 这时余额没有被动过（后端把调整余额放在最后一步）；unknown 其余的情况
    // （请求出错、超时、代理报错、响应读不出来），不知道这次保存有没有生效。
    let outcome: 'saved' | 'rejected' | 'unknown' = 'unknown';
    let message = '';
    let savedQuota: unknown;
    savingRef.current = true;
    setSaving(true);
    try {
      try {
        const res = await fetch(`/api/user`, {
          method: params.id ? 'PUT' : 'POST',
          body: JSON.stringify(params),
          credentials: 'include'
        });
        const body = await res.json();
        if (res.ok && body?.success === true) {
          outcome = 'saved';
          savedQuota = body.data?.quota;
        } else if (res.ok && body?.success === false) {
          outcome = 'rejected';
          message = typeof body.message === 'string' ? body.message : '';
        }
      } catch {
        // 结果不明
      }
      if (outcome === 'saved') {
        // 新后端返回调整之后的余额：表单打开期间余额变过的话，它和输入框里的数不一样
        if (quotaChanged && typeof savedQuota === 'number') {
          toast.success(`Balance is now ${renderQuota(savedQuota)}.`);
        }
        router.push('/dashboard/user');
        router.refresh();
        return;
      }
      if (outcome === 'rejected') {
        toast.error(message || 'Save failed. Please try again.');
        return;
      }
      if (quotaChanged) await resyncBalance();
      else toast.error('Save failed. Please try again.');
    } finally {
      // 保存成功的话不解锁：页面马上要跳走，跳走之前再点一次不应该再提交。
      if (outcome !== 'saved') {
        savingRef.current = false;
        setSaving(false);
      }
    }
  }

  // 一次带着余额改动的保存结果不明：那次调整可能已经生效，也可能没有。
  // 不能原样再提交一次（生效过的话会调整两次），也不能按“最终值减去新读到的余额”重算
  // （这期间到账的钱会被当成要扣掉的差额）。所以读出当前的余额，把余额输入框重置成它，
  // 由管理员看过之后决定还要不要再调整。
  async function resyncBalance() {
    try {
      const res = await fetch(`/api/user/${userId}`, {
        credentials: 'include'
      });
      const body = await res.json();
      const current = body?.data?.quota;
      if (res.ok && body?.success === true && typeof current === 'number') {
        setBaseQuota(current);
        setUserData((user) => (user ? { ...user, quota: current } : user));
        form.setValue('quota', current);
        setDollarDisplay(quotaToDollars(current).toFixed(2));
        setAdjustAmount('');
        toast.error(
          `The save could not be confirmed. The balance field now shows the current balance (${renderQuota(
            current
          )}). Check it and apply your change again if it is still needed.`,
          { duration: 15000 }
        );
        return;
      }
    } catch {
      // 走到下面
    }
    setBalanceUnknown(true);
    toast.error(
      'The save could not be confirmed and the current balance could not be read. Reload this page before saving again.',
      { duration: 15000 }
    );
  }

  return (
    <Card className="mx-auto w-full max-w-7xl overflow-hidden border-border/70 shadow-sm">
      <CardHeader className="border-b bg-muted/20 px-4 py-5 sm:px-6 lg:px-8">
        <CardTitle className="text-left text-xl font-semibold tracking-tight sm:text-2xl">
          User Information
        </CardTitle>
        <CardDescription>
          Manage account details, balance, access tier, and channel-specific
          pricing.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <Tabs
              value={activeTab}
              onValueChange={setActiveTab}
              className="w-full"
            >
              <TabsList
                className={
                  !discountsEditable
                    ? 'm-4 grid h-11 grid-cols-1 sm:mx-6 lg:mx-8'
                    : 'm-4 grid h-11 grid-cols-2 sm:mx-6 lg:mx-8 lg:max-w-lg'
                }
              >
                <TabsTrigger value="basic">Basic info</TabsTrigger>
                {discountsEditable && (
                  <TabsTrigger value="discount">
                    Billing Tag discounts
                  </TabsTrigger>
                )}
              </TabsList>

              <TabsContent
                value="basic"
                className="m-0 space-y-8 px-4 pb-7 pt-2 sm:px-6 lg:px-8"
              >
                <section className="space-y-4">
                  <div className="flex items-center gap-2">
                    <UserRound className="h-4 w-4 text-primary" />
                    <h2 className="text-sm font-semibold">Account details</h2>
                  </div>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="username"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Username</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Enter your username"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="display_name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Display name</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Enter your display name"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="password"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Password</FormLabel>
                          <FormControl>
                            <Input
                              type="password"
                              placeholder="Enter your password"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    {!isCreate && (
                      <FormField
                        control={form.control}
                        name="group"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Group</FormLabel>
                            <Select
                              onValueChange={field.onChange}
                              value={field.value || ''}
                              disabled={isLoading || isMember}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select a group" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {groupOptions.map((group) => (
                                  <SelectItem key={group} value={group}>
                                    {group}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {isMember && (
                              <p className="text-xs text-muted-foreground">
                                Follows the owner account and cannot be changed
                                here.
                              </p>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}
                  </div>
                  {isMember && (
                    <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/[0.04] px-3.5 py-3 text-sm leading-relaxed text-muted-foreground">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Users aria-hidden="true" className="h-4 w-4" />
                      </span>
                      <p className="min-w-0">
                        Team member of{' '}
                        <Link
                          href={`/dashboard/user/${ownerId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          account #{ownerId}
                        </Link>
                        . Its pricing tier and channel discounts are those of
                        the owner account; its balance is allocated by the
                        owner.
                      </p>
                    </div>
                  )}
                  {seatsEditable && (
                    <div className="rounded-xl border border-border/80 bg-muted/20 p-4">
                      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="sub_user_seats"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="flex items-center gap-1.5">
                                <Users
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5 text-primary"
                                />
                                Team seats
                              </FormLabel>
                              <FormControl>
                                <Input
                                  inputMode="numeric"
                                  placeholder="Follows the tier"
                                  className="bg-background tabular-nums"
                                  {...field}
                                  value={field.value ?? ''}
                                />
                              </FormControl>
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                How many member accounts this user can create.
                                Leave empty to use the number set for the
                                user&apos;s tier; 0 means none.
                              </p>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>
                  )}
                </section>
                {!isCreate && (
                  <>
                    <Separator />
                    <section className="space-y-4">
                      <div className="flex items-center gap-2">
                        <BadgeDollarSign className="h-4 w-4 text-primary" />
                        <div>
                          <h2 className="text-sm font-semibold">Balance</h2>
                          <p className="text-xs text-muted-foreground">
                            Set the final balance or apply a relative
                            adjustment.
                            {backendAdjustsByDelta &&
                              ' The balance is changed by the difference, so top-ups and usage in the meantime are kept. It cannot go below zero. Other fields (the tier and top-up totals) are still saved as they were when this page loaded.'}
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="quota"
                          render={() => (
                            <FormItem>
                              <FormLabel>Balance (USD)</FormLabel>
                              <FormControl>
                                <div className="relative">
                                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                                    $
                                  </span>
                                  <Input
                                    type="number"
                                    step="0.01"
                                    placeholder="0.00"
                                    className="pl-7"
                                    value={dollarDisplay}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setDollarDisplay(val);
                                      const dollars = parseFloat(val);
                                      if (!isNaN(dollars)) {
                                        form.setValue(
                                          'quota',
                                          dollarsToQuota(dollars)
                                        );
                                      }
                                    }}
                                  />
                                </div>
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <div className="space-y-2">
                          <label className="text-sm font-medium">
                            Adjust Balance
                          </label>
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="relative flex-1">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                                $
                              </span>
                              <Input
                                type="number"
                                step="0.01"
                                placeholder="+10 or -5"
                                className="pl-7"
                                value={adjustAmount}
                                onChange={(e) =>
                                  setAdjustAmount(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAdjustBalance();
                                  }
                                }}
                              />
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handleAdjustBalance}
                              className="h-9 shrink-0"
                            >
                              <Plus className="mr-1 h-3.5 w-3.5" />
                              Apply
                            </Button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Positive to add, negative to deduct.
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-lg border bg-muted/20 p-4">
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <BadgeDollarSign className="h-4 w-4" />
                            Cumulative top-ups
                          </div>
                          <p className="mt-2 text-2xl font-semibold tabular-nums">
                            {renderQuota(userData?.topup_quota || 0)}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Real-money payments used for tier upgrades.
                          </p>
                        </div>
                        <div className="rounded-lg border bg-muted/20 p-4">
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Gift className="h-4 w-4" />
                            Cumulative bonus
                          </div>
                          <p className="mt-2 text-2xl font-semibold tabular-nums">
                            {renderQuota(userData?.gift_quota || 0)}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Registration bonuses and referral rewards.
                          </p>
                        </div>
                      </div>
                    </section>

                    <Separator />

                    <section className="space-y-4">
                      <div className="flex items-center gap-2">
                        <Link2 className="h-4 w-4 text-primary" />
                        <div>
                          <h2 className="text-sm font-semibold">
                            Linked identities
                          </h2>
                          <p className="text-xs text-muted-foreground">
                            These fields are managed by the user and cannot be
                            edited here.
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                        <FormField
                          control={form.control}
                          name="github_id"
                          disabled
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>GitHub ID</FormLabel>
                              <FormControl>
                                <Input placeholder="Read-only" {...field} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="google_id"
                          disabled
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Google ID</FormLabel>
                              <FormControl>
                                <Input placeholder="Read-only" {...field} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="email"
                          disabled
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Email</FormLabel>
                              <FormControl>
                                <Input placeholder="Read-only" {...field} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      </div>
                    </section>
                  </>
                )}
              </TabsContent>

              {discountsEditable && (
                // 成员账号按主账号的折扣计费，自己行上的折扣不起作用，不显示这个页签。
                // 折扣页签一直挂载，没选中时只是隐藏。切走就卸载的话，输入框里还没改对的内容
                // 和它对保存的拦截会一起消失，Save 会按旧值提交且没有任何提示。
                <TabsContent
                  value="discount"
                  forceMount
                  className="m-0 px-4 pb-7 pt-2 data-[state=inactive]:hidden sm:px-6 lg:px-8"
                >
                  <BillingTagDiscountsEditor
                    control={form.control}
                    // 保存被这里的无效输入拦住时切到这个页签，让用户看到是哪一行
                    onInvalidInput={() => setActiveTab('discount')}
                  />
                </TabsContent>
              )}
            </Tabs>

            <div className="sticky bottom-0 z-10 flex flex-col-reverse gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:flex-row sm:justify-end sm:px-6 lg:px-8">
              <Button
                type="button"
                variant="outline"
                onClick={() => window.history.back()}
                className="sm:min-w-28"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Go Back
              </Button>
              <Button type="submit" className="sm:min-w-28" disabled={saving}>
                <Save className="mr-2 h-4 w-4" />
                Save
              </Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
