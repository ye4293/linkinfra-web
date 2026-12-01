// 团队页面调用的接口。都经过本站的代理（app/api/sub-user/），
// 结果统一成 { ok, data } 或 { ok: false, message, status }，调用方不用再区分失败的几种样子。

import {
  ApiResult,
  TeamMember,
  TeamSummary,
  TeamTransfer,
  readApiResult
} from '@/lib/team';

/**
 * 失败的几种样子之分：
 *   - 后端明确拒绝（HTTP 200 且 success 为 false，或者 4xx）：这一次没有生效，可以改了再提交；
 *   - 状态码是 5xx：前端的代理在后端连不上、或者后端返回非 2xx 时都会给 5xx，所以可能已经生效了；
 *   - 0：请求没有发出去，或者响应没有回来，同样可能已经生效。
 * 后两种标成 uncertain（见 lib/team.ts 的 isUncertainStatus）：划拨这类操作不是幂等的，
 * 照“请重试”再点一次可能做两次。
 */
async function call<T>(
  path: string,
  init?: RequestInit
): Promise<ApiResult<T>> {
  try {
    const response = await fetch(path, {
      credentials: 'include',
      cache: 'no-store',
      ...init
    });
    return readApiResult<T>(
      response.status,
      await response.json().catch(() => null)
    );
  } catch {
    // 请求没有发出去，或者响应没有回来
    return readApiResult<T>(0, null);
  }
}

function send<T>(method: 'POST' | 'PUT', path: string, body: unknown) {
  return call<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

function query(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '')
      search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export interface MemberPage {
  list: TeamMember[];
  total: number;
  currentPage: number;
  pageSize: number;
  summary: TeamSummary;
}

/** 成员列表每页最多 100 条（后端的上限）。 */
export const MEMBER_PAGE_MAX = 100;

export function listMembers(params: {
  page: number;
  pageSize: number;
  keyword?: string;
  status?: string;
}) {
  return call<MemberPage>(
    '/api/sub-user' +
      query({
        page: params.page,
        pagesize: params.pageSize,
        keyword: params.keyword,
        status: params.status
      })
  );
}

/**
 * 取全部成员（给筛选用的下拉框）。席位上限是 500，按每页 100 条取；
 * 多取几页是为了席位被调低之后成员数仍然超过上限的情况。
 */
export async function listAllMembers(): Promise<ApiResult<TeamMember[]>> {
  const members: TeamMember[] = [];
  for (let page = 1; page <= 10; page++) {
    const result = await listMembers({ page, pageSize: MEMBER_PAGE_MAX });
    if (!result.ok) return result;
    const list = result.data?.list ?? [];
    members.push(...list);
    if (list.length < MEMBER_PAGE_MAX || members.length >= result.data.total)
      break;
  }
  return { ok: true, data: members };
}

export function createMember(body: {
  username: string;
  password: string;
  display_name: string;
  /** 创建时同时划拨的额度（额度单位）；0 表示不划拨。 */
  quota: number;
}) {
  return send<TeamMember>('POST', '/api/sub-user', body);
}

/** 没有传的项不改。重置密码会让这个成员已登录的控制台会话失效，API key 不受影响。 */
export function updateMember(body: {
  id: number;
  display_name?: string;
  password?: string;
}) {
  return send<TeamMember>('PUT', '/api/sub-user', body);
}

export function setMemberEnabled(id: number, enabled: boolean) {
  return send<TeamMember>('POST', '/api/sub-user/manage', {
    id,
    action: enabled ? 'enable' : 'disable'
  });
}

export interface MemberRemoval {
  /** 删除之前的成员：用户名和余额都是删除之前的。 */
  member: TeamMember;
  /** 主账号在删除之后的余额。 */
  owner_quota: number;
  /** 随删除归到主账号的额度：正数是收回的余额，负数是替它补上的欠款。 */
  returned: number;
}

/**
 * 删除成员。行不会从库里删掉（日志和流水还要靠它），但登录信息会清掉：
 * 它的登录、控制台和 API key 立即失效，余额回到主账号，席位空出，不能恢复。
 */
export function removeMember(id: number) {
  return send<MemberRemoval>('POST', '/api/sub-user/manage', {
    id,
    action: 'delete'
  });
}

export interface QuotaMoveResult {
  member: TeamMember;
  /** 主账号在这次操作之后的余额。 */
  owner_quota: number;
  /** 这次实际搬动的额度。 */
  quota: number;
}

export function moveMemberQuota(body: {
  id: number;
  action: 'allocate' | 'reclaim';
  /** 额度单位的整数。 */
  quota: number;
  /** 只用于收回：收回这个成员当前的全部余额，忽略 quota。 */
  all?: boolean;
}) {
  return send<QuotaMoveResult>('POST', '/api/sub-user/quota', body);
}

export interface TransferPage {
  list: TeamTransfer[];
  total: number;
  currentPage: number;
  pageSize: number;
}

export function listTransfers(params: {
  page: number;
  pageSize: number;
  memberId?: string;
  type?: string;
  startTimestamp?: string;
  endTimestamp?: string;
}) {
  return call<TransferPage>(
    '/api/sub-user/transfers' +
      query({
        page: params.page,
        pagesize: params.pageSize,
        user_id: params.memberId,
        type: params.type,
        start_timestamp: params.startTimestamp,
        end_timestamp: params.endTimestamp
      })
  );
}

/** 同样筛选条件下成员的消耗合计（只算消费日志）。 */
export function memberSpend(params: Record<string, string | undefined | null>) {
  return call<{ quota: number }>('/api/sub-user/logs/stat' + query(params));
}

/** 主账号自己的余额（额度单位）。 */
export async function ownBalance(): Promise<ApiResult<number>> {
  const result = await call<{ quota?: number }>('/api/user/self');
  if (!result.ok) return result;
  return { ok: true, data: Number(result.data?.quota) || 0 };
}
