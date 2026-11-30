'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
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
  memberDisplayNameError,
  memberPasswordError
} from '@/lib/team';
import { updateMember } from '../api';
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
      <DialogContent className="sm:max-w-[420px]">
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{tr('Edit member')}</DialogTitle>
            <DialogDescription>
              {tr('The username {name} cannot be changed.', {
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
              <Alert variant="destructive">
                <AlertDescription>{tr(failure)}</AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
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
      <DialogContent className="sm:max-w-[460px]">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle>{tr('Password updated')}</DialogTitle>
              <DialogDescription>
                {tr(
                  'The console sessions {name} had open no longer work; they need to sign in with the new password. Their API keys keep working.',
                  { name: member.username }
                )}
              </DialogDescription>
            </DialogHeader>
            <SignInDetails username={member.username} password={password} />
            <DialogFooter>
              <Button type="button" onClick={onClose}>
                {tr('Done')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <DialogHeader>
              <DialogTitle>{tr('Reset password')}</DialogTitle>
              <DialogDescription>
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
                <Alert variant="destructive">
                  <AlertDescription>{tr(failure)}</AlertDescription>
                </Alert>
              )}
            </div>
            <DialogFooter>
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
