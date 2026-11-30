'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_QUOTA_PER_UNIT,
  TeamMember,
  parseQuotaPerUnit
} from '@/lib/team';
import { listAllMembers } from './api';

/** 美元与额度单位的换算比例。首次渲染用默认值，挂载后读本地的设置，避免水合不一致。 */
export function useQuotaPerUnit(): number {
  const [quotaPerUnit, setQuotaPerUnit] = useState(DEFAULT_QUOTA_PER_UNIT);
  useEffect(() => {
    setQuotaPerUnit(
      parseQuotaPerUnit(window.localStorage.getItem('quota_per_unit'))
    );
  }, []);
  return quotaPerUnit;
}

export interface TeamMembersState {
  members: TeamMember[];
  loading: boolean;
  /** 读取失败时的提示；403（成员账号访问）时 forbidden 为 true。 */
  error: string | null;
  forbidden: boolean;
}

/** 全部成员，给用量和流水页面的成员筛选用。 */
export function useTeamMembers(): TeamMembersState {
  const [state, setState] = useState<TeamMembersState>({
    members: [],
    loading: true,
    error: null,
    forbidden: false
  });

  const load = useCallback(async () => {
    const result = await listAllMembers();
    if (result.ok) {
      setState({
        members: result.data,
        loading: false,
        error: null,
        forbidden: false
      });
    } else {
      setState({
        members: [],
        loading: false,
        error: result.message,
        forbidden: result.status === 403
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return state;
}

/** 成员在下拉框里显示的名字：有显示名时带上。 */
export function memberLabel(member: {
  username: string;
  display_name?: string;
}): string {
  const displayName = member.display_name?.trim();
  return displayName && displayName !== member.username
    ? `${member.username} (${displayName})`
    : member.username;
}
