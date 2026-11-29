/**
 * OAuth 登录时发给后端 POST /api/{google,github}/login 的请求体。
 *
 * 后端凭请求体里的账号 ID 认人，所以这里只有一件事要紧：发过去的必须是
 * provider 的账号 ID（next-auth 的 `account.providerAccountId`：谷歌是 OIDC 的
 * `sub`，GitHub 是数字 ID）。
 *
 * 不能用 `user.id`。没有配置数据库适配器时，next-auth 把 `user.id` 设成
 * `crypto.randomUUID()`，每次登录都不同（@auth/core 的
 * lib/actions/callback/oauth/callback.js）。2026-11-29 之前这里把 `user` 对象
 * 原样发给后端，后端把 `user.id` 当成账号 ID，于是同一个人每登录一次就多出
 * 一个新账号。
 *
 * 字段：
 *   - `provider_account_id`：provider 的账号 ID。新后端只认它。
 *   - `email_verified`：provider 是否确认 `email` 已验证。后端用它决定能不能
 *     把登录的人和 2026-11-29 之前建的旧账号对上（旧账号里存的是随机 ID，
 *     只能靠邮箱找回）。拿不准时必须是 false。
 *   - `id`、`name`、`email`、`image`：`user` 对象的原样内容。
 *
 * `id` 仍然是随机的 `user.id`，这是故意保留的：还没有升级的后端只认 `id`，
 * 如果把账号 ID 放进 `id`，旧后端会建一个新号并把账号 ID 绑在它上面，等后端
 * 升级之后按账号 ID 查到的就是这个新号，原账号再也找不回来。保留原值时旧
 * 后端的行为和以前完全一样，前后端谁先上线都可以。等所有后端实例都认识
 * `provider_account_id` 之后，`id` 可以不再发送。
 */
export interface OAuthLoginPayload {
  provider_account_id: string;
  email_verified: boolean;
  [key: string]: unknown;
}

interface OAuthUser {
  id?: string | null;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

interface OAuthAccount {
  provider?: string;
  providerAccountId?: string | null;
  access_token?: string | null;
}

type FetchLike = (
  input: string,
  init?: Record<string, unknown>
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

const GITHUB_EMAILS_URL = 'https://api.github.com/user/emails?per_page=100';
const GITHUB_EMAILS_TIMEOUT_MS = 5000;

function sameEmail(a: unknown, b: unknown): boolean {
  return (
    typeof a === 'string' &&
    typeof b === 'string' &&
    a.trim() !== '' &&
    a.trim().toLowerCase() === b.trim().toLowerCase()
  );
}

/** 组装请求体。`user` 的内容原样保留，见文件开头的说明。 */
export function buildOAuthLoginPayload(
  user: OAuthUser,
  account: OAuthAccount | null | undefined,
  emailVerified: boolean
): OAuthLoginPayload {
  const providerAccountId = account?.providerAccountId;
  return {
    ...user,
    provider_account_id:
      typeof providerAccountId === 'string' ? providerAccountId : '',
    email_verified: emailVerified === true
  };
}

/**
 * 谷歌是否确认 `email` 已验证。
 *
 * `profile` 是 ID token 的 claims，`email_verified` 说的是 claims 里的 `email`，
 * 所以还要核对它和要发给后端的 `email` 是同一个地址。
 */
export function isGoogleEmailVerified(
  profile: unknown,
  email: string | null | undefined
): boolean {
  if (!profile || typeof profile !== 'object') return false;
  const claims = profile as { email?: unknown; email_verified?: unknown };
  return claims.email_verified === true && sameEmail(claims.email, email);
}

/**
 * GitHub 是否确认 `email` 已验证。
 *
 * GitHub 的用户资料里没有这个信息，要用这次登录拿到的 access token 再查一次
 * 邮箱列表（登录申请的 scope 里有 user:email）。请求失败、超时或返回的内容
 * 看不懂时一律当作没有验证：后端在这种情况下会拒绝把登录的人和旧账号对上，
 * 用户重新登录一次即可。
 */
export async function isGitHubEmailVerified(
  accessToken: string | null | undefined,
  email: string | null | undefined,
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<boolean> {
  if (!accessToken || !email) return false;
  try {
    const res = await fetchImpl(GITHUB_EMAILS_URL, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'authjs'
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(GITHUB_EMAILS_TIMEOUT_MS)
    });
    if (!res.ok) return false;
    const emails = await res.json();
    if (!Array.isArray(emails)) return false;
    return emails.some(
      (entry) =>
        !!entry &&
        typeof entry === 'object' &&
        (entry as { verified?: unknown }).verified === true &&
        sameEmail((entry as { email?: unknown }).email, email)
    );
  } catch {
    return false;
  }
}

/**
 * signIn 回调里用的入口：按 provider 判断邮箱是否已验证，再组装请求体。
 * 不认识的 provider 一律当作没有验证。
 */
export async function resolveOAuthLoginPayload(
  params: {
    user: OAuthUser;
    account: OAuthAccount | null | undefined;
    profile?: unknown;
  },
  fetchImpl?: FetchLike
): Promise<OAuthLoginPayload> {
  const { user, account, profile } = params;
  let emailVerified = false;
  if (account?.provider === 'google') {
    emailVerified = isGoogleEmailVerified(profile, user.email);
  } else if (account?.provider === 'github') {
    emailVerified = await isGitHubEmailVerified(
      account.access_token,
      user.email,
      fetchImpl
    );
  }
  return buildOAuthLoginPayload(user, account, emailVerified);
}
