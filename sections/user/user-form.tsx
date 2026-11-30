'use client';

import React, { useEffect, useState } from 'react';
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
  UserRound
} from 'lucide-react';
import {
  parseChannelRatios,
  serializeChannelRatios
} from '@/lib/channel-ratios';
import ChannelRatiosEditor from './channel-ratios-editor';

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
  channel_ratios: z.record(z.string(), z.number()).optional(),
  // 团队成员席位。输入框里是文本：留空表示按等级取，否则是 0 到 500 的整数。
  sub_user_seats: z
    .string()
    .optional()
    .refine((value) => parseSeatsInput(value) !== null, {
      message: 'Enter a whole number from 0 to 500, or leave it empty.'
    })
});

type FormValues = z.infer<typeof formSchema>;

interface ParamsOption extends Omit<Partial<UserSelf>, 'sub_user_seats'> {
  group?: string;
  quota?: number;
  password?: string;
  github_id?: string;
  google_id?: string;
  email?: string;
  channel_ratios?: string;
  sub_user_seats?: number | string;
}

export default function UserForm() {
  const router = useRouter();
  const { userId } = useParams();
  const isCreate = !userId || userId === 'create';

  const [isLoading, setIsLoading] = useState(true);
  const [userData, setUserData] = useState<UserSelf | null>(null);
  const [groupOptions, setGroupOptions] = useState<string[]>([]);

  const [dollarDisplay, setDollarDisplay] = useState('0');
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
      channel_ratios: {},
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
            channel_ratios: parseChannelRatios(data.channel_ratios),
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
  // 席位只对主账号有意义；旧版本的后端不返回这个字段，这时不显示输入框
  const seatsEditable =
    !isCreate && !isMember && typeof userData?.sub_user_seats === 'number';

  const handleAdjustBalance = () => {
    const amount = parseFloat(adjustAmount);
    if (isNaN(amount) || amount === 0) {
      toast.error('Enter a valid adjustment amount.');
      return;
    }

    const currentDollars = parseFloat(dollarDisplay) || 0;
    const newDollars = currentDollars + amount;
    if (newDollars < 0) {
      toast.error('Balance cannot go below zero.');
      return;
    }

    const newQuota = dollarsToQuota(newDollars);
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
    const params: ParamsOption = {
      ...userData,
      ...values,
      channel_ratios: serializeChannelRatios(values.channel_ratios)
    };
    if (!params.password) delete params.password;
    if (isMember) {
      // 成员账号按主账号的折扣计费，这里没有折扣页签。自己行上如果留着折扣
      // （只可能来自回滚到旧版本的那段时间），原样带回：后端按字符串比较是否改动，
      // 解析后重新序列化的结果（key 的顺序、空白）会被当成一次修改而拒绝整个保存。
      if (typeof userData?.channel_ratios === 'string')
        params.channel_ratios = userData.channel_ratios;
      else delete params.channel_ratios;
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
      delete params.channel_ratios;
      delete params.sub_user_seats;
    }
    const res = await fetch(`/api/user`, {
      method: params.id ? 'PUT' : 'POST',
      body: JSON.stringify(params),
      credentials: 'include'
    });
    const { success, message } = await res.json();
    if (success) {
      router.push('/dashboard/user');
      router.refresh();
    } else {
      toast.error(message);
    }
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
                  isCreate || isMember
                    ? 'm-4 grid h-11 grid-cols-1 sm:mx-6 lg:mx-8'
                    : 'm-4 grid h-11 grid-cols-2 sm:mx-6 lg:mx-8 lg:max-w-lg'
                }
              >
                <TabsTrigger value="basic">Basic info</TabsTrigger>
                {!isCreate && !isMember && (
                  <TabsTrigger value="discount">
                    Additional discount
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
                    <p className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                      Team member of{' '}
                      <Link
                        href={`/dashboard/user/${ownerId}`}
                        className="font-medium text-primary hover:underline"
                      >
                        account #{ownerId}
                      </Link>
                      . Its pricing tier and channel discounts are those of the
                      owner account; its balance is allocated by the owner.
                    </p>
                  )}
                  {seatsEditable && (
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="sub_user_seats"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Team seats</FormLabel>
                            <FormControl>
                              <Input
                                inputMode="numeric"
                                placeholder="Follows the tier"
                                {...field}
                                value={field.value ?? ''}
                              />
                            </FormControl>
                            <p className="text-xs text-muted-foreground">
                              How many member accounts this user can create.
                              Leave empty to use the number set for the
                              user&apos;s tier; 0 means none.
                            </p>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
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

              {!isCreate && !isMember && (
                // 成员账号按主账号的折扣计费，自己行上的折扣不起作用，不显示这个页签。
                // 折扣页签一直挂载，没选中时只是隐藏。切走就卸载的话，输入框里还没改对的内容
                // 和它对保存的拦截会一起消失，Save 会按旧值提交且没有任何提示。
                <TabsContent
                  value="discount"
                  forceMount
                  className="m-0 px-4 pb-7 pt-2 data-[state=inactive]:hidden sm:px-6 lg:px-8"
                >
                  <ChannelRatiosEditor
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
              <Button type="submit" className="sm:min-w-28">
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
