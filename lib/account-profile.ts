// 当前登录账号里与团队有关的资料：是不是成员账号、有没有席位、名下有没有成员。
//
// 侧栏和几个入口要靠它决定显示什么。会话里只有登录时写入的 parentId，席位数会变
// （升级、管理员调整），所以运行时再读一次 /api/user/self。
// 写法与 lib/system-config.ts 相同：一个可订阅的存储，组件用 useSyncExternalStore 读。

import { AccountProfileFields, readApiResult } from './team';

export interface AccountProfileSnapshot {
  /** 这份资料属于哪个账号（会话里的用户 id）。换了账号之后旧的资料不能再用。 */
  userKey: string;
  /** 还没读到、读取失败时是 null。 */
  profile: AccountProfileFields | null;
}

const initial: AccountProfileSnapshot = { userKey: '', profile: null };

const numberOrUndefined = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export function createAccountProfileStore(
  fetcher: typeof fetch = (...args) => fetch(...args),
  now: () => number = () => Date.now()
) {
  let snapshot = initial;
  let expiresAt = 0;
  let pending: { userKey: string; promise: Promise<void> } | null = null;
  const listeners = new Set<() => void>();
  const update = (value: AccountProfileSnapshot) => {
    snapshot = value;
    listeners.forEach((listener) => listener());
  };

  const load = (userKey: string, force = false): Promise<void> => {
    if (!userKey) return Promise.resolve();
    if (snapshot.userKey !== userKey) {
      // 换了账号：上一个账号的资料立刻作废，不等新的读回来。
      // 资料清空之后下面的缓存判断不成立（有资料才算缓存有效），一定会重新读。
      update({ userKey, profile: null });
    }
    if (pending && pending.userKey === userKey)
      return force
        ? pending.promise.then(() => load(userKey, true))
        : pending.promise;
    if (!force && snapshot.profile && expiresAt > now())
      return Promise.resolve();

    const request: { userKey: string; promise: Promise<void> } = {
      userKey,
      promise: Promise.resolve()
        .then(async () => {
          const response = await fetcher('/api/user/self', {
            cache: 'no-store'
          });
          const result = readApiResult<Record<string, unknown>>(
            response.status,
            await response.json().catch(() => null)
          );
          if (!result.ok || !result.data || typeof result.data !== 'object')
            throw new Error('profile unavailable');
          // 读回来的时候账号已经换了：丢弃。
          if (snapshot.userKey !== userKey) return;
          expiresAt = now() + 60000;
          update({
            userKey,
            profile: {
              parent_id: numberOrUndefined(result.data.parent_id),
              sub_user_seat_limit: numberOrUndefined(
                result.data.sub_user_seat_limit
              ),
              sub_user_seats_used: numberOrUndefined(
                result.data.sub_user_seats_used
              )
            }
          });
        })
        .catch(() => {
          // 读取失败不缓存，下一次调用重试。已经读到的资料先留着用：
          // 一次网络抖动不应该让团队入口从侧栏里消失。
          if (snapshot.userKey === userKey) expiresAt = 0;
        })
        .finally(() => {
          if (pending === request) pending = null;
        })
    };
    pending = request;
    return request.promise;
  };

  return {
    getSnapshot: () => snapshot,
    getServerSnapshot: () => initial,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load
  };
}

export const accountProfileStore = createAccountProfileStore();
