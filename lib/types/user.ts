export type UserLoginResult = {
  data?: {
    /** Username */
    username: string;
    /** Current user role */
    role: number;
  };
  success: boolean;
  message: string;
};

export interface UserInfo {
  /** Username */
  username?: string;
  /** Current user role */
  roles?: Array<string>;
  /** Is admin */
  isAdmin?: boolean;
}

export interface UserSelf {
  access_token: string;
  aff_code: string;
  display_name: string;
  email: string;
  github_id: string;
  google_id: string;
  group: string;
  id: number;
  inviter_id: number;
  password: string;
  quota: number;
  request_count: number;
  role: number;
  status: number;
  used_quota: number;
  /** Cumulative real-money top-ups, in quota units. */
  topup_quota: number;
  /** Cumulative bonuses and referral rewards, in quota units. */
  gift_quota: number;
  user_remind_threshold: number;
  username: string;
  verification_code: string;
  wechat_id: string;
  /** 渠道折扣（JSON 字符串）。只在管理员读用户时原样返回。 */
  channel_ratios?: string;
  // 以下是团队（主账号与成员账号）相关的字段，旧版本的后端没有。
  /** 所属主账号的 id；主账号自己是 0。 */
  parent_id?: number;
  /** 管理员给这个账号单独设置的成员席位；-1 表示没有单独设置，按等级取。 */
  sub_user_seats?: number;
  /** 当前生效的席位数。只在 GET /api/user/self 里有。 */
  sub_user_seat_limit?: number;
  /** 名下没有删除的成员数。只在 GET /api/user/self 里有。 */
  sub_user_seats_used?: number;
}

export type UserSelfResult = {
  data?: UserSelf;
  success: boolean;
  message: string;
};

export interface SystemStatus {
  chat_link: string;
  display_in_currency: boolean;
  email_verification: boolean;
  footer_html: string;
  frontend_server_address: string;
  github_client_id: string;
  github_oauth: boolean;
  logo: string;
  quota_per_unit: number;
  server_address: string;
  start_time: number;
  system_name: string;
  top_up_link: string;
  turnstile_check: boolean;
  turnstile_site_key: string;
  version: string;
  wechat_login: boolean;
  wechat_qrcode: string;
}

export type SystemResult = {
  data?: SystemStatus;
  success: boolean;
  message: string;
};

export type CreateUser = {
  id?: number;
  username: string;
  display_name: string;
  password: string;
  group?: string;
  groupOptions?: Array<string>;
  quota?: number;
  user_remind_threshold?: number;
  github_id?: string;
  wechat_id?: string;
  email?: string;
};

export type ManageUser = {
  action: string;
  username: string;
};

export type DashboardParams = {
  time: number;
};

export interface DashboardDataResult {
  TotalQuota: number | string;
  TotalTokens: number | string;
  LogCount: number | string;
}

export type DashboardResult = {
  data?: DashboardDataResult;
  success: boolean;
  message: string;
};

export type DashboardDataGraphResult = Array<any>;

export type DashboardGraphResult = {
  data?: DashboardDataGraphResult;
  success: boolean;
  message: string;
};

export type ValueOptions = 'quota' | 'token' | 'count';

export type GraphParams = {
  target: ValueOptions;
  time: number;
};
