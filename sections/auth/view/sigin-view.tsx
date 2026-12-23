'use client';

import Link from 'next/link';
import { useLocale } from '@/components/providers/locale-provider';
import UserAuthForm from '../user-auth-form';

export default function SignInViewPage() {
  const zh = useLocale().lang === 'zh';
  const link = 'underline underline-offset-4 hover:text-foreground';
  return (
    <>
      <UserAuthForm />
      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        {zh ? '继续即表示你同意' : 'By continuing, you agree to our '}
        <Link href="/terms" className={link}>
          {zh ? '《服务条款》' : 'Terms of Service'}
        </Link>
        {zh ? '和' : ' and '}
        <Link href="/privacy" className={link}>
          {zh ? '《隐私政策》' : 'Privacy Policy'}
        </Link>
        {zh ? '。' : '.'}
      </p>
    </>
  );
}
