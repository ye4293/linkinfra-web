// 新前端配旧后端（没有团队功能的版本，写这个脚本时是 v0.1.49）：前端先于后端发布、或者后端回滚之后的状态。
// 用旧版本的二进制启动环境：ONE_API_BIN=<旧版本的二进制> python3 launch.py，再运行 node walk-old-backend.mjs。
import { Browser, readState, sleep } from './cdp.mjs';

const current = readState();
const API = `http://127.0.0.1:${current.ports.backend}`;
const WEB = `http://127.0.0.1:${current.ports.frontend}`;
const SHOTS = current.run_dir;
const DOLLAR = 500000;

let passed = 0;
const failed = [];
function check(condition, what, detail) {
  if (condition) {
    passed++;
    console.log('  ok    ' + what);
  } else {
    failed.push(what);
    console.log(
      '  FAIL  ' +
        what +
        (detail === undefined ? '' : '  <- ' + JSON.stringify(detail)).slice(
          0,
          700
        )
    );
  }
}
async function section(name, run) {
  console.log('== ' + name);
  try {
    await run();
  } catch (error) {
    failed.push(name + '（中断）');
    console.log('  FAIL  ' + name + ' 中断：' + error.message);
  }
}
async function api(method, pathname, token, body) {
  const response = await fetch(API + pathname, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = {};
  try {
    json = await response.json();
  } catch {
    /* 不是 JSON */
  }
  return {
    status: response.status,
    ok: json.success === true,
    data: json.data,
    message: json.message,
    json
  };
}
const login = (username, password) =>
  api('POST', '/api/user/login', null, { username, password });

const browser = await Browser.connect(current.ports.chrome);
async function signIn(page, username, password) {
  await page.goto(WEB + '/sign-in');
  await page.fill(`document.querySelector('input[name=username]')`, username);
  await page.fill(`document.querySelector('input[name=password]')`, password);
  await page.click(`document.querySelector('form button[type=submit]')`);
  await page.wait(
    `location.pathname.startsWith('/dashboard')`,
    username + ' 登录后进入控制台'
  );
}
const body = (page) => page.js('__q.body()');
const waitBody = (page, text) =>
  page.wait(
    `__q.body().includes(${JSON.stringify(text)})`,
    '页面出现：' + text
  );

let rootToken, userId;
await section('准备（旧后端）', async () => {
  const root = await login('root', '12345678');
  rootToken = root.data.access_token;
  check(
    !('parent_id' in root.data) && !('sub_user_seats' in root.data),
    '旧后端的登录响应里没有团队相关的字段',
    Object.keys(root.data)
  );
  check(
    (
      await api('POST', '/api/user/', rootToken, {
        username: 'user1',
        password: 'user1-pass-1',
        display_name: 'User One'
      })
    ).ok,
    '创建普通用户'
  );
  userId = (await login('user1', 'user1-pass-1')).data.id;
  check(
    (
      await api('PUT', '/api/user/', rootToken, {
        id: userId,
        quota: 3 * DOLLAR
      })
    ).ok,
    '给它 3 美元'
  );
  check(
    (await api('GET', '/api/sub-user/', rootToken)).status === 404,
    '旧后端没有团队的接口（404）'
  );
});

const user = await browser.newPage(await browser.newContext());
await section('普通用户：现有页面照常', async () => {
  await signIn(user, 'user1', 'user1-pass-1');
  await user.wait(`__q.nav().includes('Top up')`, '侧栏');
  await sleep(2000); // 等个人资料读回来
  const items = await user.js('__q.nav()');
  check(
    items.join('|') ===
      'Dashboard|Usage|Statistics|Playground|Keys|Access tokens|Images|Videos|Top up|Orders & receipts|Referrals|Profile|Security|Getting started|API docs',
    '侧栏有财务入口，没有 Team',
    items
  );
  const session = await user.js(
    `fetch('/api/auth/session').then((r) => r.json())`
  );
  check(
    session?.user?.parentId === 0 && session.user.username === 'user1',
    '会话正常，parentId 是 0',
    session?.user
  );
  check(
    (await user.js(`document.cookie`)).includes(
      `linkinfra-team-nav=${userId}.0`
    ),
    '记下的提示是“不显示”'
  );
  check(
    await user.js(
      `!!document.querySelector('main a[href="/dashboard/topup"]')`
    ),
    '概览页有充值链接'
  );
  user.failures.length = 0;
  await user.goto(WEB + '/dashboard/topup');
  await waitBody(user, 'Current balance');
  const text = await body(user);
  check(
    text.includes('$3.00') && !text.includes('allocated by your team owner'),
    '充值页是原来的样子，没有成员的说明',
    text.slice(0, 300)
  );
  await user.goto(WEB + '/dashboard/log');
  await user.wait(
    `__q.rows().length >= 1 && __q.rows()[0].length > 3`,
    '用量记录页有日志'
  );
  check(true, '用量记录页正常（管理员改余额留下的记录）');
  await user.click(`__q.hasText('button', 'Export')`, '导出');
  await user.wait(`__q.menuItems().length > 0`, '导出菜单');
  check(
    (await user.js(`__q.menuItems().length`)) === 2,
    '用量记录页仍然提供“导出全部”',
    await user.js(`__q.menuItems()`)
  );
  await user.press('Escape');
  const sizes = await user.js(
    `(() => { const trigger = __q.all('button[role=combobox]').pop(); return trigger ? __q.text(trigger) : null; })()`
  );
  check(sizes === '10', '每页条数的选择还在', sizes);
  // 直接打开团队页
  await user.goto(WEB + '/dashboard/team');
  await sleep(2500);
  console.log(
    '        （观察）旧后端上直接打开团队页：' +
      (await body(user)).replace(/^.*?Balance history /, '').slice(0, 260)
  );
  await user.screenshot(SHOTS + '/old-01-team.png');
  check(!(await body(user)).includes('Application error'), '团队页没有崩溃');
  await user.goto(WEB + '/getting-started');
  await waitBody(user, 'Top up');
  check(true, '新手引导第一步是原来的内容');
  const errors = user.errors.filter(
    (text) => !/Failed to load resource|favicon/.test(text)
  );
  check(
    errors.length === 0,
    '页面里没有脚本异常和 console.error',
    errors.slice(0, 4)
  );
});

const admin = await browser.newPage(await browser.newContext());
await section('管理员：用户和等级的表单照常保存', async () => {
  await signIn(admin, 'root', '12345678');
  await admin.goto(WEB + '/dashboard/user');
  await admin.wait(`!!__q.row('user1')`, '用户列表');
  const headers = await admin.js('__q.headers()');
  const column = headers.indexOf('Owner account');
  check(
    column > 0 &&
      (await admin.js(`__q.rows().every((cells) => cells[${column}] === '-')`)),
    '“主账号”一列都是空的',
    headers
  );

  const before = (await api('GET', '/api/user/' + userId, rootToken)).data;
  await admin.goto(`${WEB}/dashboard/user/${userId}`);
  await admin.wait(
    `document.querySelector('input[name=display_name]')?.value === 'User One'`,
    '用户表单'
  );
  check(
    !(await admin.js(`!!document.querySelector('input[name=sub_user_seats]')`)),
    '没有席位输入框'
  );
  check(
    (await body(admin)).includes('Billing Tag discounts') &&
      !(await body(admin)).includes('Team member of'),
    '旧后端照常显示标签折扣页签'
  );
  await admin.fill(
    `document.querySelector('input[name=display_name]')`,
    'User 1'
  );
  const save = `__q.byText('button[type=submit]', 'Save')`;
  const balanceInput = `__q.all('input[type=number]')[0]`;
  const lastSave = () => {
    const request = admin.requests
      .filter(
        ([method, url]) =>
          method === 'PUT' && new URL(url).pathname === '/api/user'
      )
      .pop();
    return request ? JSON.parse(request[2]) : null;
  };
  const quotaNow = async () =>
    (await api('GET', '/api/user/' + userId, rootToken)).data.quota;
  // 这一段之前用管理员接口设置过余额，那次本来就会写一条管理日志；这里只比较保存前后新增的。
  const quotaLogs = async () =>
    (
      await api(
        'GET',
        `/api/log/?page=1&pagesize=20&username=user1&type=3`,
        rootToken
      )
    ).data.list.map((log) => log.content);
  const logsBefore = await quotaLogs();
  admin.requests.length = 0;
  await admin.click(save);
  await admin.wait(`location.pathname === '/dashboard/user'`, '保存后回到列表');
  const after = (await api('GET', '/api/user/' + userId, rootToken)).data;
  check(
    after.display_name === 'User 1' &&
      after.quota === before.quota &&
      after.group === before.group,
    '显示名已改，余额和分组不变',
    after
  );
  let sent = lastSave();
  // 旧后端不认识 quota_delta，把请求里没有 quota 当成 0：余额不会变，但会写一条“改成了 $0”的日志。
  // 所以对这个后端要照旧把余额带回去，不带 quota_delta（请求与改之前完全一样）。
  check(
    sent && sent.quota === 3 * DOLLAR && !('quota_delta' in sent),
    '没有改余额时照旧带回去，不带差额',
    sent && [sent.quota, sent.quota_delta]
  );
  const logsAfter = await quotaLogs();
  check(
    !logsAfter
      .slice(0, logsAfter.length - logsBefore.length)
      .some((content) => content.startsWith('Admin changed user quota')),
    '没有改余额时没有多出“余额改成了 $0”这样的日志',
    logsAfter.slice(0, logsAfter.length - logsBefore.length)
  );

  // 改余额：旧后端不认识 quota_delta，照旧按 quota 整个覆盖
  await admin.goto(`${WEB}/dashboard/user/${userId}`);
  await admin.wait(`${balanceInput}?.value === '3.00'`, '表单里的余额是 3.00');
  await admin.fill(balanceInput, '4');
  admin.requests.length = 0;
  await admin.click(save);
  await admin.wait(`location.pathname === '/dashboard/user'`, '保存后回到列表');
  sent = lastSave();
  check(
    sent && sent.quota === 4 * DOLLAR && sent.quota_delta === DOLLAR,
    '改了余额时同时提交最终值和差额',
    sent && [sent.quota, sent.quota_delta]
  );
  check(
    (await quotaNow()) === 4 * DOLLAR,
    '旧后端照旧按 quota 覆盖：余额是 4 美元',
    await quotaNow()
  );
  // 改成 0：旧后端写不进去，这是后端原有的问题，要等后端升级
  await admin.goto(`${WEB}/dashboard/user/${userId}`);
  await admin.wait(`${balanceInput}?.value === '4.00'`, '表单里的余额是 4.00');
  await admin.fill(balanceInput, '0');
  await admin.click(save);
  await admin.wait(`location.pathname === '/dashboard/user'`, '保存后回到列表');
  check(
    (await quotaNow()) === 4 * DOLLAR,
    '旧后端上把余额改成 0 仍然不生效（后端升级之后才修好）',
    await quotaNow()
  );

  await admin.goto(WEB + '/dashboard/setting/discount');
  await admin.wait(`!!__q.row('Enterprise')`, '等级列表');
  check(
    !(await admin.js('__q.headers()')).includes('Team seats'),
    '等级列表没有席位一列'
  );
  await admin.click(
    `__q.row('Scale').querySelector('button[title=Edit]')`,
    '编辑 Scale'
  );
  await admin.wait(`!!__q.dialog()`, '编辑弹窗');
  check(
    !(await admin.js(`!!__q.dialog().querySelector('#sub_user_seats')`)),
    '弹窗里没有席位输入框'
  );
  await admin.fill(`__q.dialog().querySelector('#description')`, 'old backend');
  await admin.click(`__q.byText('button', 'Save', __q.dialog())`);
  await admin.wait(
    `__q.toasts().some((t) => t.includes('Group updated.'))`,
    '保存成功'
  );
  const scale = (await api('GET', '/api/group-config/', rootToken)).data.find(
    (group) => group.group_key === 'Scale'
  );
  check(scale.description === 'old backend', '等级的保存正常', scale);

  // 注册赠送金额：读写的是一直都有的 QuotaForNewUser 选项，旧后端上同样能用
  const bonusAmount = `__q.text(document.querySelector('[data-testid=registration-bonus-amount]'))`;
  const bonusStored = async () =>
    (await api('GET', '/api/option/', rootToken)).data.find(
      (option) => option.key === 'QuotaForNewUser'
    ).value;
  await admin.wait(`${bonusAmount} === 'Off'`, '注册赠送金额的卡片');
  await admin.click(
    `__q.byText('button', 'Change amount')`,
    '修改注册赠送金额'
  );
  await admin.fill(
    `__q.dialog()?.querySelector('#registration-bonus-amount')`,
    '0.5'
  );
  await admin.click(`__q.byText('button', 'Save', __q.dialog())`);
  await admin.wait(`${bonusAmount} === '$0.50'`, '卡片显示 $0.50');
  check(
    (await bonusStored()) === String(DOLLAR / 2),
    '旧后端上也能保存注册赠送金额',
    await bonusStored()
  );
  await api('POST', '/api/user/', rootToken, {
    username: 'oldbonus',
    password: 'oldbonus-pass-1'
  });
  const oldBonus = (await login('oldbonus', 'oldbonus-pass-1')).data;
  const oldBonusRow = (await api('GET', '/api/user/' + oldBonus?.id, rootToken))
    .data;
  check(
    oldBonusRow?.quota === DOLLAR / 2,
    '旧后端上之后新建的账号余额是 $0.50',
    oldBonusRow?.quota
  );
  await api('PUT', '/api/option/', rootToken, {
    key: 'QuotaForNewUser',
    value: '0'
  });
  check((await bonusStored()) === '0', '（收尾）注册赠送额度改回 0');

  await admin.goto(WEB + '/dashboard/log');
  await admin.wait(
    `__q.rows().length >= 1 && __q.rows()[0].length > 3`,
    '管理员的日志'
  );
  check(
    (await admin.js(`__q.all('input').map((i) => i.placeholder)`)).includes(
      'Search Channel ID...'
    ),
    '管理员的日志页仍然有按渠道、按用户名的搜索'
  );
  check(
    (await admin.js('__q.headers()')).includes('Channel'),
    '管理员的日志页仍然有渠道一列'
  );
  const errors = admin.errors.filter(
    (text) => !/Failed to load resource|favicon/.test(text)
  );
  check(
    errors.length === 0,
    '页面里没有脚本异常和 console.error',
    errors.slice(0, 4)
  );
});

console.log(`\n通过 ${passed} 项，失败 ${failed.length} 项`);
for (const what of failed) console.log('  FAIL  ' + what);
browser.close();
process.exit(failed.length ? 1 : 0);
