const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file) {
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '..', file), 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020
      }
    }
  ).outputText;
  const result = {};
  new Function('exports', compiled)(result);
  return result;
}

const team = load('lib/team.ts');

// ---------------------------------------------------------------- 账号类型

test('the parent id from the login response becomes a positive integer or 0', () => {
  const cases = [
    [7, 7],
    ['7', 7], // OAuth 登录时后端的响应经过一层 Record<string, string | number>
    [0, 0],
    [undefined, 0], // 旧版本的后端没有这个字段
    [null, 0],
    ['', 0],
    ['abc', 0],
    ['7.5', 0],
    ['-7', 0],
    [' 7', 0],
    [-3, 0],
    [1.5, 0],
    [NaN, 0],
    [Infinity, 0],
    [true, 0],
    [{}, 0],
    [[7], 0]
  ];
  for (const [value, want] of cases)
    assert.equal(team.toParentId(value), want, JSON.stringify(value));
});

test('a member is recognised from the session or from the profile', () => {
  const cases = [
    // [会话里的 parentId, 个人资料, 是否成员]
    [7, { parent_id: 7 }, true],
    [7, null, true], // 个人资料还没读到
    [7, { parent_id: 0 }, true], // 两边不一致时按成员处理，宁可少显示入口
    [undefined, { parent_id: 7 }, true], // 字段上线之前签发的会话
    [0, { parent_id: 0 }, false],
    [undefined, {}, false], // 旧版本的后端没有这个字段
    [undefined, null, false],
    [undefined, undefined, false],
    // 不是正数的值一律不算：会话里的值来自 JWT，不能假设类型
    ['7', null, false],
    [NaN, null, false],
    [-1, { parent_id: -1 }, false],
    [null, { parent_id: null }, false]
  ];
  for (const [sessionParentId, profile, want] of cases) {
    assert.equal(
      team.isMemberAccount(sessionParentId, profile),
      want,
      JSON.stringify([sessionParentId, profile])
    );
  }
});

test('team management shows for main accounts with seats or existing members', () => {
  const cases = [
    [0, { parent_id: 0, sub_user_seat_limit: 2, sub_user_seats_used: 0 }, true],
    // 席位被管理员调成 0，但名下还有成员：入口不能消失
    [0, { parent_id: 0, sub_user_seat_limit: 0, sub_user_seats_used: 3 }, true],
    [
      0,
      { parent_id: 0, sub_user_seat_limit: 0, sub_user_seats_used: 0 },
      false
    ],
    // 成员账号：即使资料里带着正的席位数也不显示
    [
      5,
      { parent_id: 5, sub_user_seat_limit: 9, sub_user_seats_used: 9 },
      false
    ],
    [undefined, { parent_id: 5, sub_user_seat_limit: 9 }, false],
    [5, { parent_id: 0, sub_user_seat_limit: 9 }, false],
    // 个人资料还没读到、读取失败：不显示
    [0, null, false],
    [0, undefined, false],
    // 旧版本的后端：没有这些字段
    [undefined, {}, false],
    [undefined, { parent_id: 0 }, false],
    // 类型不对的值不算
    [0, { parent_id: 0, sub_user_seat_limit: '2' }, false]
  ];
  for (const [sessionParentId, profile, want] of cases) {
    assert.equal(
      team.canManageTeam(sessionParentId, profile),
      want,
      JSON.stringify([sessionParentId, profile])
    );
  }
});

test('the team entry hint only applies to the account it was written for', () => {
  assert.equal(team.formatTeamNavHint('12', true), '12.1');
  assert.equal(team.formatTeamNavHint('12', false), '12.0');
  assert.equal(team.parseTeamNavHint('12.1', '12'), true);
  assert.equal(team.parseTeamNavHint('12.0', '12'), false);
  const ignored = [
    ['12.1', '13'], // 上一个登录的账号留下的
    ['12.1', '1'],
    ['12.1', '2'],
    ['12.1', ''],
    ['12.1', undefined],
    ['12.1', null],
    ['', '12'],
    [undefined, '12'],
    [null, '12'],
    ['12', '12'],
    ['12.', '12'],
    ['12.2', '12'],
    ['12.true', '12'],
    ['12.11', '12'],
    ['x12.1', '12'],
    ['12.1x', '12'],
    [' 12.1', '12'],
    ['12.1\n', '12'],
    ['.1', ''],
    ['1'.repeat(16) + '.1', '1'.repeat(16)]
  ];
  for (const [raw, userId] of ignored)
    assert.equal(
      team.parseTeamNavHint(raw, userId),
      null,
      JSON.stringify([raw, userId])
    );
});

test('before the profile is read the team entry follows the hint, afterwards the profile', () => {
  const withTeam = { parent_id: 0, sub_user_seat_limit: 2 };
  const withoutTeam = { parent_id: 0, sub_user_seat_limit: 0 };
  const cases = [
    // [会话里的 parentId, 个人资料, 提示, 是否显示]
    [0, null, true, true], // 资料还没读到：按提示
    [0, null, false, false],
    [0, null, null, false], // 没有提示：不显示
    [undefined, undefined, true, true],
    [7, null, true, false], // 会话里已经标明是成员：提示不起作用
    [0, withTeam, false, true], // 资料读到之后以资料为准，不管提示
    [0, withTeam, null, true],
    [0, withoutTeam, true, false],
    [0, { parent_id: 7, sub_user_seat_limit: 2 }, true, false],
    [7, withTeam, true, false]
  ];
  for (const [sessionParentId, profile, hint, want] of cases)
    assert.equal(
      team.showTeamEntry(sessionParentId, profile, hint),
      want,
      JSON.stringify([sessionParentId, profile, hint])
    );
});

const { navItems, isCurrentLink } = load('constants/data.ts');

test('personal access tokens belong to Account and API keys belong to Build', () => {
  const groupsFor = (href) =>
    navItems
      .filter((group) => group.items.some((item) => item.href === href))
      .map((group) => group.title);
  assert.deepEqual(groupsFor('/dashboard/access-tokens'), ['Account']);
  assert.deepEqual(groupsFor('/dashboard/token'), ['Build']);
});

test('console links have a real destination and a unique selected item', () => {
  const links = navItems.flatMap((group) => group.items);
  const active = (path) =>
    links
      .filter((item) => isCurrentLink(path, item.href))
      .map((item) => item.href);
  for (const { href } of links) {
    const route = href === '/docs' ? '/docs/[[...slug]]' : href;
    assert.ok(
      fs.existsSync(path.join(__dirname, '../app', route, 'page.tsx')),
      href
    );
    assert.deepEqual(active(href), [href]);
  }
  assert.deepEqual(active('/dashboard/team/transfers'), ['/dashboard/team']);
  assert.deepEqual(active('/dashboard/token/create'), ['/dashboard/token']);
  assert.deepEqual(active('/dashboard/user/42'), ['/dashboard/user']);
  assert.deepEqual(active('/dashboard/user-extra'), []);
});

test('finance, team, administration and settings follow the account permissions', () => {
  const visible = (role, isMember, canManageTeam) =>
    navItems.flatMap((group) =>
      team
        .visibleNavItems(group.items, { role, isMember, canManageTeam })
        .map((item) => item.href)
    );
  const owner = visible(1, false, true);
  const member = visible(1, true, true);
  const plain = visible(1, false, false);
  for (const page of ['topup', 'orders', 'referrals']) {
    const href = '/dashboard/' + page;
    assert.ok(owner.includes(href) && plain.includes(href));
    assert.ok(!member.includes(href));
  }
  assert.ok(owner.includes('/dashboard/team'));
  assert.ok(
    !member.includes('/dashboard/team') && !plain.includes('/dashboard/team')
  );
  for (const href of [
    '/dashboard/profile',
    '/dashboard/access-tokens',
    '/dashboard/security'
  ]) {
    assert.ok(member.includes(href) && owner.includes(href));
  }
  assert.ok(!owner.includes('/dashboard/audit'));
  assert.ok(visible(10, false, false).includes('/dashboard/audit'));
  assert.ok(
    !visible(10, false, false).some((href) =>
      href.startsWith('/dashboard/setting')
    )
  );
  assert.ok(visible(100, false, false).includes('/dashboard/setting/pricing'));
  assert.deepEqual(visible(undefined, false, true), []);
});

test('the sidebar hides Billing and Team from members and Team from accounts without one', () => {
  const items = [
    { title: 'Dashboard', roles: [1, 10, 100] },
    { title: 'User', roles: [10, 100] },
    { title: 'Billing', roles: [1, 10, 100], mainAccountOnly: true },
    {
      title: 'Team',
      roles: [1, 10, 100],
      mainAccountOnly: true,
      requiresTeam: true
    },
    { title: 'No roles' }
  ];
  const titles = (access) =>
    team.visibleNavItems(items, access).map((item) => item.title);

  assert.deepEqual(titles({ role: 1, isMember: false, canManageTeam: true }), [
    'Dashboard',
    'Billing',
    'Team'
  ]);
  assert.deepEqual(titles({ role: 1, isMember: false, canManageTeam: false }), [
    'Dashboard',
    'Billing'
  ]);
  assert.deepEqual(titles({ role: 1, isMember: true, canManageTeam: false }), [
    'Dashboard'
  ]);
  // 两个条件各自生效：即使 canManageTeam 被错误地算成了 true，成员也看不到团队入口
  assert.deepEqual(titles({ role: 1, isMember: true, canManageTeam: true }), [
    'Dashboard'
  ]);
  assert.deepEqual(
    titles({ role: 100, isMember: false, canManageTeam: true }),
    ['Dashboard', 'User', 'Billing', 'Team']
  );
  // 角色的判断与原来一致：没有角色时什么都不显示，没有写 roles 的项不显示
  assert.deepEqual(
    titles({ role: undefined, isMember: false, canManageTeam: true }),
    []
  );
  // 不改动传入的数组
  assert.equal(items.length, 5);
});

// ---------------------------------------------------------------- 金额

test('dollar amounts convert to whole quota units', () => {
  const ok = {
    1: 500000,
    1.5: 750000,
    0.01: 5000,
    0.000002: 1,
    '12.50': 6250000,
    ' 3 ': 1500000,
    0.07: 35000, // 0.07 * 500000 在浮点里是 35000.00000000001
    1.005: 502500, // 502499.99999999994
    0.29: 145000,
    999999999: 499999999500000
  };
  for (const [input, quota] of Object.entries(ok)) {
    assert.deepEqual(
      team.dollarsToQuota(input),
      { ok: true, quota },
      JSON.stringify(input)
    );
  }
  assert.deepEqual(team.dollarsToQuota('2', 1000), { ok: true, quota: 2000 });

  const bad = {
    '': 'empty',
    '   ': 'empty',
    0: 'too-small',
    '0.00': 'too-small',
    '-1': 'invalid',
    '+1': 'invalid',
    '1e3': 'invalid',
    '0x10': 'invalid',
    '1,000': 'invalid',
    '1.': 'invalid',
    '.5': 'invalid',
    $5: 'invalid',
    1.2345678: 'invalid',
    '1 000': 'invalid',
    abc: 'invalid',
    NaN: 'invalid',
    Infinity: 'invalid',
    1234567890: 'invalid' // 整数部分最多 9 位
  };
  // 0.000001 美元正好是半个额度单位，Math.round 向上取成 1，是合法的最小金额
  assert.deepEqual(team.dollarsToQuota('0.000001'), { ok: true, quota: 1 });
  for (const [input, reason] of Object.entries(bad)) {
    assert.deepEqual(
      team.dollarsToQuota(input),
      { ok: false, reason },
      JSON.stringify(input)
    );
  }
  // 换算比例很小时，小金额会不足一个额度单位
  assert.deepEqual(team.dollarsToQuota('0.0001', 1000), {
    ok: false,
    reason: 'too-small'
  });
  // 换算比例很大时结果超出安全整数范围
  assert.deepEqual(team.dollarsToQuota('999999999', 1e12), {
    ok: false,
    reason: 'too-large'
  });
  for (const reason of ['empty', 'invalid', 'too-small', 'too-large']) {
    assert.equal(typeof team.amountErrorMessage(reason), 'string');
    assert.notEqual(team.amountErrorMessage(reason), '');
  }
});

test('quota_per_unit falls back to the default when it is missing or broken', () => {
  assert.equal(team.parseQuotaPerUnit('500000'), 500000);
  assert.equal(team.parseQuotaPerUnit('1000'), 1000);
  for (const raw of [null, undefined, '', 'abc', '0', '-5', 'NaN', 'Infinity'])
    assert.equal(team.parseQuotaPerUnit(raw), 500000, String(raw));
});

test('quota is shown in dollars without hiding sub-cent balances', () => {
  const cases = [
    [0, '$0.00'],
    [500000, '$1.00'],
    [750000, '$1.50'],
    [5000, '$0.01'],
    [1, '$0.000002'],
    [617283, '$1.234566'],
    [500050, '$1.0001'],
    [-250000, '-$0.50'],
    [-1, '-$0.000002'],
    [6250000000, '$12500.00'],
    [NaN, '$0.00']
  ];
  for (const [quota, want] of cases)
    assert.equal(team.formatQuota(quota), want, String(quota));
  assert.equal(team.formatQuota(1500, 1000), '$1.50');
  // 四舍五入之后是 0 的不带负号
  assert.equal(team.formatQuota(-1, 1e9), '$0.00');
});

// ---------------------------------------------------------------- 成员表单

test('member usernames follow the backend rules', () => {
  const valid = [
    'alice',
    'a',
    ' alice ',
    'a'.repeat(12),
    '张三',
    'dev-01',
    'a.b_c'
  ];
  for (const name of valid)
    assert.equal(team.memberUsernameError(name), null, JSON.stringify(name));

  assert.equal(team.memberUsernameError(''), 'Username is required.');
  assert.equal(team.memberUsernameError('   '), 'Username is required.');
  assert.equal(
    team.memberUsernameError('a'.repeat(13)),
    'Username must be at most 12 characters.'
  );
  // 长度按码点算（后端按 rune 算）：12 个表情是 24 个 UTF-16 单元，仍然合法
  const emoji = String.fromCodePoint(0x1f600);
  assert.equal(team.memberUsernameError(emoji.repeat(12)), null);
  assert.equal(
    team.memberUsernameError(emoji.repeat(13)),
    'Username must be at most 12 characters.'
  );
  const forbidden = [
    'a@b',
    '@',
    'a b',
    'a' + String.fromCharCode(0x09) + 'b',
    'a' + String.fromCharCode(0x0a) + 'b',
    'a' + String.fromCharCode(0xa0) + 'b', // 不换行空格
    'a' + String.fromCharCode(0x3000) + 'b', // 全角空格
    'a' + String.fromCharCode(0x00) + 'b', // 控制字符
    'a' + String.fromCharCode(0x7f) + 'b',
    'a' + String.fromCharCode(0x85) + 'b' // 后端 unicode.IsSpace 认它，JS 的 \s 不认，靠控制字符这一条拦住
  ];
  for (const name of forbidden)
    assert.equal(
      team.memberUsernameError(name),
      "Username cannot contain '@' or whitespace.",
      JSON.stringify(name)
    );
});

test('member passwords and display names follow the backend rules', () => {
  for (const password of ['12345678', 'a'.repeat(20), '密码密码密码密码'])
    assert.equal(team.memberPasswordError(password), null, password);
  for (const password of ['', '1234567', 'a'.repeat(21)])
    assert.equal(
      team.memberPasswordError(password),
      'Password must be 8 to 20 characters.',
      password
    );
  // 密码不去掉首尾空白：后端按原样校验和保存
  assert.equal(team.memberPasswordError(' 123456 '), null);
  assert.equal(
    team.memberPasswordError('  1234  '.trim()),
    'Password must be 8 to 20 characters.'
  );
  // 登录表单按 UTF-16 的长度判断 8 到 20，所以这里的上限也按 UTF-16 算：
  // 能创建的密码必须能在登录页输入。下限按码点（后端的规则）。
  const emoji = String.fromCodePoint(0x1f600);
  assert.equal(team.memberPasswordError(emoji.repeat(8)), null); // 8 个码点，16 个单元
  assert.equal(team.memberPasswordError(emoji.repeat(10)), null); // 20 个单元
  assert.equal(
    team.memberPasswordError(emoji.repeat(11)), // 11 个码点后端收，22 个单元登录页不收
    'Password must be 8 to 20 characters.'
  );
  assert.equal(
    team.memberPasswordError(emoji.repeat(4)), // 8 个单元但只有 4 个码点，后端不收
    'Password must be 8 to 20 characters.'
  );

  assert.equal(team.memberDisplayNameError(''), null);
  assert.equal(team.memberDisplayNameError('a'.repeat(20)), null);
  assert.equal(team.memberDisplayNameError('  ' + 'a'.repeat(20) + '  '), null);
  assert.equal(
    team.memberDisplayNameError('a'.repeat(21)),
    'Display name must be at most 20 characters.'
  );
});

test('generated passwords are valid, unambiguous and use the supplied randomness', () => {
  // 用固定的序列喂随机数：结果可以预期，也能确认没有用别的随机源
  let calls = 0;
  const counting = (buffer) => {
    calls++;
    for (let i = 0; i < buffer.length; i++) buffer[i] = i;
    return buffer;
  };
  const password = team.generateMemberPassword(counting);
  assert.equal(password, 'ABCDEFGHJKLMNPQR');
  assert.equal(calls, 1);
  assert.equal(team.memberPasswordError(password), null);
  assert.equal(team.generateMemberPassword(counting, 8).length, 8);

  // 落在取模偏差区间里的随机数被丢掉，再取一批
  const size = 56;
  const limit = Math.floor(0x100000000 / size) * size;
  let round = 0;
  const biased = (buffer) => {
    for (let i = 0; i < buffer.length; i++)
      buffer[i] = round === 0 ? limit + (i % 16) : 1;
    round++;
    return buffer;
  };
  assert.equal(team.generateMemberPassword(biased, 4), 'BBBB');
  assert.equal(round, 2);

  // 真随机：只出现字符表里的字符，没有容易看错的那几个
  const { webcrypto } = require('node:crypto');
  const random = (buffer) => webcrypto.getRandomValues(buffer);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const value = team.generateMemberPassword(random);
    assert.match(value, /^[A-HJ-NP-Za-km-z2-9]{16}$/);
    seen.add(value);
  }
  assert.equal(seen.size, 200);
});

// ---------------------------------------------------------------- 流水

test('each transfer type says which way the money moved', () => {
  const directions = { 1: 'out', 2: 'in', 3: 'in', 4: 'out', 5: 'none' };
  const tones = {
    1: 'allocate',
    2: 'reclaim',
    3: 'returned',
    4: 'overdraft',
    5: 'clawback'
  };
  for (const [type, direction] of Object.entries(directions)) {
    const info = team.transferTypeInfo(Number(type));
    assert.equal(info.direction, direction, type);
    assert.equal(info.tone, tones[type], type);
    assert.notEqual(info.label, '');
    assert.notEqual(info.description, '');
  }
  // 不认识的类型不猜方向
  assert.deepEqual(team.transferTypeInfo(9), {
    label: 'Type 9',
    description: '',
    direction: 'none',
    tone: 'neutral'
  });
  assert.deepEqual(
    team.TRANSFER_TYPE_OPTIONS.map((option) => option.value),
    ['1', '2', '3', '4', '5']
  );
  assert.equal(
    team.TRANSFER_TYPE_OPTIONS[0].label,
    team.transferTypeInfo(1).label
  );
});

// ---------------------------------------------------------------- 接口结果

test('API results are normalised for both direct and proxied responses', () => {
  assert.deepEqual(
    team.readApiResult(200, { success: true, message: '', data: { id: 1 } }),
    { ok: true, data: { id: 1 } }
  );
  // 业务错误：HTTP 200，success 为 false
  assert.deepEqual(
    team.readApiResult(200, {
      success: false,
      message: 'All seats are in use.'
    }),
    { ok: false, message: 'All seats are in use.', status: 200 }
  );
  // 代理把后端的 403 包了一层：取后端的那一句，不取状态文本
  assert.deepEqual(
    team.readApiResult(403, {
      error: {
        success: false,
        message: 'This operation is not available to team member accounts.'
      },
      status: 403,
      message: 'Forbidden'
    }),
    {
      ok: false,
      message: 'This operation is not available to team member accounts.',
      status: 403
    }
  );
  // 浏览器直连后端时的 403：就是后端的响应体
  assert.deepEqual(
    team.readApiResult(403, { success: false, message: 'Not allowed.' }),
    { ok: false, message: 'Not allowed.', status: 403 }
  );
  // 取不到原因时给一句笼统的提示
  const generic = { ok: false, message: team.GENERIC_REQUEST_ERROR };
  const unknown = [
    [502, { error: 'API request failed', status: 502, message: 'Bad Gateway' }],
    [500, { error: 'Internal Server Error', details: 'boom' }],
    [200, null],
    [200, 'not json'],
    [200, {}],
    [200, { success: false }],
    [200, { success: false, message: '   ' }],
    [200, { success: 'true', data: 1 }],
    // 状态码不是 2xx 时不算成功，即使响应体说成功
    [500, { success: true, data: 1 }]
  ];
  // 其中拿不准请求有没有生效的（见下一个测试）：5xx，以及 2xx 但响应体里没有布尔型的 success。
  // 明确写着 success: false 的是后端的拒绝，即使没有给原因。
  const uncertain = (status, body) =>
    status >= 500 || !body || typeof body.success !== 'boolean';
  for (const [status, body] of unknown)
    assert.deepEqual(
      team.readApiResult(status, body),
      {
        ...generic,
        status,
        ...(uncertain(status, body) ? { uncertain: true } : {})
      },
      JSON.stringify([status, body])
    );
});

test('failures whose outcome is unknown are told apart from rejections', () => {
  // 明确的拒绝：这一次没有生效，结果里没有 uncertain 这个字段
  const rejections = [
    [200, { success: false, message: 'Your balance is not enough.' }],
    [
      401,
      { error: { success: false, message: 'Not signed in.' }, status: 401 }
    ],
    [403, { success: false, message: 'Not allowed.' }],
    [429, { error: { success: false, message: 'Slow down.' }, status: 429 }],
    [499, { success: false, message: 'Closed.' }]
  ];
  for (const [status, body] of rejections) {
    const result = team.readApiResult(status, body);
    assert.equal(result.ok, false, String(status));
    assert.equal('uncertain' in result, false, String(status));
    assert.equal(team.isUncertainStatus(status), false, String(status));
  }
  // 拿不准的：请求没有发出去或者响应没有回来（0），代理或后端出错（5xx）
  assert.deepEqual(team.readApiResult(0, null), {
    ok: false,
    message: team.GENERIC_REQUEST_ERROR,
    status: 0,
    uncertain: true
  });
  for (const status of [500, 502, 503, 504, 599]) {
    assert.equal(team.isUncertainStatus(status), true, String(status));
    assert.deepEqual(
      team.readApiResult(status, {
        error: { success: false, message: 'Upstream said no.' },
        status
      }),
      { ok: false, message: 'Upstream said no.', status, uncertain: true },
      String(status)
    );
  }
  // 状态是 2xx，却读不出结果（响应体没有读完、不是 JSON、没有 success）：代理只在后端处理完之后
  // 才回 2xx，这时多半已经生效了，不能当成明确的拒绝让人重试。
  for (const body of [
    null,
    'not json',
    {},
    { data: 1 },
    { success: 'true' },
    { success: 1 }
  ]) {
    const result = team.readApiResult(200, body);
    assert.equal(result.ok, false, JSON.stringify(body));
    assert.equal(result.uncertain, true, JSON.stringify(body));
  }
  // 2xx 并且明确写着 success: false：后端的拒绝
  assert.equal(
    'uncertain' in team.readApiResult(200, { success: false }),
    false
  );
  assert.equal(
    'uncertain' in team.readApiResult(201, { success: false, message: 'No.' }),
    false
  );
  // 成功的结果不带这个字段
  assert.deepEqual(team.readApiResult(200, { success: true, data: 1 }), {
    ok: true,
    data: 1
  });
});

// ---------------------------------------------------------------- 列表边界与展示辅助

test('pagination query parameters are clamped to valid bounds', () => {
  assert.equal(team.clampTeamPage(1), 1);
  assert.equal(team.clampTeamPage(3), 3);
  assert.equal(team.clampTeamPage('4'), 4);
  assert.equal(team.clampTeamPage(2.9), 2);
  for (const invalid of [0, -1, -99, NaN, Infinity, -Infinity, null, '', 'x'])
    assert.equal(team.clampTeamPage(invalid), 1, JSON.stringify(invalid));

  assert.equal(team.clampTeamPageSize(10, 100, 10), 10);
  assert.equal(team.clampTeamPageSize(50, 100, 10), 50);
  assert.equal(team.clampTeamPageSize(500, 100, 10), 100);
  assert.equal(team.clampTeamPageSize('25', 100, 10), 25);
  for (const invalid of [0, -10, NaN, Infinity, null, '', 'abc'])
    assert.equal(
      team.clampTeamPageSize(invalid, 100, 10),
      10,
      JSON.stringify(invalid)
    );
});

test('seat usage state handles empty, partial, full, lowered and zero-limit seats', () => {
  assert.deepEqual(
    team.seatUsageState({ seats_used: 0, seat_limit: 5, quota_total: 0 }),
    {
      used: 0,
      limit: 5,
      percent: 0,
      full: false,
      overLimit: false,
      tone: 'normal'
    }
  );
  assert.deepEqual(
    team.seatUsageState({ seats_used: 2, seat_limit: 5, quota_total: 0 }),
    {
      used: 2,
      limit: 5,
      percent: 40,
      full: false,
      overLimit: false,
      tone: 'normal'
    }
  );
  assert.deepEqual(
    team.seatUsageState({ seats_used: 5, seat_limit: 5, quota_total: 0 }),
    {
      used: 5,
      limit: 5,
      percent: 100,
      full: true,
      overLimit: false,
      tone: 'full'
    }
  );
  // 管理员调低席位后，已用大于上限
  assert.deepEqual(
    team.seatUsageState({ seats_used: 4, seat_limit: 2, quota_total: 0 }),
    {
      used: 4,
      limit: 2,
      percent: 100,
      full: true,
      overLimit: true,
      tone: 'over'
    }
  );
  // 席位调为 0 但还有存量成员
  assert.deepEqual(
    team.seatUsageState({ seats_used: 2, seat_limit: 0, quota_total: 0 }),
    {
      used: 2,
      limit: 0,
      percent: 100,
      full: true,
      overLimit: true,
      tone: 'over'
    }
  );
  // 初始 0 / 0
  assert.deepEqual(
    team.seatUsageState({ seats_used: 0, seat_limit: 0, quota_total: 0 }),
    {
      used: 0,
      limit: 0,
      percent: 0,
      full: true,
      overLimit: false,
      tone: 'normal'
    }
  );
});

test('member initials produce clean 1-2 character monograms across ASCII and CJK', () => {
  assert.equal(team.memberInitials('alice'), 'AL');
  assert.equal(team.memberInitials('alice', 'Alice Chen'), 'AC');
  assert.equal(
    team.memberInitials('alice_dev', 'Alice Chen — AI Platform'),
    'AC'
  );
  assert.equal(team.memberInitials('dev-01'), 'D0');
  assert.equal(team.memberInitials('x'), 'X');
  assert.equal(team.memberInitials('zhangsan', '张三（算法推理组）'), '张');
  assert.equal(team.memberInitials('李四'), '李');
  assert.equal(team.memberInitials('   ', ''), '?');
});
