'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import { getSession, useSession } from 'next-auth/react';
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
import { UserSelf } from '@/lib/types/user';
import { toast } from 'sonner';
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

interface ParamsOption extends Partial<UserSelf> {
  password?: string;
  original_password?: string;
  github_id?: string;
  google_id?: string;
  email?: string;
}

export default function UpdateUserForm() {
  const router = useRouter();
  const { update: updateSession } = useSession();

  const [session, setSession] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [userData, setUserData] = useState<Object | null>(null);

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

  useEffect(() => {
    const initSession = async () => {
      setIsLoading(true);
      const userSession = await getSession();
      setSession(userSession);
    };
    initSession();
  }, []);

  useEffect(() => {
    if (!session) return;

    const getUserDetail = async () => {
      if (!session?.user?.id) {
        setIsLoading(false);
        return;
      }

      try {
        const userApi = [10, 100].includes(Number(session.user.role))
          ? `/api/user/${session.user.id}`
          : `/api/user/self`;
        const res = await fetch(userApi, {
          credentials: 'include'
        });
        const { data } = await res.json();
        setUserData(data);

        if (data) {
          const formData = {
            username: data.username || '',
            display_name: data.display_name || '',
            password: '',
            original_password: '',
            github_id: data.github_id || '',
            google_id: data.google_id || '',
            email: data.email || ''
          };
          form.reset(formData, {
            keepDefaultValues: false
          });
        }
      } catch (error) {
        console.error('Error loading user:', error);
      } finally {
        setIsLoading(false);
      }
    };

    getUserDetail();
  }, [session, form]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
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
    const params: ParamsOption = {
      ...userData,
      ...values
    };
    if (!params.password) {
      delete params.password;
      delete params.original_password;
    }
    const res = await fetch(`/api/user/self`, {
      method: 'PUT',
      body: JSON.stringify(params),
      credentials: 'include'
    });
    const { success, message, data } = await res.json();
    if (success) {
      // 改密码后后端会换掉 access token，旧的立即失效；用返回的新 token 更新登录状态。
      if (data?.access_token) {
        await updateSession({ accessToken: data.access_token });
      }
      form.setValue('password', '');
      form.setValue('original_password', '');
      router.push('/dashboard/setting');
      router.refresh();
      toast.success('Updated.');
    } else {
      toast.error(message);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <SystemTokenCard />
      <Card className="rounded-xl border bg-card">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-semibold">Profile</CardTitle>
          <CardDescription className="text-sm text-muted-foreground">
            Manage your account information and login credentials.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <div className="grid gap-6 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="username"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Username</FormLabel>
                      <FormControl>
                        <Input placeholder="Enter your username" {...field} />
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
              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>New password</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        placeholder="Leave blank to keep current password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {form.watch('password') ? (
                <FormField
                  control={form.control}
                  name="original_password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Current password</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          autoComplete="current-password"
                          placeholder="Required to change your password"
                          {...field}
                        />
                      </FormControl>
                      <p className="text-sm text-muted-foreground">
                        Signed up with GitHub or Google and never set a
                        password? Use &quot;Forgot password&quot; on the sign-in
                        page instead.
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}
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
                          placeholder="Not linked"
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
                          placeholder="Not linked"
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
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Not linked"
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
                  Cancel
                </Button>
                <Button type="submit">Save changes</Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
