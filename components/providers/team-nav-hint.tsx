'use client';

import { createContext, useContext } from 'react';

// 服务端渲染时读到的团队入口提示（cookie 的原始内容），见 lib/team.ts 的 TEAM_NAV_COOKIE。
// 放在上下文里而不是模块级的变量里：服务端的模块是所有请求共用的，
// 存在那里会把一个用户的提示带给下一个用户。
const TeamNavHintContext = createContext<string | null>(null);

export function TeamNavHintProvider({
  hint,
  children
}: {
  hint: string | null;
  children: React.ReactNode;
}) {
  return (
    <TeamNavHintContext.Provider value={hint}>
      {children}
    </TeamNavHintContext.Provider>
  );
}

/** 没有包在 TeamNavHintProvider 里的页面（控制台之外）读到的是 null。 */
export function useTeamNavHint(): string | null {
  return useContext(TeamNavHintContext);
}
