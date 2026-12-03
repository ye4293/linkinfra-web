// 团队（主账号与成员账号）用到的纯函数：菜单过滤、金额换算、表单校验、接口结果的归一化。
// 不引用 React 和浏览器 API，scripts/test-team.cjs 直接转译后在 node 里测。
//
// 后端的叫法是“主用户 / 子用户”（users.parent_id），界面上叫“团队 / 成员”。
// 接口的约定见后端仓库 docs/plans/2026-11-30-sub-user-management.md。

export const USER_STATUS_ENABLED = 1;
export const USER_STATUS_DISABLED = 2;

/** GET /api/sub-user/ 列表里的一行。 */
export interface TeamMember {
  id: number;
  username: string;
  display_name: string;
  email: string;
  status: number;
  /** 余额，额度单位（不是美元）。 */
  quota: number;
  used_quota: number;
  request_count: number;
}

export interface TeamSummary {
  /** 当前生效的席位数。 */
  seat_limit: number;
  /** 已用席位：没有删除的成员数，禁用的也算。 */
  seats_used: number;
  /** 成员余额合计，额度单位。 */
  quota_total: number;
}

export const EMPTY_TEAM_SUMMARY: TeamSummary = {
  seat_limit: 0,
  seats_used: 0,
  quota_total: 0
};

/** GET /api/sub-user/transfers 里的一行。quota 总是正数，方向由 type 决定。 */
export interface TeamTransfer {
  id: number;
  parent_id: number;
  sub_user_id: number;
  /** 写流水时成员的用户名；成员删除后用户名会变，这里是当时的。 */
  username: string;
  type: number;
  quota: number;
  operator_id: number;
  remark: string;
  created_at: number;
}

/** 流水类型，取值与后端 model/sub_user_transfer.go 一致。 */
export const TRANSFER_ALLOCATE = 1;
export const TRANSFER_RECLAIM = 2;
export const TRANSFER_RECLAIM_DELETED = 3;
export const TRANSFER_SETTLE_DEBT = 4;
export const TRANSFER_REFUND_CLAWBACK = 5;

export type TransferTone =
  | 'allocate'
  | 'reclaim'
  | 'returned'
  | 'overdraft'
  | 'clawback'
  | 'neutral';

export interface TransferTypeInfo {
  /** 英文文案，同时是 locales/interface-zh.json 里的 key。 */
  label: string;
  description: string;
  /**
   * 这笔流水对主账号余额的影响：out 是主账号的钱出去了，in 是回到主账号，
   * none 是成员的余额减少了但钱没有回到主账号（退款扣回）。
   */
  direction: 'out' | 'in' | 'none';
  tone: TransferTone;
}

const TRANSFER_TYPE_INFO: Record<number, TransferTypeInfo> = {
  [TRANSFER_ALLOCATE]: {
    label: 'Allocated',
    description: 'Moved from your balance to the member.',
    direction: 'out',
    tone: 'allocate'
  },
  [TRANSFER_RECLAIM]: {
    label: 'Reclaimed',
    description: 'Moved from the member back to your balance.',
    direction: 'in',
    tone: 'reclaim'
  },
  [TRANSFER_RECLAIM_DELETED]: {
    label: 'Returned after removal',
    description:
      'Balance left on a removed member account, returned to your balance.',
    direction: 'in',
    tone: 'returned'
  },
  [TRANSFER_SETTLE_DEBT]: {
    label: 'Overdraft covered',
    description:
      'The member spent more than their balance; the difference was charged to your balance.',
    direction: 'out',
    tone: 'overdraft'
  },
  [TRANSFER_REFUND_CLAWBACK]: {
    label: 'Refund clawback',
    description:
      'A payment on your account was refunded and your own balance did not cover it, so the rest was deducted from this member.',
    direction: 'none',
    tone: 'clawback'
  }
};

/** 流水类型的显示信息。不认识的类型（后端以后新增的）原样显示编号，不猜方向。 */
export function transferTypeInfo(type: number): TransferTypeInfo {
  return (
    TRANSFER_TYPE_INFO[type] ?? {
      label: `Type ${type}`,
      description: '',
      direction: 'none',
      tone: 'neutral'
    }
  );
}

/** 流水筛选用的类型列表，顺序即显示顺序。 */
export const TRANSFER_TYPE_OPTIONS = [
  TRANSFER_ALLOCATE,
  TRANSFER_RECLAIM,
  TRANSFER_RECLAIM_DELETED,
  TRANSFER_SETTLE_DEBT,
  TRANSFER_REFUND_CLAWBACK
].map((type) => ({
  value: String(type),
  label: TRANSFER_TYPE_INFO[type].label
}));

// ---------------------------------------------------------------- 账号类型与菜单

/** GET /api/user/self 里与团队有关的字段。旧版本的后端没有这些字段。 */
export interface AccountProfileFields {
  parent_id?: number;
  sub_user_seat_limit?: number;
  sub_user_seats_used?: number;
}

function positive(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * 把登录响应里的 parent_id 规整成会话里的 parentId：所属主账号的 id，主账号自己是 0。
 * 不是正整数的值（旧版本的后端没有这个字段、字段类型不对）一律按主账号处理。
 */
export function toParentId(value: unknown): number {
  const id =
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : 0;
}

/**
 * 是否是成员账号（子用户）。
 *
 * 两个来源任何一个说是就算：登录时写进会话的 parentId，和运行时读到的个人资料。
 * 会话 30 天有效，这个字段上线之前签发的会话里没有它，所以不能只看会话。
 */
export function isMemberAccount(
  sessionParentId: unknown,
  profile: AccountProfileFields | null | undefined
): boolean {
  return positive(sessionParentId) || positive(profile?.parent_id);
}

/**
 * 是否显示团队管理的入口：主账号，并且有席位或者名下已经有成员。
 *
 * 只看席位数不够：管理员把席位调成 0 之后，已有的成员仍然要能禁用、收回余额。
 * 个人资料还没读到、或者后端是旧版本（没有这两个字段）时不显示。
 */
export function canManageTeam(
  sessionParentId: unknown,
  profile: AccountProfileFields | null | undefined
): boolean {
  if (!profile || isMemberAccount(sessionParentId, profile)) return false;
  return (
    positive(profile.sub_user_seat_limit) ||
    positive(profile.sub_user_seats_used)
  );
}

// 团队入口的显示提示，存在 cookie 里：<账号 id>.<1 或 0>。
//
// 团队入口要读到个人资料才知道显不显示，而服务端渲染侧栏时还没有这份资料：
// 不记下来的话，每次整页刷新菜单都会先少一项、再跳出来。做法与语言偏好的 cookie 相同，
// 由浏览器在读到资料之后写入，服务端渲染时读出来。
// 它只决定资料读回来之前菜单里先显示什么，不是权限：接口的权限由后端判断。
export const TEAM_NAV_COOKIE = 'linkinfra-team-nav';

export function formatTeamNavHint(userId: string, canManage: boolean): string {
  return `${userId}.${canManage ? 1 : 0}`;
}

/**
 * 读出提示。cookie 可以被用户改写，也可能是上一个登录的账号留下的：
 * 格式不对、或者不是当前账号的，一律当作没有（返回 null）。
 */
export function parseTeamNavHint(
  raw: string | null | undefined,
  userId: string | null | undefined
): boolean | null {
  if (!raw) return null;
  const match = /^(\d{1,15})\.([01])$/.exec(raw);
  // 没有登录时 userId 是空的，和 cookie 里的账号 id（至少一位数字）不会相等
  if (!match || match[1] !== userId) return null;
  return match[2] === '1';
}

/**
 * 侧栏要不要显示团队入口。个人资料读到之后以资料为准；读到之前先按提示显示，
 * 没有提示时不显示。会话里已经标明是成员账号的，提示不起作用。
 */
export function showTeamEntry(
  sessionParentId: unknown,
  profile: AccountProfileFields | null | undefined,
  hint: boolean | null
): boolean {
  if (profile) return canManageTeam(sessionParentId, profile);
  return hint === true && !isMemberAccount(sessionParentId, null);
}

export interface NavAccess {
  role: number | undefined;
  isMember: boolean;
  canManageTeam: boolean;
}

export interface NavRule {
  roles?: number[];
  /** 成员账号看不到（充值、团队管理）。 */
  mainAccountOnly?: boolean;
  /** 只在可以管理团队时显示。 */
  requiresTeam?: boolean;
}

/**
 * 侧栏的一级菜单过滤。角色的判断与原来一致（没有写 roles 的项不显示），
 * 另外按账号类型去掉成员不能用的项。
 */
export function visibleNavItems<T extends NavRule>(
  items: T[],
  access: NavAccess
): T[] {
  return items.filter((item) => {
    if (access.role === undefined || !item.roles?.includes(access.role))
      return false;
    if (item.mainAccountOnly && access.isMember) return false;
    if (item.requiresTeam && !access.canManageTeam) return false;
    return true;
  });
}

// ---------------------------------------------------------------- 金额

export const DEFAULT_QUOTA_PER_UNIT = 500000;

/** 把 localStorage 里存的 quota_per_unit 解析成可用的换算比例，不合法时用默认值。 */
export function parseQuotaPerUnit(raw: string | null | undefined): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_QUOTA_PER_UNIT;
}

export type AmountError = 'empty' | 'invalid' | 'too-small' | 'too-large';

export type AmountResult =
  | { ok: true; quota: number }
  | { ok: false; reason: AmountError };

// 只接受普通的十进制写法：不带正负号、指数、千分位，小数最多 6 位。
// Number() 本身会接受 "1e3"、"0x10"、" 5 " 这类写法，用户看到的和实际提交的就不是一回事了。
const DOLLAR_AMOUNT_PATTERN = /^\d{1,9}(\.\d{1,6})?$/;

/**
 * 把输入框里的美元金额换算成额度单位的整数（后端接口收的是额度单位）。
 * 换算后不足 1 个额度单位的算作太小：后端要求金额大于 0。
 */
export function dollarsToQuota(
  input: string,
  quotaPerUnit: number = DEFAULT_QUOTA_PER_UNIT
): AmountResult {
  const text = input.trim();
  if (text === '') return { ok: false, reason: 'empty' };
  if (!DOLLAR_AMOUNT_PATTERN.test(text))
    return { ok: false, reason: 'invalid' };
  const quota = Math.round(Number(text) * quotaPerUnit);
  if (!Number.isSafeInteger(quota)) return { ok: false, reason: 'too-large' };
  if (quota <= 0) return { ok: false, reason: 'too-small' };
  return { ok: true, quota };
}

const AMOUNT_ERROR_MESSAGES: Record<AmountError, string> = {
  empty: 'Enter an amount.',
  invalid: 'Enter a plain number with up to 6 decimal places, such as 12.50.',
  'too-small': 'The amount must be greater than 0.',
  'too-large': 'The amount is too large.'
};

export function amountErrorMessage(reason: AmountError): string {
  return AMOUNT_ERROR_MESSAGES[reason];
}

/**
 * 额度单位显示成美元。至少两位小数；余额里不足一分钱的部分也显示出来（最多 6 位），
 * 否则 "$0.00" 的成员收回时会提示“余额不足”却看不出为什么。
 */
export function formatQuota(
  quota: number,
  quotaPerUnit: number = DEFAULT_QUOTA_PER_UNIT
): string {
  const dollars = (Number.isFinite(quota) ? quota : 0) / quotaPerUnit;
  const text = Math.abs(dollars)
    .toFixed(6)
    .replace(/(\.\d{2}\d*?)0+$/, '$1');
  // 四舍五入之后是 0 的不带负号
  return (dollars < 0 && Number(text) !== 0 ? '-$' : '$') + text;
}

// ---------------------------------------------------------------- 成员表单

// 与后端 model/sub_user.go 的规则一致；后端仍然是最终的判断，这里只是让用户早点看到提示。
// 长度按码点数（后端按 rune 数），不是 UTF-16 的长度。
export const MEMBER_USERNAME_MAX = 12;
export const MEMBER_PASSWORD_MIN = 8;
export const MEMBER_PASSWORD_MAX = 20;
export const MEMBER_DISPLAY_NAME_MAX = 20;

function codePointLength(text: string): number {
  return Array.from(text).length;
}

/** 返回英文提示（同时是 interface-zh.json 的 key），合法时返回 null。 */
export function memberUsernameError(raw: string): string | null {
  const username = raw.trim();
  if (username === '') return 'Username is required.';
  if (codePointLength(username) > MEMBER_USERNAME_MAX)
    return 'Username must be at most 12 characters.';
  // 登录时用户名和邮箱填在同一个输入框里，所以用户名不能带 @；空白和控制字符同样不行。
  if (/[@\s\p{Cc}]/u.test(username))
    return "Username cannot contain '@' or whitespace.";
  return null;
}

export function memberPasswordError(password: string): string | null {
  // 下限按码点数（后端的规则）。上限按 UTF-16 的长度，比后端严：登录表单
  // （sections/auth/user-auth-form.tsx）用 password.length 判断 8 到 20，
  // 一个 20 个码点但超过 20 个 UTF-16 单元的密码后端会收下，成员却没法在登录页输入。
  if (
    codePointLength(password) < MEMBER_PASSWORD_MIN ||
    password.length > MEMBER_PASSWORD_MAX
  )
    return 'Password must be 8 to 20 characters.';
  return null;
}

export function memberDisplayNameError(raw: string): string | null {
  if (codePointLength(raw.trim()) > MEMBER_DISPLAY_NAME_MAX)
    return 'Display name must be at most 20 characters.';
  return null;
}

// 生成密码用的字符：去掉了容易看错的 0 O o 1 l I。
const PASSWORD_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/**
 * 生成一个随机的初始密码。randomValues 由调用方传入（浏览器里是 crypto.getRandomValues），
 * 这个文件不直接用浏览器 API。
 */
export function generateMemberPassword(
  randomValues: (buffer: Uint32Array) => Uint32Array,
  length = 16
): string {
  const size = PASSWORD_ALPHABET.length;
  // 去掉取模偏差：只接受落在 size 的整数倍以内的随机数
  const limit = Math.floor(0x100000000 / size) * size;
  let password = '';
  while (password.length < length) {
    const values = randomValues(new Uint32Array(length));
    for (let i = 0; i < values.length && password.length < length; i++) {
      if (values[i] < limit) password += PASSWORD_ALPHABET[values[i] % size];
    }
  }
  return password;
}

// ---------------------------------------------------------------- 接口结果

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      message: string;
      /** HTTP 状态；连请求都没有发出去（网络错误）时是 0。 */
      status: number;
      /** 拿不准这次请求有没有生效，调用方不能照提示原样重试。 */
      uncertain?: boolean;
    };

export const GENERIC_REQUEST_ERROR = 'Request failed. Please try again.';

/**
 * 这个 HTTP 状态下拿不准请求有没有生效：
 *   - 0：请求没有发出去，或者响应没有回来；
 *   - 5xx：前端的代理连不上后端、读不出后端的响应，或者后端自己出错，这时后端可能已经处理完了。
 * 4xx 和 HTTP 200 的业务错误是后端明确的拒绝，这一次没有生效。
 *
 * 另有一种不看状态码的情况，在 readApiResult 里判断：状态是 2xx，响应体里却没有布尔型的 success
 * （响应体没有读完、不是 JSON）。代理只在后端处理完之后才回 2xx，这时多半已经生效了。
 */
export function isUncertainStatus(status: number): boolean {
  return status === 0 || status >= 500;
}

/**
 * 把一次接口调用的 HTTP 状态和响应体归一成成功或失败。
 *
 * 两种失败的样子都要认：
 *   - 业务错误：后端返回 HTTP 200，{ success: false, message }；
 *   - 鉴权和权限错误（401、403）：前端的代理（app/lib/api-handler.ts）把后端的响应体
 *     包成 { error: <后端的响应体>, status, message: <状态文本> }，浏览器直连后端时则是
 *     后端的响应体本身。
 * message 取后端给的那一句；取不到时给一句笼统的提示，不把 "Forbidden" 这类状态文本当成原因。
 */
export function readApiResult<T>(status: number, body: unknown): ApiResult<T> {
  const record =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  if (status >= 200 && status < 300 && record.success === true)
    return { ok: true, data: record.data as T };
  const wrapped =
    record.error && typeof record.error === 'object'
      ? (record.error as Record<string, unknown>)
      : null;
  const candidates = [
    wrapped?.message,
    'success' in record ? record.message : undefined
  ];
  const message = candidates.find(
    (item): item is string => typeof item === 'string' && item.trim() !== ''
  );
  const uncertain =
    isUncertainStatus(status) ||
    (status >= 200 && status < 300 && typeof record.success !== 'boolean');
  return {
    ok: false,
    message: message ?? GENERIC_REQUEST_ERROR,
    status,
    ...(uncertain ? { uncertain: true } : {})
  };
}

// ---------------------------------------------------------------- 列表边界与展示辅助

/** 规整地址栏里的页码：小于 1、非整数、NaN 一律回退到默认第一页。 */
export function clampTeamPage(raw: unknown, fallback = 1): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const page = Math.trunc(num);
  return page >= 1 ? page : fallback;
}

/** 规整地址栏里的每页条数：限制在 [1, max] 之间，非法值回退到 fallback。 */
export function clampTeamPageSize(
  raw: unknown,
  max = 100,
  fallback = 10
): number {
  const safeMax = Math.max(1, Math.trunc(max));
  const safeFallback = Math.min(Math.max(1, Math.trunc(fallback)), safeMax);
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return safeFallback;
  const size = Math.trunc(num);
  if (size < 1) return safeFallback;
  return Math.min(size, safeMax);
}

export interface SeatUsageState {
  used: number;
  limit: number;
  /** 0 到 100 的进度百分比。 */
  percent: number;
  full: boolean;
  overLimit: boolean;
  tone: 'normal' | 'full' | 'over';
}

/** 计算席位占用的边界状态（正常、已满、席位调低后超限、上限为 0 等）。 */
export function seatUsageState(summary: TeamSummary): SeatUsageState {
  const used =
    Number.isFinite(summary.seats_used) && summary.seats_used > 0
      ? Math.trunc(summary.seats_used)
      : 0;
  const limit =
    Number.isFinite(summary.seat_limit) && summary.seat_limit > 0
      ? Math.trunc(summary.seat_limit)
      : 0;
  const overLimit = used > limit;
  const full = used >= limit;
  const percent =
    limit > 0
      ? Math.min(100, Math.max(0, Math.round((used / limit) * 100)))
      : used > 0
      ? 100
      : 0;
  const tone = overLimit ? 'over' : full && limit > 0 ? 'full' : 'normal';
  return { used, limit, percent, full, overLimit, tone };
}

/**
 * 生成成员头像的缩写（1 到 2 个字符）：优先取显示名，包含中日韩文字时取首个汉字，
 * 英文多词取前两词首字母，单词取前两个字母并大写。
 */
export function memberInitials(
  username: string,
  displayName?: string | null
): string {
  const source = (displayName?.trim() || username.trim()).replace(/\s+/g, ' ');
  if (!source) return '?';
  const chars = Array.from(source);
  const firstCjk = chars.find((ch) =>
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(
      ch
    )
  );
  if (firstCjk) return firstCjk;
  const parts = source
    .split(/[^A-Za-z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return ((parts[0][0] ?? '') + (parts[1][0] ?? '')).toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return chars[0].toUpperCase();
}
