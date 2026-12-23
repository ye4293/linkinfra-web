'use client';
import { useLocale } from '@/components/providers/locale-provider';
import { useText } from '@/components/locale-text';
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
import { zodResolver } from '@hookform/resolvers/zod';
import { signIn, useSession } from 'next-auth/react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import GithubSignInButton from './github-auth-button';
import GoogleSignInButton from './google-auth-button';
import { toast } from 'sonner';
import { useTurnstile } from './use-turnstile';
import {
  AFF_URL_PARAM,
  clearAffCode,
  persistAffCode,
  readAffCodeCookie,
  sanitizeAffCode
} from '@/lib/aff-code';

/**
 * 邮箱注册提交给后端的字段。
 *
 * 后端 controller/user.go 的 Register 读的是 body 里的 `aff_code`（不看 query），
 * 漏掉这个字段会让接口照样返回成功，但 users.inviter_id 是 0 —— 邀请人
 * 既拿不到注册奖励，也拿不到后续所有充值的返现。
 *
 * 除 aff_code 外全部可选，是为了与 formSchema 保持一致：那份 schema 按
 * isRegister / isResetPassword 动态生成，字段推断出来就是 string | undefined。
 * 不在这里用 ?? '' 兜成空串，是为了不改变发给后端的 JSON —— undefined 会被
 * JSON.stringify 省略 key，空串则会真的传过去，两者在后端的校验路径不同。
 */
interface RegisterParams {
  username?: string;
  email?: string;
  password?: string;
  password2?: string;
  verification_code?: string;
  aff_code?: string;
}

export default function UserAuthForm() {
  const { status } = useSession();
  const zh = useLocale().lang === 'zh';
  const tr = useText();
  const router = useRouter();

  const searchParams = useSearchParams();
  const next = searchParams.get('callbackUrl');
  const callbackUrl =
    next?.startsWith('/dashboard') && !next.includes('\\')
      ? next
      : '/dashboard';
  const affCodeFromUrl = sanitizeAffCode(searchParams.get(AFF_URL_PARAM));
  const [loading, setLoading] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [isResetPassword, setIsResetPassword] = useState(false);
  const [codeSending, setCodeSending] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const [resetSent, setResetSent] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [authenticator, setAuthenticator] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const challenge = useTurnstile(isRegister || (isResetPassword && !resetSent));

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace(callbackUrl ?? '/dashboard');
    }
  }, [status, router, callbackUrl]);

  // 邀请链接落地（/sign-in?aff=XXXX）时把邀请码存进 cookie。
  //
  // 这一步只为 OAuth 服务：next-auth 接管了跳转，signIn 回调在服务端的
  // /api/auth/callback/{provider} 里执行，那时 URL 上的 ?aff= 已经没了。
  // 邮箱注册不依赖 cookie，直接从 URL 取（见 onSubmit）。
  //
  // 放在这一层是因为本组件同时承载三种注册入口 —— 邮箱表单，以及
  // 下方渲染的 GithubSignInButton / GoogleSignInButton。
  useEffect(() => {
    if (affCodeFromUrl) {
      persistAffCode(affCodeFromUrl);
    }
  }, [affCodeFromUrl]);

  const defaultValues = {
    username: '',
    password: '',
    confirmPassword: '',
    email: '',
    verificationCode: ''
  };

  const formSchema = useMemo(
    () =>
      z
        .object({
          username: isResetPassword
            ? z.string().optional()
            : z
                .string({
                  required_error: tr('Username is required'),
                  invalid_type_error: tr('Username is required')
                })
                .min(1, tr('Username is required')),

          email:
            isResetPassword || isRegister
              ? z
                  .string({
                    required_error: tr('Email is required'),
                    invalid_type_error: tr('Email is required')
                  })
                  .email(tr('Invalid email format'))
              : z.string().optional(),

          verificationCode: isRegister
            ? z.string({
                required_error: tr('Verification code is required'),
                invalid_type_error: tr('Verification code is required')
              })
            : z.string().optional(),

          password: isResetPassword
            ? z.string().optional()
            : z
                .string({
                  required_error: tr('Password is required'),
                  invalid_type_error: tr('Password is required')
                })
                .min(1, tr('Password is required'))
                .refine(
                  (password) =>
                    !password ||
                    (password.length >= 8 && password.length <= 20),
                  tr('Password must be between 8 and 20 characters')
                ),

          confirmPassword: isRegister
            ? z
                .string({
                  required_error: tr('Confirm password is required'),
                  invalid_type_error: tr('Confirm password is required')
                })
                .min(1, tr('Confirm password is required'))
                .refine(
                  (password) =>
                    !password ||
                    (password.length >= 8 && password.length <= 20),
                  tr('Password must be between 8 and 20 characters')
                )
            : z.string().optional()
        })
        .refine(
          (data) => {
            if (isRegister) {
              return data.password === data.confirmPassword;
            }
            return true;
          },
          {
            message: tr('Passwords do not match'),
            path: ['confirmPassword']
          }
        ),
    [isRegister, isResetPassword, tr]
  );

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues
  });

  const handleUserRegister = async (params: RegisterParams) => {
    const res = await fetch(`/api/user/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...challenge.consume() },
      body: JSON.stringify(params),
      credentials: 'include'
    });
    const { success, message } = await res.json();

    // 原实现不看返回值，注册失败也照样往下调 signIn —— 用户看到的是一次
    // 静默失败的登录，而不是"注册失败"的原因。
    if (!success) {
      toast.error(message || 'Registration failed');
      return;
    }

    // 邀请码已经兑现，立刻清掉 cookie。留着的话这 30 分钟的 cookie 会把
    // 邀请归因粘在浏览器上：共享设备下，后一个人直接访问 /sign-in 注册
    // 也会被计入同一个邀请人。
    clearAffCode();

    await signIn('credentials', {
      username: params.username,
      password: params.password,
      callbackUrl: callbackUrl ?? '/dashboard'
    });
  };

  const handleSendVerificationCode = async () => {
    const email = form.getValues('email');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error(tr('Please enter a valid email address'));
      return;
    }

    try {
      setCodeSending(true);
      const params = new URLSearchParams({ email });
      const res = await fetch(`/api/verification?${params}`, {
        method: 'GET',
        cache: 'no-store',
        headers: challenge.consume(),
        credentials: 'include'
      });

      const { success, message } = await res.json();

      if (!success) {
        throw new Error(message || 'Failed to send verification code');
        return;
      }

      toast.success(tr('Verification code sent successfully'));

      // Start countdown timer (60 seconds)
      setCountdown(60);
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to send verification code'
      );
    } finally {
      setCodeSending(false);
    }
  };

  const handleResetPassword = async () => {
    if (resetBusy) return;
    setResetBusy(true);
    try {
      const email = form.getValues('email')?.trim();
      const res = await fetch(
        resetSent ? '/api/user/reset' : '/api/reset_password',
        {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/json',
            ...challenge.consume()
          },
          body: JSON.stringify(
            resetSent
              ? {
                  email,
                  token: resetToken.trim(),
                  password: newPassword,
                  code: authenticator
                }
              : { email }
          )
        }
      );
      const result = await res.json();
      if (!result.success)
        throw new Error(
          result.error?.message || result.message || 'Unable to reset password.'
        );
      if (resetSent) {
        toast.success(tr('Password updated. Sign in again.'));
        toggleMode();
      } else {
        setResetSent(true);
        toast.success(tr('If eligible, you will receive a code by email.'));
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? tr(error.message) : 'Unable to reset password.'
      );
    } finally {
      setResetBusy(false);
    }
  };

  const onSubmit = async (data: z.infer<typeof formSchema>) => {
    if (!challenge.ready || loading) return;
    setLoading(true);
    try {
      if (isResetPassword) {
        await handleResetPassword();
      } else if (isRegister) {
        // 邀请码取值：URL 参数优先、cookie 兜底。cookie 这一层覆盖的是
        // 「带 aff 落地后又发生过导航、URL 参数被抹掉」的情况。
        // （后端只从 query 读，不再有 session 通道。）
        const affCode = affCodeFromUrl || readAffCodeCookie();
        const params: RegisterParams = {
          username: data.username,
          email: data.email,
          password: data.password,
          password2: data.confirmPassword,
          verification_code: data.verificationCode
        };
        if (affCode) {
          params.aff_code = affCode;
        }
        await handleUserRegister(params);
      } else {
        await signIn('credentials', {
          username: data.username,
          password: data.password,
          callbackUrl: callbackUrl ?? '/dashboard'
        });
      }
    } catch {
      toast.error(
        zh ? '请求失败，请稍后再试。' : 'Request failed. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const toggleMode = () => {
    setIsRegister(false);
    setIsResetPassword(!isResetPassword);
    setResetSent(false);
    setResetToken('');
    setNewPassword('');
    setAuthenticator('');
    form.reset(); // 清空表单
  };

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">
        {isResetPassword
          ? zh
            ? '重设密码'
            : 'Reset password'
          : isRegister
          ? zh
            ? '创建账号'
            : 'Create account'
          : zh
          ? '登录控制台'
          : 'Sign in'}
      </h1>
      {searchParams.get('error') && !isRegister && !isResetPassword && (
        <p
          role="alert"
          className="rounded-lg bg-destructive/5 p-3 text-sm text-destructive"
        >
          {zh
            ? '登录失败，请检查登录信息并重试。'
            : 'Sign-in failed. Check your credentials and try again.'}
        </p>
      )}
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="w-full space-y-4 [&_input]:h-11"
        >
          {!isResetPassword ? (
            <>
              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      {isRegister
                        ? zh
                          ? '用户名'
                          : 'Username'
                        : zh
                        ? '用户名或邮箱'
                        : 'Username or email'}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        autoComplete="username"
                        placeholder={
                          isRegister
                            ? zh
                              ? '请输入用户名'
                              : 'Enter your username'
                            : zh
                            ? '请输入用户名或邮箱'
                            : 'Enter your username or email'
                        }
                        disabled={loading}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {isRegister && (
                <>
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{zh ? '邮箱' : 'Email'}</FormLabel>
                        <div className="flex gap-2">
                          <FormControl>
                            <Input
                              type="email"
                              autoComplete="email"
                              placeholder={
                                zh ? '请输入邮箱' : 'Enter your email'
                              }
                              disabled={loading}
                              {...field}
                            />
                          </FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handleSendVerificationCode}
                            disabled={
                              loading ||
                              codeSending ||
                              countdown > 0 ||
                              !challenge.ready
                            }
                          >
                            {countdown > 0
                              ? `${countdown}s`
                              : zh
                              ? '发送验证码'
                              : 'Get code'}
                          </Button>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="verificationCode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {zh ? '邮箱验证码' : 'Verification code'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="text"
                            placeholder={
                              zh
                                ? '请输入邮箱验证码'
                                : 'Enter verification code'
                            }
                            disabled={loading}
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              )}

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{zh ? '密码' : 'Password'}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        autoComplete={
                          isRegister ? 'new-password' : 'current-password'
                        }
                        placeholder={zh ? '请输入密码' : 'Enter your password'}
                        disabled={loading}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {isRegister && (
                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {zh ? '确认密码' : 'Confirm password'}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          autoComplete="new-password"
                          placeholder={
                            zh ? '请再次输入密码' : 'Repeat your password'
                          }
                          disabled={loading}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </>
          ) : (
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{zh ? '邮箱' : 'Email'}</FormLabel>
                  <FormControl>
                    <Input
                      type="email"
                      autoComplete="email"
                      placeholder={
                        zh ? '请输入注册邮箱' : 'Enter your registered email'
                      }
                      disabled={loading}
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          {isResetPassword && !resetSent && (
            <p className="text-sm text-muted-foreground">
              {zh
                ? '我们会向邮箱发送重置码。已开启两步验证的账号还需输入动态码。'
                : 'We’ll email you a reset code. If you enabled two-factor authentication, you’ll also need your authenticator.'}
            </p>
          )}
          {isResetPassword && resetSent && (
            <div className="space-y-3">
              <label className="block text-sm">
                {zh
                  ? '邮箱重置码（10 分钟内有效）'
                  : 'Email reset code (valid for 10 minutes)'}
                <Input
                  required
                  value={resetToken}
                  autoComplete="one-time-code"
                  onChange={(event) => setResetToken(event.target.value)}
                />
              </label>
              <label className="block text-sm">
                {zh
                  ? '新密码（8 至 20 个字符）'
                  : 'New password (8–20 characters)'}
                <Input
                  required
                  type="password"
                  minLength={8}
                  maxLength={20}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </label>
              <label className="block text-sm">
                {zh
                  ? '动态码（仅已开启两步验证时填写）'
                  : 'Authenticator code (only if enabled)'}
                <Input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={authenticator}
                  onChange={(event) => setAuthenticator(event.target.value)}
                />
              </label>
              <Button
                type="button"
                variant="link"
                className="p-0"
                onClick={() => setResetSent(false)}
              >
                {zh ? '重新获取验证码' : 'Request a new code'}
              </Button>
            </div>
          )}
          <div className="flex items-center justify-between text-sm">
            {!isResetPassword ? (
              <>
                <Button
                  type="button"
                  variant="link"
                  className="p-0"
                  onClick={() => setIsRegister(!isRegister)}
                >
                  {isRegister
                    ? zh
                      ? '已有账号？登录'
                      : 'Sign in'
                    : zh
                    ? '注册账号'
                    : 'Sign up'}
                </Button>
                <Button
                  type="button"
                  variant="link"
                  className="p-0"
                  onClick={toggleMode}
                >
                  {zh ? '忘记密码？' : 'Forgot your password?'}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="link"
                className="p-0"
                onClick={toggleMode}
              >
                {zh ? '返回登录' : 'Back to sign in'}
              </Button>
            )}
          </div>

          {challenge.widget}
          <Button
            disabled={loading || resetBusy || !challenge.ready}
            className="h-11 w-full"
            type="submit"
          >
            {isResetPassword
              ? resetSent
                ? zh
                  ? '设置新密码'
                  : 'Set new password'
                : zh
                ? '发送重置邮件'
                : 'Send password reset email'
              : isRegister
              ? zh
                ? '注册'
                : 'Sign up'
              : zh
              ? '登录'
              : 'Sign in'}
          </Button>
        </form>
      </Form>
      {!isResetPassword && (
        <>
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-3 text-muted-foreground">
                {zh ? '其他登录方式' : 'Or continue with'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 [&_button]:h-10">
            <GithubSignInButton />
            <GoogleSignInButton />
          </div>
        </>
      )}
    </>
  );
}
