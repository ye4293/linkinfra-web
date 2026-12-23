export type PersonalToken = {
  id: number;
  name: string;
  last_four: string;
  created_at: number;
  scopes?: string[] | null;
  expires_at?: number;
  last_used_at?: number;
  last_used_ip?: string;
};

export type TokenCatalog = {
  available_scopes: string[];
  templates: Record<string, string[]>;
};

export const templateNames = {
  personal: ['Personal read-only', '个人只读'],
  monitor: ['Site monitoring', '站点监控'],
  operations: ['Channel operations', '渠道运维'],
  management: ['Channel management', '渠道管理'],
  custom: ['Custom', '自定义']
} as const;

export type Template = keyof typeof templateNames;
export type Grant = { template: Template; scopes: string[] };

// 权限能否授予由服务端决定，界面只展示当前版本能解释的权限。
export const scopeLabels: Record<string, [string, string]> = {
  'profile:read': [
    'View profile, models and sources',
    '查看个人资料、模型和来源'
  ],
  'personal:read': [
    'View personal usage, orders and activity',
    '查看个人用量、订单和活动记录'
  ],
  'profile:write': ['Edit display name and alerts', '修改显示名称和提醒'],
  'channels:read': [
    'View channels without credentials',
    '查看渠道（不含凭据）'
  ],
  'channels:operate': [
    'Test, enable and disable channels',
    '测试、启用和停用渠道'
  ],
  'channels:write': ['Edit routing and discounts', '编辑路由和折扣'],
  'channels:configure': [
    'Create or copy channels and edit classification and keys',
    '创建和复制渠道、修改分类和密钥'
  ],
  'channels:delete': ['Delete channels', '删除渠道'],
  'logs:read': ['View site usage logs', '查看全站消费日志'],
  'stats:read': ['View site statistics', '查看全站用量统计'],
  'logs:delete': ['Delete historical logs', '清理历史日志'],
  'users:read': ['View users', '查看用户'],
  'users:write': [
    'Create and edit regular users and quotas',
    '创建和编辑普通用户、调整额度'
  ],
  'users:delete': ['Delete regular users', '删除普通用户'],
  'pricing:read': ['View model pricing', '查看模型定价'],
  'pricing:write': ['Change model pricing', '修改模型定价'],
  'redemptions:read': [
    'View redemption records without codes',
    '查看兑换记录（不含兑换码）'
  ],
  'redemptions:write': ['Issue and edit redemption codes', '签发和编辑兑换码'],
  'redemptions:delete': ['Delete redemption codes', '删除兑换码'],
  'settings:read': [
    'View display and metrics settings',
    '查看站点显示和统计设置'
  ],
  'settings:write': [
    'Change display and metrics settings',
    '修改站点显示和统计设置'
  ]
};

export const scopeSections = [
  { label: ['Account', '个人账号'], resources: ['profile', 'personal'] },
  { label: ['Channels', '渠道管理'], resources: ['channels'] },
  { label: ['Site usage', '全站用量'], resources: ['logs', 'stats'] },
  { label: ['Users', '用户管理'], resources: ['users'] },
  {
    label: ['Pricing and redemption', '定价和兑换码'],
    resources: ['pricing', 'redemptions']
  },
  { label: ['System', '系统设置'], resources: ['settings'] }
];

export const highImpact = (scope: string) =>
  scope.endsWith(':delete') ||
  [
    'channels:configure',
    'channels:write',
    'users:write',
    'redemptions:write',
    'settings:write',
    'pricing:write'
  ].includes(scope);

export function allowedTemplates(catalog: TokenCatalog) {
  return (Object.keys(templateNames) as Template[]).filter(
    (key) =>
      key === 'custom' ||
      (catalog.templates[key]?.length &&
        catalog.templates[key].every(
          (scope) =>
            catalog.available_scopes.includes(scope) &&
            Object.hasOwn(scopeLabels, scope)
        ))
  );
}

export function grantFor(catalog: TokenCatalog, token?: PersonalToken): Grant {
  const scopes = token?.scopes ?? catalog.templates.personal;
  const template =
    allowedTemplates(catalog).find(
      (key) =>
        key !== 'custom' &&
        scopes.length === catalog.templates[key].length &&
        scopes.every((scope) => catalog.templates[key].includes(scope))
    ) ?? 'custom';
  return { template, scopes };
}

export function canGrant(catalog: TokenCatalog, scopes: string[]) {
  return (
    scopes.length > 0 &&
    new Set(scopes).size === scopes.length &&
    scopes.every(
      (scope) =>
        catalog.available_scopes.includes(scope) &&
        Object.hasOwn(scopeLabels, scope)
    )
  );
}
