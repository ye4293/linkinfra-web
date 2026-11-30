'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useSession } from 'next-auth/react';
import { useTeamNavHint } from '@/components/providers/team-nav-hint';
import { accountProfileStore } from '@/lib/account-profile';
import {
  TEAM_NAV_COOKIE,
  canManageTeam,
  formatTeamNavHint,
  isMemberAccount,
  parseTeamNavHint,
  showTeamEntry
} from '@/lib/team';

/** 团队页在创建成员等操作之后调用，让侧栏的团队入口跟上最新的席位和成员数。 */
export function refreshAccountProfile() {
  const { userKey } = accountProfileStore.getSnapshot();
  if (userKey) void accountProfileStore.load(userKey, true);
}

/**
 * 当前账号是不是成员账号（子用户）、能不能管理团队。
 *
 * 成员账号的判断有两个来源：登录时写进会话的 parentId，和运行时读到的个人资料。
 * 团队入口只看个人资料（席位数和成员数会变，不在会话里）；资料读回来之前先按上一次
 * 记下的提示显示，这样整页刷新时菜单不会先少一项、再跳出来。
 */
export function useAccountAccess() {
  const { data: session, status } = useSession();
  const snapshot = useSyncExternalStore(
    accountProfileStore.subscribe,
    accountProfileStore.getSnapshot,
    accountProfileStore.getServerSnapshot
  );
  const userKey =
    status === 'authenticated' && session?.user?.id
      ? String(session.user.id)
      : '';

  useEffect(() => {
    if (!userKey) return;
    const reload = () => {
      void accountProfileStore.load(userKey);
    };
    reload();
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [userKey]);

  // 存储里的资料属于别的账号时（刚换了账号，新的还没读回来）不用它
  const profile = snapshot.userKey === userKey ? snapshot.profile : null;
  const sessionParentId = session?.user?.parentId;
  const hint = parseTeamNavHint(useTeamNavHint(), userKey);
  const manages = canManageTeam(sessionParentId, profile);

  // 资料读到之后把结果记进 cookie，下一次服务端渲染时就知道要不要显示团队入口。
  // 同一个页面上有好几个组件在用这个 hook，内容没变时不重复写。
  const loaded = profile !== null;
  useEffect(() => {
    if (!loaded || !userKey) return;
    const value = `${TEAM_NAV_COOKIE}=${formatTeamNavHint(userKey, manages)}`;
    if (document.cookie.split('; ').includes(value)) return;
    document.cookie = `${value}; Path=/; Max-Age=2592000; SameSite=Lax${
      window.location.protocol === 'https:' ? '; Secure' : ''
    }`;
  }, [loaded, userKey, manages]);

  return {
    role: session?.user?.role,
    isMember: isMemberAccount(sessionParentId, profile),
    canManageTeam: showTeamEntry(sessionParentId, profile, hint),
    /** 个人资料是否已经读到。 */
    profileLoaded: loaded
  };
}
