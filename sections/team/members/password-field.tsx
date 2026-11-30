'use client';

import { useState } from 'react';
import { Check, Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { generateMemberPassword } from '@/lib/team';

/** 密码输入框：可以显示或隐藏，可以生成一个随机密码。 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  error,
  disabled
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  disabled?: boolean;
}) {
  const tr = useText();
  const [visible, setVisible] = useState(false);

  const generate = () => {
    onChange(
      generateMemberPassword((buffer) => window.crypto.getRandomValues(buffer))
    );
    // 生成的密码要让主账号看得到，才能交给成员
    setVisible(true);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label} <span className="text-destructive">*</span>
      </Label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            id={id}
            // 不写成 "password"：浏览器会把主账号自己保存的密码填进来
            name="member-password"
            type={visible ? 'text' : 'password'}
            autoComplete="new-password"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="pr-9 font-mono"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setVisible((current) => !current)}
            className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 p-0"
            aria-label={tr(visible ? 'Hide password' : 'Show password')}
          >
            {visible ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </Button>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={generate}
          disabled={disabled}
          className="shrink-0 gap-2"
        >
          <RefreshCw className="h-4 w-4" />
          {tr('Generate')}
        </Button>
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {tr(error)}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {tr('8 to 20 characters.')}
        </p>
      )}
    </div>
  );
}

/**
 * 创建成员或重置密码之后显示的登录信息。密码只在这里出现一次：
 * 后端只保存哈希，之后谁也看不到原文。
 */
export function SignInDetails({
  username,
  password
}: {
  username: string;
  password: string;
}) {
  const tr = useText();
  const [copied, setCopied] = useState(false);
  const signInUrl =
    typeof window === 'undefined'
      ? '/sign-in'
      : `${window.location.origin}/sign-in`;

  const copy = async () => {
    const text = [
      `${tr('Sign-in page')}: ${signInUrl}`,
      `${tr('Username')}: ${username}`,
      `${tr('Password')}: ${password}`
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(tr('Sign-in details copied.'));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(tr('Copy failed. Select the text and copy it manually.'));
    }
  };

  return (
    <div className="space-y-3">
      <dl className="space-y-2 rounded-md border bg-muted/40 p-4 text-sm">
        {[
          [tr('Sign-in page'), signInUrl],
          [tr('Username'), username],
          [tr('Password'), password]
        ].map(([name, value]) => (
          <div key={name} className="flex flex-wrap gap-x-3 gap-y-1">
            <dt className="w-24 shrink-0 text-muted-foreground">{name}</dt>
            <dd className="min-w-0 select-all break-all font-mono">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {tr(
          'Copy the password now. It is not stored in readable form and cannot be shown again; you can reset it at any time.'
        )}
      </p>
      <Button type="button" variant="outline" onClick={copy} className="gap-2">
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {tr('Copy sign-in details')}
      </Button>
    </div>
  );
}
