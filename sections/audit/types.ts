// 后端 user_audit_logs 的字段（见 model/audit_log.go），以及界面上用的中文说明。
// action 是后端固定的标识（见 middleware/behavior_audit.go 的 auditActions），
// 不随语言变化；显示名称在下面单独映射。
export interface AuditEvent {
  id: number;
  created_at: number;
  user_id: number;
  username: string;
  actor_role: number;
  auth_method: string;
  action: string;
  resource_type: string;
  resource_id: string;
  method: string;
  path: string;
  status_code: number;
  success: boolean;
  client_ip: string;
  user_agent: string;
  request_id: string;
  detail: string;
  error_msg: string;
}

/** 列表页的响应：{ items, total }（见 controller/audit_log.go）。 */
export interface AuditEventPage {
  items: AuditEvent[];
  total: number;
}

/** 后端没有给出名称的 action 的兜底显示：把 auth.login 显示成 Auth · login。 */
export function auditActionLabel(action: string): string {
  const known = AUDIT_ACTION_LABELS[action];
  if (known) return known;
  const dot = action.indexOf('.');
  if (dot <= 0) return action || '—';
  return `${action.slice(0, dot)} · ${action.slice(dot + 1)}`;
}

/** 清单里的 action 的中文名；不再使用的旧值也保留，历史记录照样看得懂。 */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'auth.login': '登录',
  'auth.logout': '退出登录',
  'auth.register': '注册',
  'auth.oauth_login': '第三方登录（GitHub / Google）',
  'auth.send_verification': '发送注册验证码',
  'auth.request_password_reset': '请求找回密码',
  'auth.reset_password': '通过邮件链接重置密码',
  'auth.reset_password_legacy': '重置密码（旧接口）',
  'user.bind_email': '绑定邮箱',
  'user.update_self': '修改个人资料',
  'user.delete_self': '注销账号',
  'user.create': '创建用户',
  'user.update': '修改用户',
  'access_token.regenerate': '重新生成访问令牌',
  'personal_token.update': '修改个人访问令牌权限',
  'channel.read': '查看渠道',
  'log.read': '查看日志或用量',
  'personal_token.create': '创建个人访问令牌',
  'personal_token.revoke': '吊销个人访问令牌',
  'user.manage': '启用 / 禁用 / 提权用户',
  'user.delete': '删除用户',
  'user.delete_batch': '批量删除用户',
  'topup.complete': '手动完成充值订单',
  'topup.redeem': '使用兑换码充值',
  'sub_user.create': '创建团队成员',
  'sub_user.update': '修改团队成员',
  'sub_user.manage': '启用 / 禁用 / 删除团队成员',
  'sub_user.transfer_quota': '划拨团队成员余额',
  'option.update': '修改系统设置',
  'channel.create': '创建渠道',
  'channel.update': '修改渠道',
  'channel.delete': '删除渠道',
  'channel.test': '测试渠道',
  'channel.copy': '复制渠道',
  'channel.disable_batch': '批量停用渠道',
  'channel.enable_batch': '批量启用渠道',
  'channel.delete_batch': '批量删除渠道',
  'redemption.delete_batch': '批量删除兑换码',
  'channel.test_all': '测试全部渠道',
  'channel.update_balance_all': '更新全部渠道余额',
  'channel.update_balance': '更新渠道余额',
  'channel.clear_quota': '清空渠道已用额度',
  'channel.fetch_models': '拉取渠道模型列表',
  'token.create': '创建 API 密钥',
  'token.update': '修改 API 密钥',
  'token.delete': '删除 API 密钥',
  'payment.stripe_webhook': 'Stripe 充值回调',
  'payment.stripe_charge_callback': 'Stripe 套餐支付回调'
};

export const AUTH_METHOD_LABELS: Record<string, string> = {
  session: '登录会话',
  access_token: '访问令牌',
  personal_access_token: '个人访问令牌'
};

export function roleLabel(role: number): string {
  switch (role) {
    case 1:
      return '普通用户';
    case 10:
      return '管理员';
    case 100:
      return 'Root';
    case 0:
      return '未登录';
    default:
      return `角色 ${role}`;
  }
}

/** detail 是后端写入的 JSON 字符串：{ fields: [...], values: {...}, ...其他语义信息 }。 */
export interface AuditDetail {
  fields?: string[];
  values?: Record<string, unknown>;
  [key: string]: unknown;
}

export function parseAuditDetail(detail: string): AuditDetail | null {
  if (!detail) return null;
  try {
    const parsed = JSON.parse(detail);
    return parsed && typeof parsed === 'object'
      ? (parsed as AuditDetail)
      : null;
  } catch {
    return null;
  }
}

/**
 * detail 里除 fields / values 之外的键，是各 handler 用 auditlog.AddDetail 加的语义信息，
 * 例如 changed_fields、before / after。中英文都可能出现，界面上只把这些键列出来。
 */
export function extraDetailKeys(detail: AuditDetail): string[] {
  return Object.keys(detail).filter(
    (key) => key !== 'fields' && key !== 'values'
  );
}

/** 时间显示成和日志页相同的本地格式。 */
export function formatAuditTime(createdAt: number): string {
  if (!createdAt) return '—';
  const date = new Date(createdAt * 1000);
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds()
  )}`;
}
