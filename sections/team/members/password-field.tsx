'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  RefreshCw
} from 'lucide-react';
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
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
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
            className="absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 p-0 text-muted-foreground hover:text-foreground"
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
          className="shrink-0 gap-1.5 px-3"
        >
          <RefreshCw className="h-3.5 w-3.5" />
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
      <dl className="divide-y divide-border/60 rounded-xl border border-border/80 bg-muted/35 px-3.5 py-1 text-sm">
        {[
          [tr('Sign-in page'), signInUrl],
          [tr('Username'), username],
          [tr('Password'), password]
        ].map(([name, value]) => (
          <div
            key={name}
            className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-baseline sm:gap-3"
          >
            <dt className="w-24 shrink-0 text-xs font-medium text-muted-foreground">
              {name}
            </dt>
            <dd className="min-w-0 select-all break-all font-mono text-xs text-foreground sm:text-sm">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
        <AlertTriangle
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
        />
        <p>
          {tr(
            'Copy the password now. It is not stored in readable form and cannot be shown again; you can reset it at any time.'
          )}
        </p>
      </div>

      <Button
        type="button"
        variant="outline"
        onClick={copy}
        className="w-full gap-2 sm:w-auto"
      >
        {copied ? (
          <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
        {tr('Copy sign-in details')}
      </Button>
    </div>
  );
}
