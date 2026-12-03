'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CircleCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useText } from '@/components/locale-text';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  TeamMember,
  formatQuota,
  memberDisplayNameError,
  memberPasswordError
} from '@/lib/team';
import { MemberRemoval, removeMember, updateMember } from '../api';
import { PasswordField, SignInDetails } from './password-field';

interface Props {
  /** 为 null 时弹窗关闭。 */
  member: TeamMember | null;
  onClose: () => void;
  onSaved: () => void;
}

/** 修改成员的显示名。用户名创建后不能改。 */
export function EditMemberDialog({ member, onClose, onSaved }: Props) {
  const tr = useText();
  const [displayName, setDisplayName] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const memberId = member?.id;
  const currentName = member?.display_name ?? '';
  useEffect(() => {
    setDisplayName(currentName);
    setSaving(false);
    setFailure(null);
  }, [memberId, currentName]);

  if (!member) return null;
  // 后端不接受把显示名改成空的（新建时留空会用用户名，修改时没有这个兜底）
  const error =
    displayName.trim() === ''
      ? 'Display name cannot be empty.'
      : memberDisplayNameError(displayName);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (error) return;
    setSaving(true);
    setFailure(null);
    const result = await updateMember({
      id: member.id,
      display_name: displayName.trim()
    });
    setSaving(false);
    if (!result.ok) {
      setFailure(result.message);
      return;
    }
    toast.success(tr('Display name updated.'));
    onSaved();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl p-5 sm:max-w-[420px] sm:p-6">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{tr('Edit member')}</DialogTitle>
            <DialogDescription className="leading-relaxed">
              {tr('Change the display name of {name}.', {
                name: member.username
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-member-display-name">
                {tr('Display name')}
              </Label>
              <Input
                id="edit-member-display-name"
                autoComplete="off"
                autoFocus
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                disabled={saving}
                aria-invalid={error ? true : undefined}
              />
              <p
                className={
                  error
                    ? 'text-xs text-destructive'
                    : 'text-xs text-muted-foreground'
                }
              >
                {tr(error ?? 'Up to 20 characters.')}
              </p>
            </div>
            {failure && (
              <Alert variant="destructive" className="rounded-xl">
                <AlertDescription>{tr(failure)}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              {tr('Cancel')}
            </Button>
            <Button type="submit" disabled={saving || !!error}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tr('Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 重置成员的密码。后端同时换掉这个成员的 access token：
 * 它已经登录的控制台会话随之失效，API key 不受影响。
 */
export function ResetPasswordDialog({ member, onClose, onSaved }: Props) {
  const tr = useText();
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const memberId = member?.id;
  useEffect(() => {
    setPassword('');
    setSubmitted(false);
    setSaving(false);
    setFailure(null);
    setDone(false);
  }, [memberId]);

  if (!member) return null;
  const error = memberPasswordError(password);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    setFailure(null);
    if (error) return;
    setSaving(true);
    const result = await updateMember({ id: member.id, password });
    setSaving(false);
    if (!result.ok) {
      setFailure(result.message);
      return;
    }
    setDone(true);
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl p-5 sm:max-w-[460px] sm:p-6">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <CircleCheck
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                />
                {tr('Password updated')}
              </DialogTitle>
              <DialogDescription className="leading-relaxed">
                {tr(
                  'The console sessions {name} had open no longer work; they need to sign in with the new password. Their API keys keep working.',
                  { name: member.username }
                )}
              </DialogDescription>
            </DialogHeader>
            <SignInDetails username={member.username} password={password} />
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                className="w-full sm:w-auto"
                onClick={onClose}
              >
                {tr('Done')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <DialogHeader>
              <DialogTitle>{tr('Reset password')}</DialogTitle>
              <DialogDescription className="leading-relaxed">
                {tr(
                  'Set a new password for {name}. Their current console sessions stop working right away; their API keys keep working.',
                  { name: member.username }
                )}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <PasswordField
                id="reset-member-password"
                label={tr('New password')}
                value={password}
                onChange={setPassword}
                error={submitted ? error : null}
                disabled={saving}
              />
              {failure && (
                <Alert variant="destructive" className="rounded-xl">
                  <AlertDescription>{tr(failure)}</AlertDescription>
                </Alert>
              )}
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={saving}
              >
                {tr('Cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {tr('Reset password')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * 删除成员前的确认。删除不能恢复，所以把会发生什么逐条写出来，确认按钮上写的是动作本身。
 */
export function RemoveMemberDialog({
  member,
  onClose,
  quotaPerUnit,
  onRemoved
}: {
  /** 为 null 时弹窗关闭。 */
  member: TeamMember | null;
  onClose: () => void;
  quotaPerUnit: number;
  onRemoved: (result: MemberRemoval) => void;
}) {
  const tr = useText();
  const [removing, setRemoving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const memberId = member?.id;
  useEffect(() => {
    setRemoving(false);
    setFailure(null);
  }, [memberId]);

  if (!member) return null;

  const confirm = async () => {
    setRemoving(true);
    setFailure(null);
    const result = await removeMember(member.id);
    setRemoving(false);
    if (!result.ok) {
      setFailure(result.message);
      return;
    }
    // 提示里的金额是后端实际搬动的，不是打开弹窗时看到的余额
    const { returned } = result.data;
    const values = {
      name: member.username,
      amount: formatQuota(Math.abs(returned), quotaPerUnit)
    };
    toast.success(
      tr(
        returned > 0
          ? '{name} removed. {amount} returned to your balance.'
          : returned < 0
          ? '{name} removed. {amount} was charged to your balance for their overdraft.'
          : '{name} removed.',
        values
      )
    );
    onRemoved(result.data);
    onClose();
  };

  const balance = formatQuota(Math.abs(member.quota), quotaPerUnit);
  return (
    <Dialog open onOpenChange={(next) => !next && !removing && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl p-5 sm:max-w-[460px] sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <AlertTriangle aria-hidden="true" className="h-4 w-4" />
            </span>
            <span className="truncate">
              {tr('Remove {name}?', { name: member.username })}
            </span>
          </DialogTitle>
          <DialogDescription>{tr('This cannot be undone.')}</DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-destructive/25 bg-destructive/[0.04] px-4 py-3.5">
          <ul className="list-disc space-y-2 pl-4 text-sm leading-relaxed text-muted-foreground">
            <li>
              {tr(
                'Their sign-in, console access and API keys stop working immediately.'
              )}
            </li>
            {member.quota > 0 && (
              <li className="font-medium text-emerald-700 dark:text-emerald-300">
                {tr('Their remaining balance ({amount}) returns to you.', {
                  amount: balance
                })}
              </li>
            )}
            {member.quota < 0 && (
              <li className="font-medium text-destructive">
                {tr('Their overdraft ({amount}) is charged to your balance.', {
                  amount: balance
                })}
              </li>
            )}
            <li>
              {tr('Their usage and balance history stay available to you.')}
            </li>
            <li>
              {tr('The seat becomes free and the username can be used again.')}
            </li>
          </ul>
        </div>

        {failure && (
          <Alert variant="destructive" className="rounded-xl">
            <AlertDescription>{tr(failure)}</AlertDescription>
          </Alert>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={removing}
          >
            {tr('Cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void confirm()}
            disabled={removing}
          >
            {removing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {tr('Remove member')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
