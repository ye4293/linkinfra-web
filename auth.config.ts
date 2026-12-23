import type { NextAuthConfig } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import CredentialProvider from 'next-auth/providers/credentials';
import GithubProvider from 'next-auth/providers/github';
import GoogleProvider from 'next-auth/providers/google';
import { cookies } from 'next/headers';
import { Account, Session, User as NextAuthUser } from 'next-auth';
import { AFF_COOKIE_NAME, sanitizeAffCode } from '@/lib/aff-code';
import { resolveOAuthLoginPayload } from '@/lib/oauth-login-payload';
import { getOAuthProviderConfig } from '@/lib/oauth-provider-config';
import { toParentId } from '@/lib/team';

/**
 * 取出落地页存下的邀请码，拼成后端登录接口要的 query。
 *
 * 后端 readAffCode（controller/aff.go）从 query 参数 `aff_code` 读；
 * 这里必须用 cookie 中转，因为 signIn 回调运行在服务端的 OAuth 回调请求里，
 * 邀请链接 URL 上的 ?aff= 早已丢失。
 *
 * 只能在回调函数体内调用，绝不能提到模块顶层 —— middleware.ts 也 import
 * 这份 config 并跑在 Edge runtime，顶层调 cookies() 会炸掉整个中间件。
 *
 * 再 sanitize 一遍是因为 cookie 可以被用户手工改写，而这个值要拼进 URL。
 */
function withAffCode(endpoint: string): string {
  const store = cookies();
  const affCode = sanitizeAffCode(store.get(AFF_COOKIE_NAME)?.value);
  const url = process.env.NEXT_PUBLIC_API_BASE_URL + endpoint;
  if (!affCode) return url;

  // 读到即消费：OAuth 登录完成后用户落在 /dashboard 而不是登录页，客户端
  // 的 clearAffCode() 不会被执行，所以必须在这里清。否则这 30 分钟的 cookie
  // 会把邀请归因粘在浏览器上（共享设备下后一个注册者会被计入同一邀请人）。
  //
  // best-effort：Route Handler 里改 cookie 通常是允许的，但 next-auth 自己
  // 构造重定向响应，不保证一定生效 —— 失败也绝不能影响登录，所以吞掉异常。
  try {
    store.delete(AFF_COOKIE_NAME);
  } catch {
    // 清不掉就靠 max-age 到期，不阻断登录
  }

  return `${url}?aff_code=${encodeURIComponent(affCode)}`;
}

/**
 * 调后端登录接口时带的请求头。
 *
 * 后端的 /api/{github,google}/login 接收的是「用户已通过 OAuth 认证」这个
 * 断言，而 code 交换发生在这里（我们持有 client secret），后端无法自证
 * 断言真伪，只能验证说话的人是谁。共享密钥就是那个身份证明。
 *
 * 必须用不带 NEXT_PUBLIC_ 前缀的环境变量 —— 带前缀的会被内联进客户端
 * bundle，等于把密钥公开发布。signIn 回调是服务端代码，读得到非 public 的 env。
 */
function oauthLoginHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  const secret = process.env.OAUTH_LOGIN_SECRET;
  if (secret) {
    headers['X-OAuth-Login-Secret'] = secret;
  }
  return headers;
}

interface ExtendedAccount extends Account {
  userData?: {
    id: number;
    username: string;
    display_name: string;
    email: string;
    role: number;
    access_token: string;
    parent_id: number;
    login_proof?: string;
  };
}

// 扩展 User 类型
interface User extends NextAuthUser {
  username?: string;
  display_name?: string;
  role?: number;
  accessToken?: string;
  parentId?: number;
  pendingChallenge?: string;
}

const pendingCookie =
  process.env.NODE_ENV === 'production'
    ? '__Host-linkinfra-pending'
    : 'linkinfra-pending';

// 登录挑战只由服务端传递。signIn 返回重定向时，Auth.js 不会签发会话。
function beginMfaLogin(challenge: unknown, callbackUrl?: unknown) {
  if (
    typeof challenge !== 'string' ||
    !/^[1-9][0-9]*\.[a-f0-9]{32}$/.test(challenge)
  )
    return false;
  cookies().set(pendingCookie, challenge, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 300
  });
  const next =
    typeof callbackUrl === 'string' &&
    /^\/dashboard(?:[/?]|$)/.test(callbackUrl) &&
    !callbackUrl.includes('\\')
      ? callbackUrl
      : '/dashboard';
  return next === '/dashboard'
    ? '/sign-in/mfa'
    : '/sign-in/mfa?callbackUrl=' + encodeURIComponent(next);
}

const maxSessionAge = 12 * 60 * 60;

function validConsoleToken(token: JWT) {
  if (
    !token.consoleSession ||
    !token.accessToken ||
    typeof token.consoleLoginTime !== 'number'
  )
    return null;
  const age = Date.now() - token.consoleLoginTime;
  return age >= 0 && age < maxSessionAge * 1000 ? token : null;
}

export async function createAuthConfig(
  internal = false
): Promise<NextAuthConfig> {
  const oauth = await getOAuthProviderConfig();
  return {
    providers: [
      GithubProvider({
        clientId: oauth.githubId,
        clientSecret: oauth.githubSecret,
        checks: ['pkce', 'state'],
        // GitHub now includes the RFC 9207 `iss` parameter in OAuth callbacks.
        // @auth/core 0.39's built-in GitHub provider does not declare it, so the
        // strict callback validator rejects an otherwise valid response with
        // `unexpected "iss" response parameter value`.
        issuer: 'https://github.com/login/oauth'
      }),
      GoogleProvider({
        clientId: oauth.googleId,
        clientSecret: oauth.googleSecret,
        checks: ['pkce', 'state', 'nonce']
      }),
      CredentialProvider({
        credentials: {
          username: { label: 'Username', type: 'text', placeholder: 'jsmith' },
          password: { type: 'password' },
          mfaCode: { type: 'text' }
        },
        async authorize(credentials) {
          const { username, password, mfaCode } = credentials;
          const confirming = mfaCode !== undefined;
          const challenge = confirming
            ? cookies().get(pendingCookie)?.value
            : undefined;
          if (
            confirming &&
            (!challenge || typeof mfaCode !== 'string' || !mfaCode.trim())
          )
            return null;
          const params = confirming
            ? { challenge, code: mfaCode }
            : { username, password };
          const res = await fetch(
            process.env.NEXT_PUBLIC_API_BASE_URL +
              (confirming ? '/api/user/login/mfa' : '/api/user/login'),
            {
              method: 'POST',
              redirect: 'error',
              cache: 'no-store',
              body: JSON.stringify(params),
              headers: { 'Content-Type': 'application/json' }
            }
          );
          const userLogin = await res.json();
          if (!confirming && userLogin?.code === 'mfa_required') {
            return { id: 'pending', pendingChallenge: userLogin.challenge };
          }
          if (!userLogin?.success || !userLogin.data?.access_token) return null;
          if (cookies().get(pendingCookie)) cookies().delete(pendingCookie);
          return {
            id: userLogin.data.id,
            username: userLogin.data.username,
            display_name: userLogin.data.display_name,
            email: userLogin.data.email,
            role: userLogin.data.role,
            accessToken: userLogin.data.access_token,
            loginProof: userLogin.login_proof,
            recoveryProof: confirming ? userLogin.recovery_proof : undefined,
            // 所属主账号的 id，主账号自己是 0。成员账号（子用户）据此隐藏充值和团队管理的入口。
            parentId: toParentId(userLogin.data.parent_id)
          };
        }
      })
    ],
    session: {
      // 使用JWT来管理会话
      strategy: 'jwt',
      maxAge: maxSessionAge
    },
    jwt: {
      maxAge: maxSessionAge
    },
    callbacks: {
      async signIn({ user, account, profile, credentials }) {
        if (account?.provider === 'credentials' && user.id === 'pending') {
          return beginMfaLogin(
            (user as User).pendingChallenge,
            credentials?.callbackUrl
          );
        }
        // 处理 GitHub 登录成功后的回调
        if (account?.provider === 'github') {
          // 不能把 user 原样发出去当身份：user.id 是 next-auth 每次登录随机生成
          // 的，GitHub 的账号 ID 在 account.providerAccountId 里。请求体的组装
          // 见 lib/oauth-login-payload.ts。
          const params = await resolveOAuthLoginPayload({
            user,
            account,
            profile
          });
          const res = await fetch(withAffCode('/api/github/login'), {
            method: 'POST',
            redirect: 'error',
            cache: 'no-store',
            body: JSON.stringify(params),
            headers: oauthLoginHeaders()
          });

          const userInfo = await res.json();
          if (userInfo?.code === 'mfa_required')
            return beginMfaLogin(userInfo.challenge);
          if (!userInfo?.success || !userInfo.data?.access_token) return false;

          if (cookies().get(pendingCookie)) cookies().delete(pendingCookie);
          (account as ExtendedAccount).userData = {
            ...userInfo.data,
            login_proof: userInfo.login_proof
          };

          return true; // 返回 true 以允许登录
        }
        if (account?.provider === 'google') {
          // 理由同上面的 GitHub 分支
          const params = await resolveOAuthLoginPayload({
            user,
            account,
            profile
          });
          const res = await fetch(withAffCode('/api/google/login'), {
            method: 'POST',
            redirect: 'error',
            cache: 'no-store',
            body: JSON.stringify(params),
            headers: oauthLoginHeaders()
          });

          const userInfo = await res.json();
          if (userInfo?.code === 'mfa_required')
            return beginMfaLogin(userInfo.challenge);
          if (!userInfo?.success || !userInfo.data?.access_token) return false;

          // 返回从后端 API 获取的用户数据
          if (cookies().get(pendingCookie)) cookies().delete(pendingCookie);
          (account as ExtendedAccount).userData = {
            ...userInfo.data,
            login_proof: userInfo.login_proof
          };

          return true;
        }

        return true; // 其他提供者的默认行为
      },
      async redirect({ url, baseUrl }) {
        try {
          const target = new URL(url, baseUrl);
          if (target.origin === new URL(baseUrl).origin) return target.href;
        } catch {
          return baseUrl;
        }
        return baseUrl;
      },
      async jwt({ token, user, account }) {
        if (user) {
          token.consoleLoginTime = Date.now();
          token.consoleSession = crypto.randomUUID();
          token.recoveryProof =
            account?.provider === 'credentials'
              ? user.recoveryProof
              : undefined;
          token.loginProof =
            account?.provider === 'credentials'
              ? (user as User).loginProof
              : (account as ExtendedAccount)?.userData?.login_proof;
          token.id = String(
            (account as ExtendedAccount)?.userData?.id || user.id
          );
          token.username = String(
            (user as User).username ||
              (account as ExtendedAccount)?.userData?.username ||
              ''
          );
          token.name = user.name;
          token.display_name = String(
            (user as User).display_name ||
              (account as ExtendedAccount)?.userData?.display_name ||
              ''
          );
          token.email = String(
            user.email || (account as ExtendedAccount)?.userData?.email || ''
          );
          token.role =
            (user as User).role || (account as ExtendedAccount)?.userData?.role;
          token.accessToken =
            (user as User).accessToken ||
            (account as ExtendedAccount)?.userData?.access_token; // 添加访问令牌
          // 只在登录时写入：归属在创建成员时确定，之后不会变。
          // 席位数会变，不放进会话，运行时读 /api/user/self（lib/account-profile.ts）。
          token.parentId = toParentId(
            (user as User).parentId ??
              (account as ExtendedAccount)?.userData?.parent_id
          );
        }
        return validConsoleToken(token);
      },
      async session({ session, token }) {
        const sess: Session = {
          expires: session.expires,
          user: { image: session.user.image }
        };
        sess.user.id = String(token.id);
        sess.user.username = String(token.username);
        sess.user.name = String(token.name || token.display_name);
        sess.user.email = String(token.email);
        sess.user.role = token.role as number;
        if (internal) {
          sess.user.accessToken = token.accessToken as string;
          sess.user.consoleSession = token.consoleSession as string;
          sess.user.loginProof = token.loginProof as string | undefined;
          sess.user.recoveryProof = token.recoveryProof as string | undefined;
        }
        // 这个字段上线之前签发的会话里没有它，读出来是 0（按主账号处理）；
        // 这些会话要靠运行时读到的个人资料来识别成员账号。
        sess.user.parentId = toParentId(token.parentId);
        return sess;
      }
    },
    pages: {
      signIn: '/sign-in'
    },
    debug: false,
    logger: {
      error(error) {
        // 服务端仅记录异常类型，避免输出请求与令牌。
        // eslint-disable-next-line no-console
        console.error('Authentication error:', error.name);
      },
      warn(code) {
        // eslint-disable-next-line no-console
        console.warn('Authentication warning:', code);
      },
      debug() {}
    }
  } satisfies NextAuthConfig;
}

// Middleware runs in the Edge runtime and only needs authorization callbacks;
// provider credentials are loaded lazily by auth.ts on the server.
const authConfig = {
  providers: [],
  session: { strategy: 'jwt', maxAge: maxSessionAge },
  callbacks: {
    jwt({ token }) {
      return validConsoleToken(token);
    }
  },
  pages: { signIn: '/sign-in' }
} satisfies NextAuthConfig;

export default authConfig;
