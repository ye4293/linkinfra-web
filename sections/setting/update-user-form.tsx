'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import { useLocale } from '@/components/providers/locale-provider';
import { useText } from '@/components/locale-text';
import { signOut } from 'next-auth/react';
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
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import {
  ActionVerification,
  useActionVerification,
  LogoutEverywhere,
  SecuritySettingsLink
} from '@/components/mfa-gate';
import { SystemTokenCard } from '@/sections/profile/system-token-card';

const formSchema = z
  .object({
    username: z.string().min(1, {
      message: 'Username is required.'
    }),
    display_name: z.string().optional(),
    password: z.string().optional(),
    // 改密码时后端要求带上当前密码（防止拿到登录凭据的人直接改掉密码）。
    original_password: z.string().optional(),
    github_id: z.string().optional(),
    google_id: z.string().optional(),
    email: z.string().optional()
  })
  .refine((values) => !values.password || !!values.original_password, {
    message: 'Enter your current password to set a new one.',
    path: ['original_password']
  });

export default function UpdateUserForm() {
  const router = useRouter();

  const zh = useLocale().lang === 'zh';
  const tr = useText();
  const [loadFailed, setLoadFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const formElement = React.useRef<HTMLFormElement>(null);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      username: '',
      display_name: '',
      password: '',
      original_password: '',
      github_id: '',
      google_id: '',
      email: ''
    }
  });

  const changingPassword = Boolean(form.watch('password'));
  const verification = useActionVerification(changingPassword);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch('/api/user/self', {
          cache: 'no-store',
          signal: controller.signal
        });
        const { data, success } = await response.json();
        if (!response.ok || !success || !data) {
          if (response.status === 401)
            await signOut({ callbackUrl: '/sign-in' });
          if (!controller.signal.aborted) setLoadFailed(true);
          return;
        }
        if (controller.signal.aborted) return;
        form.reset({
          username: data.username || '',
          display_name: data.display_name || '',
          password: '',
          original_password: '',
          github_id: data.github_id || '',
          google_id: data.google_id || '',
          email: data.email || ''
        });
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [form]);
  if (loadFailed)
    return (
      <div className="mx-auto max-w-4xl space-y-3 p-6">
        <p role="alert">
          {zh ? '无法读取个人资料。' : 'Unable to load your profile.'}
        </p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          {zh ? '重试' : 'Retry'}
        </Button>
      </div>
    );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
        <Card className="rounded-xl border bg-card">
          <CardHeader className="pb-3">
            <div className="flex items-start gap-3">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <div className="flex-1">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="mt-2 h-4 w-64" />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Skeleton className="h-9 w-full" />
            <div className="mt-2 flex gap-2">
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-8 w-24" />
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl border bg-card">
          <CardHeader className="pb-4">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="mt-2 h-4 w-48" />
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="grid gap-6 border-t pt-6 sm:grid-cols-2">
              <div className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  async function onSubmit(values: z.infer<typeof formSchema>) {
    const params = {
      username: values.username,
      display_name: values.display_name,
      password: values.password,
      original_password: values.original_password
    };
    if (!params.password) {
      delete params.password;
      delete params.original_password;
    }
    if (params.password) {
      if (!formElement.current || !verification.factor) return;
      try {
        await verification.verify(formElement.current);
      } catch (error) {
        toast.error(
          error instanceof Error ? tr(error.message) : tr('Request failed.')
        );
        return;
      }
    }
    try {
      const res = await fetch('/api/user/self', {
        headers: { 'Content-Type': 'application/json' },
        method: 'PUT',
        body: JSON.stringify(params),
        credentials: 'include'
      });
      const { success, message, error } = await res.json();
      if (success) {
        if (params.password) {
          await signOut({ callbackUrl: '/sign-in' });
          return;
        }
        router.push('/dashboard/profile');
        router.refresh();
        toast.success(zh ? '个人资料已保存。' : 'Profile updated.');
      } else {
        if (error?.code === 'mfa_required') verification.refresh();
        toast.error(tr(error?.message || message || 'Request failed.'));
      }
    } catch {
      toast.error(tr('Request failed.'));
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <SecuritySettingsLink />
      <Card className="rounded-xl border bg-card">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-semibold">
            {zh ? '个人资料' : 'Profile'}
          </CardTitle>
          <CardDescription className="text-sm text-muted-foreground">
            {zh
              ? '修改登录信息和显示名称，留空新密码可保留当前密码。'
              : 'Manage your sign-in details and display name.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form
              ref={formElement}
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-6"
            >
              <div className="grid gap-6 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="username"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{zh ? '用户名' : 'Username'}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={
                            zh ? '请输入用户名' : 'Enter your username'
                          }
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
                      <FormLabel>{zh ? '显示名称' : 'Display name'}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={
                            zh ? '请输入显示名称' : 'Enter your display name'
                          }
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{zh ? '新密码' : 'New password'}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        placeholder={
                          zh
                            ? '不修改请留空'
                            : 'Leave blank to keep current password'
                        }
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {changingPassword ? (
                <FormField
                  control={form.control}
                  name="original_password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {zh ? '当前密码' : 'Current password'}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          autoComplete="current-password"
                          placeholder={
                            zh
                              ? '修改前请先确认当前密码'
                              : 'Required to change your password'
                          }
                          {...field}
                        />
                      </FormControl>
                      <p className="text-sm text-muted-foreground">
                        {zh
                          ? '仅通过 GitHub 或 Google 登录且未设密码，请联系支持人员核实身份。'
                          : 'If you signed up with GitHub or Google and have never set a password, contact support to verify your identity.'}
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}
              {changingPassword && <ActionVerification status={verification} />}
              <div className="grid gap-6 border-t pt-6 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="github_id"
                  disabled
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>GitHub ID</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={zh ? '未绑定' : 'Not linked'}
                          className="bg-muted/50"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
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
                        <Input
                          placeholder={zh ? '未绑定' : 'Not linked'}
                          className="bg-muted/50"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  disabled
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>{zh ? '邮箱' : 'Email'}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={zh ? '未绑定' : 'Not linked'}
                          className="bg-muted/50"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className="flex flex-col-reverse gap-3 border-t pt-6 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => window.history.back()}
                >
                  {zh ? '取消' : 'Cancel'}
                </Button>
                <Button
                  type="submit"
                  disabled={
                    form.formState.isSubmitting ||
                    (changingPassword && !verification.factor)
                  }
                >
                  {zh ? '保存修改' : 'Save changes'}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
      <SystemTokenCard />
      <LogoutEverywhere />
    </div>
  );
}
