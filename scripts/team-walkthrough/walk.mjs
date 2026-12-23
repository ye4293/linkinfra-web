// 团队功能的界面走查：真实的后端（临时库）、真实的前端构建、无头 Chrome。
// 先运行 launch.py（用法见它的开头），再运行 node walk.mjs。每次要用新启动的环境（库里只有 root）。
// 结束时打印通过和失败的项数，有失败时退出码是 1；截图在运行目录里。
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Browser, readState, sleep } from './cdp.mjs';

const current = readState();
const API = `http://127.0.0.1:${current.ports.backend}`;
const WEB = `http://127.0.0.1:${current.ports.frontend}`;
const UPSTREAM = `http://127.0.0.1:${current.ports.upstream}`;
const SHOTS = current.run_dir;
const DOLLAR = 500000;

// ---------------------------------------------------------------- 检查项

let passed = 0;
const failed = [];
function check(condition, what, detail) {
  if (condition) {
    passed++;
    console.log('  ok    ' + what);
  } else {
    failed.push(what);
    const text = detail === undefined ? '' : '  <- ' + JSON.stringify(detail);
    console.log('  FAIL  ' + what + text.slice(0, 700));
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

// 额度显示成美元，至少两位小数，最多六位（与界面的写法各自独立实现）
function usd(quota) {
  const text = Math.abs(quota / DOLLAR).toFixed(6);
  const trimmed = text.replace(/0{1,4}$/, '');
  return (quota < 0 ? '-$' : '$') + trimmed;
}

// ---------------------------------------------------------------- 后端接口（准备数据、核对结果）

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

let rootToken;
const adminUser = async (id) =>
  (await api('GET', '/api/user/' + id, rootToken)).data;

// ---------------------------------------------------------------- 页面操作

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
const nav = (page) => page.js('__q.nav()');
const inDialog = (selector) =>
  `__q.dialog()?.querySelector(${JSON.stringify(selector)})`;
const dialogButton = (text) =>
  `__q.byText('button', ${JSON.stringify(text)}, __q.dialog())`;
const dialogText = (page) => page.js('__q.text(__q.dialog())');
const noDialog = (page) => page.wait('!__q.dialog()', '弹窗关闭');
async function openRowMenu(page, username, label = `Actions for ${username}`) {
  await page.click(
    `document.querySelector('button[aria-label="${label}"]')`,
    username + ' 的操作菜单'
  );
  await page.wait(`__q.menuItems().length > 0`, '菜单打开');
}
async function rowAction(page, username, item) {
  await openRowMenu(page, username);
  await page.click(`__q.menuItem(${JSON.stringify(item)})`, item);
}
// 日志表格里的消费记录（成员的日志里还有划拨、收回、重置密码这些系统和管理类的记录）
const CALLS = `__q.rows().filter((cells) => cells.some((cell) => cell.includes('gpt-3.5-turbo')))`;
// 服务端渲染出来的控制台首页里，侧栏有没有团队入口（不是浏览器里补出来的）
const ssrHasTeamLink = (page) =>
  page.js(
    `fetch('/dashboard', { credentials: 'include', cache: 'no-store' }).then((r) => r.text()).then((html) => /<a[^>]*href="\\/dashboard\\/team"/.test(html))`
  );
const ssrHasBillingLink = (page) =>
  page.js(
    `fetch('/dashboard', { credentials: 'include', cache: 'no-store' }).then((r) => r.text()).then((html) => /<a[^>]*href="\\/dashboard\\/(?:topup|orders|referrals)"/.test(html))`
  );
const hintCookie = (page) =>
  page.js(
    `(document.cookie.split('; ').find((c) => c.startsWith('linkinfra-team-nav=')) || '').split('=')[1] || null`
  );
const setHintCookie = (page, value) =>
  page.js(
    value === null
      ? `document.cookie = 'linkinfra-team-nav=; Path=/; Max-Age=0'`
      : `document.cookie = 'linkinfra-team-nav=${value}; Path=/; Max-Age=3600; SameSite=Lax'`
  );
const waitToast = (page, text) =>
  page.wait(
    `__q.toasts().some((t) => t.includes(${JSON.stringify(text)}))`,
    '提示：' + text
  );
const waitBody = (page, text, timeout) =>
  page.wait(
    `__q.body().includes(${JSON.stringify(text)})`,
    '页面出现：' + text,
    timeout
  );

// ================================================================ 准备

let ownerId, plainId, ownerToken;
await section('准备账号和渠道（直接调后端）', async () => {
  const root = await login('root', '12345678');
  check(root.ok, 'root 登录', root.json);
  rootToken = root.data.access_token;
  for (const name of ['owner', 'plain']) {
    const created = await api('POST', '/api/user/', rootToken, {
      username: name,
      password: name + '-pass-1',
      display_name: name === 'owner' ? 'Owner' : 'Plain'
    });
    check(created.ok, '创建用户 ' + name, created.json);
  }
  const owner = await login('owner', 'owner-pass-1');
  ownerId = owner.data.id;
  ownerToken = owner.data.access_token;
  plainId = (await login('plain', 'plain-pass-1')).data.id;
  check(
    (
      await api('PUT', '/api/user/', rootToken, {
        id: ownerId,
        quota: 10 * DOLLAR
      })
    ).ok,
    '给 owner 10 美元'
  );
  const channel = await api('POST', '/api/channel/', rootToken, {
    type: 1,
    name: 'mock-upstream',
    key: 'sk-mock',
    base_url: UPSTREAM,
    models: 'gpt-3.5-turbo',
    group: 'Start,Build,Scale,Enterprise',
    status: 1
  });
  check(channel.ok, '创建指向模拟上游的渠道', channel.json);
  const self = (await api('GET', '/api/user/self', ownerToken)).data;
  check(
    self.group === 'Start' &&
      self.sub_user_seat_limit === 2 &&
      self.sub_user_seats_used === 0,
    'owner 在 Start 等级：2 个席位，还没有成员',
    {
      group: self.group,
      limit: self.sub_user_seat_limit,
      used: self.sub_user_seats_used
    }
  );
});

// ================================================================ 主账号

const ownerContext = await browser.newContext();
const owner = await browser.newPage(ownerContext);
let alicePassword = '';
let aliceId, bobId;

await section('主账号：菜单和空的团队页', async () => {
  await signIn(owner, 'owner', 'owner-pass-1');
  await owner.wait(`__q.nav().includes('Team')`, '侧栏出现 Team');
  const items = await nav(owner);
  check(
    ['Top up', 'Orders & receipts', 'Referrals', 'Team'].every((name) =>
      items.includes(name)
    ),
    '侧栏有三个财务入口和 Team',
    items
  );
  check(
    !items.includes('User') && !items.includes('Channel'),
    '普通用户看不到管理员的菜单',
    items
  );
  await owner.click(`__q.byText('aside nav a', 'Team')`, '侧栏的 Team');
  await owner.wait(`location.pathname === '/dashboard/team'`, '进入团队页');
  await waitBody(owner, 'Seats 0 / 2');
  const text = await body(owner);
  check(
    text.includes("Members' balance $0.00"),
    '成员余额合计 $0.00',
    text.slice(0, 400)
  );
  check(text.includes('Your balance $10.00'), '主账号余额 $10.00');
  check(text.includes('No results found.'), '成员列表为空');
  check(
    await owner.js(`!__q.byText('button', 'Add member').disabled`),
    '可以添加成员'
  );
  check(
    JSON.stringify(
      await owner.js(
        `__q.all('nav[aria-label="Team sections"] a').map((a) => [__q.text(a), a.getAttribute('aria-current')])`
      )
    ) ===
      JSON.stringify([
        ['Members', 'page'],
        ['Member usage', null],
        ['Balance history', null]
      ]),
    '三个页面的切换，当前是 Members'
  );
  await owner.screenshot(SHOTS + '/01-team-empty.png');

  // 团队入口的提示：读到资料之后写进 cookie，下一次服务端渲染出来的侧栏里就有 Team
  check(
    (await hintCookie(owner)) === ownerId + '.1',
    '读到资料后记下了提示（cookie）',
    await hintCookie(owner)
  );
  check(
    await ssrHasTeamLink(owner),
    '服务端渲染出来的侧栏里已经有 Team（整页刷新时菜单不会跳）'
  );
  await setHintCookie(owner, null);
  check(!(await ssrHasTeamLink(owner)), '没有提示时服务端不渲染 Team');
  await setHintCookie(owner, plainId + '.1');
  check(!(await ssrHasTeamLink(owner)), '别的账号留下的提示不起作用');
  await setHintCookie(owner, 'garbage');
  check(!(await ssrHasTeamLink(owner)), '格式不对的提示不起作用');
  // 整页重新打开：先没有 Team，读到资料后出现，并重新记下提示
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(`__q.nav().includes('Team')`, '读到资料后 Team 出现');
  await owner.wait(
    `document.cookie.includes('linkinfra-team-nav=${ownerId}.1')`,
    '提示被重新写入'
  );
  check(true, '提示丢了或写坏了之后会自己恢复');
});

await section('主账号：新建成员（校验、生成密码、初始余额）', async () => {
  await owner.click(`__q.byText('button', 'Add member')`);
  await owner.wait(`!!__q.dialog()`, '新建弹窗');
  // 什么都不填就提交
  await owner.click(dialogButton('Create member'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('Username is required.')`,
    '用户名必填的提示'
  );
  let text = await dialogText(owner);
  check(
    text.includes('Password must be 8 to 20 characters.'),
    '密码长度的提示',
    text
  );
  check(
    (await api('GET', '/api/sub-user/', ownerToken)).data.total === 0,
    '没有通过校验时没有创建任何成员'
  );

  // 不合规范的输入
  await owner.fill(inDialog('#member-username'), 'a@b');
  await owner.wait(
    `__q.text(__q.dialog()).includes("Username cannot contain '@' or whitespace.")`,
    '用户名不能带 @'
  );
  await owner.fill(inDialog('#member-username'), 'alice');
  await owner.fill(inDialog('#member-initial-balance'), '1e3');
  await owner.wait(
    `__q.text(__q.dialog()).includes('Enter a plain number')`,
    '金额写法的提示'
  );
  await owner.fill(inDialog('#member-initial-balance'), '50');
  await owner.wait(
    `__q.text(__q.dialog()).includes('This is more than your available balance.')`,
    '初始余额不能超过主账号余额'
  );
  await owner.fill(inDialog('#member-initial-balance'), '2');

  // 生成密码：生成后是明文显示的
  await owner.click(dialogButton('Generate'));
  await owner.wait(
    `${inDialog('#member-password')}.value.length === 16`,
    '生成 16 位密码'
  );
  alicePassword = await owner.js(`${inDialog('#member-password')}.value`);
  check(
    (await owner.js(`${inDialog('#member-password')}.type`)) === 'text',
    '生成的密码以明文显示'
  );
  await owner.screenshot(SHOTS + '/02-create-dialog.png');
  await owner.click(dialogButton('Create member'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('Member created')`,
    '创建成功'
  );
  text = await dialogText(owner);
  check(
    text.includes(
      'alice can sign in now. $2.00 was moved from your balance to theirs.'
    ),
    '成功页说明了划拨的金额',
    text
  );
  check(
    text.includes(alicePassword) && text.includes(WEB + '/sign-in'),
    '成功页显示登录地址和密码'
  );
  await owner.screenshot(SHOTS + '/03-create-done.png');
  await owner.click(dialogButton('Done'));
  await noDialog(owner);
  await waitBody(owner, 'Seats 1 / 2');
  const row = await owner.js(`__q.cells('alice')`);
  check(
    row &&
      row[1] === 'Active' &&
      row[2] === '$2.00' &&
      row[3] === '$0.00' &&
      row[4] === '0',
    '列表里的 alice：正常、余额 $2.00',
    row
  );
  text = await body(owner);
  check(
    text.includes('Your balance $8.00') &&
      text.includes("Members' balance $2.00"),
    '主账号余额 $8.00，成员余额合计 $2.00'
  );

  // 生成的密码真的能登录
  const aliceLogin = await login('alice', alicePassword);
  check(
    aliceLogin.ok && aliceLogin.data.parent_id === ownerId,
    '弹窗里显示的密码可以登录，账号挂在 owner 名下',
    aliceLogin.json
  );
  aliceId = aliceLogin.data.id;

  // 第二个成员：有显示名，没有初始余额；再打开弹窗时上一次填的内容不在了
  await owner.click(`__q.byText('button', 'Add member')`);
  await owner.wait(`!!__q.dialog()`, '新建弹窗');
  check(
    (await owner.js(
      `[${inDialog('#member-username')}.value, ${inDialog(
        '#member-password'
      )}.value, ${inDialog('#member-initial-balance')}.value].join('|')`
    )) === '||',
    '再次打开时是一张空表（上一次的密码没有留下）'
  );
  await owner.fill(inDialog('#member-username'), 'bob');
  await owner.fill(inDialog('#member-display-name'), 'Bob B');
  await owner.fill(inDialog('#member-password'), 'bob-pass-01');
  await owner.click(dialogButton('Create member'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('Member created')`,
    '创建成功'
  );
  check(
    (await dialogText(owner)).includes(
      'Their balance is $0.00 until you allocate some.'
    ),
    '没有初始余额时的说明'
  );
  await owner.click(dialogButton('Done'));
  await noDialog(owner);
  await waitBody(owner, 'Seats 2 / 2');
  check(
    (await owner.js(`__q.text(__q.row('bob'))`)).includes('Bob B'),
    '列表里显示 bob 的显示名'
  );
  check(
    await owner.js(`__q.byText('button', 'Add member').disabled`),
    '席位满了之后不能再添加'
  );
  check((await body(owner)).includes('All seats are in use.'), '提示席位已满');
  bobId = (await login('bob', 'bob-pass-01')).data.id;
  await owner.screenshot(SHOTS + '/04-members.png');
});

await section('主账号：划拨', async () => {
  await rowAction(owner, 'bob', 'Allocate balance');
  await owner.wait(
    `__q.text(__q.dialog()).includes('Move balance from your account to bob.')`,
    '划拨弹窗'
  );
  let text = await dialogText(owner);
  check(
    text.includes('Your balance $8.00') &&
      text.includes("Member's balance $0.00"),
    '弹窗里显示两边的余额',
    text
  );
  // 划拨结果不明时提示“可能已经搬过了”，不能让主账号照“请重试”再点一次
  check(!text.includes('Please try again.'), '说明里没有“请重试”这类说法');
  check(
    !(await owner.js(`!!${inDialog('#quota-all')}`)),
    '划拨时没有“全部”这个选项'
  );
  await owner.click(dialogButton('Allocate'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('Enter an amount.')`,
    '没有填金额的提示'
  );
  await owner.fill(inDialog('#quota-amount'), '100');
  await owner.click(dialogButton('Allocate'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('This is more than your available balance.')`,
    '超过余额的提示'
  );
  check((await adminUser(bobId)).quota === 0, '被拦住的划拨没有发到后端');
  await owner.fill(inDialog('#quota-amount'), '1.5');
  await owner.screenshot(SHOTS + '/05-allocate-dialog.png');
  // 连着点两次确认按钮（两次真实的鼠标点击，中间不等待）：只能划拨一次
  const allocateButton = await owner.js(`(() => {
    const r = ${dialogButton('Allocate')}.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  await owner.mouse(allocateButton.x, allocateButton.y);
  await owner.mouse(allocateButton.x, allocateButton.y);
  await waitToast(owner, '$1.50 allocated to bob.');
  await noDialog(owner);
  await sleep(500);
  const bobTransfers = await api(
    'GET',
    '/api/sub-user/transfers?user_id=' + bobId,
    ownerToken
  );
  check(
    bobTransfers.data.total === 1 &&
      bobTransfers.data.list[0].quota === 1.5 * DOLLAR,
    '连点两次确认按钮只划拨了一次',
    bobTransfers.data
  );

  await owner.wait(
    `(__q.cells('bob') || [])[2] === '$1.50'`,
    '列表里 bob 的余额变成 $1.50'
  );
  text = await body(owner);
  check(
    text.includes('Your balance $6.50') &&
      text.includes("Members' balance $3.50"),
    '主账号 $6.50，成员合计 $3.50',
    text.slice(0, 300)
  );
  check(
    (await adminUser(ownerId)).quota === 6.5 * DOLLAR &&
      (await adminUser(bobId)).quota === 1.5 * DOLLAR,
    '后端的余额一致'
  );
});

// 成员用自己的 API key 发几次请求，产生调用日志和消费
let aliceKey, bobKey;
await section('成员发请求（经过转发，到模拟上游）', async () => {
  const call = async (key) => {
    const response = await fetch(API + '/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [{ role: 'user', content: 'hi' }]
      })
    });
    return response.status;
  };
  const keyOf = async (username, password, name) => {
    const token = (await login(username, password)).data.access_token;
    const created = await api('POST', '/api/token/', token, {
      name,
      expired_time: -1,
      unlimited_quota: true
    });
    return 'sk-' + created.data.key;
  };
  aliceKey = await keyOf('alice', alicePassword, 'alice-key');
  bobKey = await keyOf('bob', 'bob-pass-01', 'bob-key');
  const statuses = [
    await call(aliceKey),
    await call(aliceKey),
    await call(bobKey)
  ];
  check(statuses.join() === '200,200,200', '三次请求都成功', statuses);
  // 扣费是请求结束后异步落库的，等它
  for (let i = 0; i < 50; i++) {
    if (
      (await adminUser(aliceId)).request_count === 2 &&
      (await adminUser(bobId)).request_count === 1
    )
      break;
    await sleep(200);
  }
  const [alice, bob] = [await adminUser(aliceId), await adminUser(bobId)];
  check(
    alice.used_quota > 0 && alice.quota === 2 * DOLLAR - alice.used_quota,
    'alice 扣的是自己的余额',
    { quota: alice.quota, used: alice.used_quota }
  );
  check(
    bob.used_quota > 0 && alice.used_quota === 2 * bob.used_quota,
    'alice 两次、bob 一次，单次费用相同',
    { alice: alice.used_quota, bob: bob.used_quota }
  );
  check(
    (await adminUser(ownerId)).quota === 6.5 * DOLLAR,
    '主账号的余额没有因为成员的请求变化'
  );
});

await section('主账号：成员用量页', async () => {
  const [alice, bob] = [await adminUser(aliceId), await adminUser(bobId)];
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(
    `(__q.cells('alice') || [])[4] === '2'`,
    'alice 的请求数是 2'
  );
  const row = await owner.js(`__q.cells('alice')`);
  check(
    row[2] === usd(alice.quota) && row[3] === usd(alice.used_quota),
    '成员列表里的余额和累计消费与后端一致',
    [row, usd(alice.quota), usd(alice.used_quota)]
  );
  check(
    (await body(owner)).includes(
      "Members' balance " + usd(alice.quota + bob.quota)
    ),
    '成员余额合计与后端一致'
  );

  // 从成员的操作菜单进入：带着成员筛选
  await rowAction(owner, 'alice', 'View usage');
  await owner.wait(
    `location.pathname === '/dashboard/team/logs' && new URLSearchParams(location.search).get('member') === '${aliceId}'`,
    '进入用量页并带上 member 参数'
  );
  await waitBody(
    owner,
    'Spend of this member in the selected period ' + usd(alice.used_quota)
  );
  await owner.wait(`${CALLS}.length === 2`, '两条调用日志');
  let rows = await owner.js(`__q.rows()`);
  check(
    rows.length > 2 && rows.every((cells) => cells.includes('alice')),
    '都是 alice 的日志（两次调用，加上划拨的记录）',
    rows.map((cells) => cells.slice(1, 5))
  );
  const headers = await owner.js(`__q.headers()`);
  check(
    headers.includes('User') &&
      !headers.includes('Channel') &&
      !headers.includes('Details'),
    '有用户列，没有渠道和详情两列',
    headers
  );
  check(!(await body(owner)).includes('mock-upstream'), '看不到渠道名');
  check(
    (
      await owner.js(
        `__q.all('input').map((i) => i.placeholder).filter(Boolean)`
      )
    ).join('|') ===
      'Search Token Name...|Search Model Name...|Search X-Request-ID...|Search X-Response-ID...',
    '没有按渠道、按用户名搜索的输入框',
    await owner.js(`__q.all('input').map((i) => i.placeholder)`)
  );
  await owner.screenshot(SHOTS + '/06-usage-member.png');

  // 取消成员筛选：全部成员
  await owner.click(`__q.hasText('button', 'Member')`, '成员筛选');
  await owner.click(`__q.option('alice')`, '取消选择 alice');
  await owner.wait(
    `!new URLSearchParams(location.search).get('member')`,
    'member 参数去掉'
  );
  await waitBody(
    owner,
    'Spend of all members in the selected period ' +
      usd(alice.used_quota + bob.used_quota)
  );
  await owner.wait(`${CALLS}.length === 3`, '三条调用日志');
  rows = await owner.js(CALLS);
  check(
    rows.filter((cells) => cells.includes('bob')).length === 1,
    '其中一条是 bob 的'
  );
  await owner.press('Escape');

  // 展开一行：成员的日志明细里没有渠道链路
  await owner.click(`__q.all('tbody tr')[0].querySelector('td')`, '展开第一行');
  await sleep(500);
  const text = await body(owner);
  check(
    !/admin_info|adminInfo|mock-upstream|billing_tag/.test(text),
    '展开的明细里没有渠道链路和计费标签'
  );

  // 导出：只有当前页，没有“导出全部”
  await owner.click(`__q.hasText('button', 'Export')`, '导出');
  await owner.wait(`__q.menuItems().length > 0`, '导出菜单');
  const items = await owner.js(`__q.menuItems()`);
  check(
    items.length === 1 && items[0].startsWith('Export current page'),
    '只提供导出当前页',
    items
  );
  await owner.press('Escape');

  // 每页条数不超过接口的上限；地址栏里更大的值按上限请求
  owner.requests.length = 0;
  await owner.goto(WEB + '/dashboard/team/logs?limit=500');
  await owner.wait(`${CALLS}.length === 3`, '三条调用日志');
  const logRequest = owner.requests.find(([, url]) =>
    url.includes('/api/sub-user/logs?')
  );
  check(
    logRequest && new URL(logRequest[1]).searchParams.get('pagesize') === '100',
    '地址栏里 limit=500 时按 100 请求',
    logRequest
  );
  check(
    new URL(logRequest[1]).origin === API,
    '日志是浏览器直接向后端请求的（与用量记录页相同）'
  );

  // 时间范围超过 31 天且没有选成员：后端拒绝，页面显示原因
  const now = Math.floor(Date.now() / 1000);
  await owner.goto(
    `${WEB}/dashboard/team/logs?start_timestamp=${
      now - 40 * 86400
    }&end_timestamp=${now}`
  );
  await waitBody(
    owner,
    'The time range cannot exceed 31 days when viewing all members.'
  );
  check(
    (await body(owner)).includes(
      'Spend of all members in the selected period -'
    ),
    '合计显示为 -，不是 $0.00'
  );
  // 选了成员之后同样的范围可以查
  await owner.goto(
    `${WEB}/dashboard/team/logs?member=${bobId}&start_timestamp=${
      now - 40 * 86400
    }&end_timestamp=${now}`
  );
  await owner.wait(
    `${CALLS}.length === 1 && __q.rows().every((cells) => cells.includes('bob'))`,
    'bob 的一条调用日志'
  );
  check(
    !(await body(owner)).includes('cannot exceed 31 days'),
    '选了成员后没有时间范围的限制'
  );

  // 别人的账号 id 放进地址栏：查不到，不会显示别人的日志
  await owner.goto(`${WEB}/dashboard/team/logs?member=${plainId}`);
  await waitBody(owner, 'Member not found.');
  check(
    (await owner.js(`__q.rows().length`)) <= 1 &&
      (await body(owner)).includes('No results found.'),
    '不是自己成员的 id：没有任何日志'
  );
});

await section('主账号：收回', async () => {
  const before = await adminUser(aliceId);
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(`!!__q.row('alice')`, '成员列表');
  await rowAction(owner, 'alice', 'Reclaim balance');
  await owner.wait(
    `__q.text(__q.dialog()).includes('Move balance from alice back to your account.')`,
    '收回弹窗'
  );
  check(
    (await dialogText(owner)).includes("Member's balance " + usd(before.quota)),
    '弹窗里是 alice 当前的余额'
  );
  await owner.fill(inDialog('#quota-amount'), '5');
  await owner.click(dialogButton('Reclaim'));
  await owner.wait(
    `__q.text(__q.dialog()).includes("This is more than the member's balance.")`,
    '超过成员余额的提示'
  );
  await owner.fill(inDialog('#quota-amount'), '0.95');
  await owner.click(dialogButton('Reclaim'));
  await waitToast(owner, '$0.95 reclaimed from alice.');
  await noDialog(owner);
  await owner.wait(
    `(__q.cells('alice') || [])[2] === '${usd(before.quota - 0.95 * DOLLAR)}'`,
    'alice 的余额减少 0.95'
  );
  check((await adminUser(ownerId)).quota === 7.45 * DOLLAR, '主账号余额 7.45');

  // 全部收回
  await rowAction(owner, 'alice', 'Reclaim balance');
  await owner.wait(`!!${inDialog('#quota-all')}`, '收回弹窗');
  await owner.click(inDialog('#quota-all'), '全部收回');
  await owner.wait(
    `${inDialog('#quota-amount')}.disabled`,
    '勾选后金额输入框不可用'
  );
  await owner.screenshot(SHOTS + '/07-reclaim-all.png');
  await owner.click(dialogButton('Reclaim'));
  const rest = before.quota - 0.95 * DOLLAR;
  await waitToast(owner, usd(rest) + ' reclaimed from alice.');
  await noDialog(owner);
  await owner.wait(
    `(__q.cells('alice') || [])[2] === '$0.00'`,
    'alice 的余额是 $0.00'
  );
  const [ownerRow, aliceRow] = [
    await adminUser(ownerId),
    await adminUser(aliceId)
  ];
  check(
    aliceRow.quota === 0 && ownerRow.quota === 7.45 * DOLLAR + rest,
    '后端：alice 为 0，钱回到主账号',
    { owner: ownerRow.quota, alice: aliceRow.quota }
  );
  check(
    (await body(owner)).includes('Your balance ' + usd(ownerRow.quota)),
    '页面上的主账号余额一致'
  );

  // 没有余额时再全部收回：后端拒绝，弹窗里显示原因
  await rowAction(owner, 'alice', 'Reclaim balance');
  await owner.click(inDialog('#quota-all'), '全部收回');
  await owner.click(dialogButton('Reclaim'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('This member has no balance to reclaim.')`,
    '没有余额可收回的提示'
  );
  await owner.click(dialogButton('Cancel'));
  await noDialog(owner);
});

await section('主账号：余额流水页', async () => {
  await rowAction(owner, 'alice', 'View balance history');
  await owner.wait(
    `location.pathname === '/dashboard/team/transfers' && new URLSearchParams(location.search).get('member') === '${aliceId}'`,
    '进入流水页并带上 member 参数'
  );
  await owner.wait(`__q.rows().length === 3`, 'alice 的三条流水');
  let rows = await owner.js(`__q.rows()`);
  check(
    JSON.stringify(rows.map((cells) => cells.slice(1, 5))) ===
      JSON.stringify([
        ['alice', 'Reclaimed', rows[0][3], '+' + rows[0][3]],
        ['alice', 'Reclaimed', '$0.95', '+$0.95'],
        ['alice', 'Allocated', '$2.00', '-$2.00']
      ]),
    '新的在前：两次收回（对主账号是 +），一次划拨（-）',
    rows
  );
  check(
    (await owner.js(`__q.headers()`)).join('|') ===
      'Time|Member|Type|Transfer amount|Effect on your balance|Note',
    '表头',
    await owner.js(`__q.headers()`)
  );
  // 去掉成员筛选，按类型筛选
  await owner.click(`__q.hasText('button', 'Member')`, '成员筛选');
  await owner.click(`__q.option('alice')`, '取消选择 alice');
  await owner.wait(`__q.rows().length === 4`, '全部四条流水');
  await owner.press('Escape');
  await sleep(400); // 等成员筛选的浮层收起来
  await owner.click(`__q.byText('button', 'Type')`, '类型筛选');
  await owner.wait(
    `__q.all('[cmdk-item]').map((el) => __q.text(el)).join('|') === 'Allocated|Reclaimed|Returned after removal|Overdraft covered|Refund clawback'`,
    '五种流水类型'
  );
  check(true, '五种流水类型');
  await owner.click(`__q.option('Allocated')`, '只看划拨');
  await owner.wait(
    `__q.rows().length === 2 && __q.rows().every((cells) => cells[2] === 'Allocated')`,
    '两条划拨'
  );
  rows = await owner.js(`__q.rows()`);
  check(
    rows.map((cells) => cells[1] + ' ' + cells[3]).join('|') ===
      'bob $1.50|alice $2.00',
    '划拨给 bob 和 alice 的两笔',
    rows
  );
  await owner.press('Escape');
  await owner.screenshot(SHOTS + '/08-transfers.png');
  await owner.click(`__q.byText('button', 'Reset Filters')`, '重置筛选');
  await owner.wait(
    `__q.rows().length === 4 && !/member=|type=|timestamp=/.test(location.search)`,
    '重置后回到全部流水'
  );
  check(true, '重置筛选后回到全部四条流水');
});

await section('主账号：禁用、启用、改显示名、重置密码', async () => {
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(`!!__q.row('bob')`, '成员列表');
  // 禁用要确认；取消不生效
  await rowAction(owner, 'bob', 'Disable');
  await owner.wait(
    `__q.text(__q.dialog()).includes('Disable bob?')`,
    '确认弹窗'
  );
  check(
    (await dialogText(owner)).includes(
      'Their API keys and console access stop working immediately.'
    ),
    '说明了禁用的后果'
  );
  await owner.click(dialogButton('Cancel'));
  await noDialog(owner);
  check((await adminUser(bobId)).status === 1, '取消后没有禁用');
  await rowAction(owner, 'bob', 'Disable');
  await owner.click(dialogButton('Continue'));
  await waitToast(owner, 'bob is disabled.');
  await owner.wait(
    `(__q.cells('bob') || [])[1] === 'Disabled'`,
    '列表里 bob 是已禁用'
  );
  check(!(await login('bob', 'bob-pass-01')).ok, '禁用后 bob 不能登录');
  check((await body(owner)).includes('Seats 2 / 2'), '禁用的成员仍然占着席位');
  // 启用不用确认
  await openRowMenu(owner, 'bob');
  check(
    (await owner.js(`__q.menuItems()`)).includes('Enable'),
    '已禁用的成员菜单里是 Enable'
  );
  await owner.click(`__q.menuItem('Enable')`);
  await waitToast(owner, 'bob is enabled.');
  await owner.wait(
    `(__q.cells('bob') || [])[1] === 'Active'`,
    '列表里 bob 恢复正常'
  );
  check((await login('bob', 'bob-pass-01')).ok, '启用后 bob 可以登录');

  // 改显示名：不能为空
  await rowAction(owner, 'bob', 'Edit display name');
  await owner.wait(
    `${inDialog('#edit-member-display-name')}?.value === 'Bob B'`,
    '改名弹窗里是当前的显示名'
  );
  await owner.fill(inDialog('#edit-member-display-name'), '');
  await owner.wait(
    `__q.text(__q.dialog()).includes('Display name cannot be empty.') && ${dialogButton(
      'Save'
    )}.disabled`,
    '显示名不能为空，保存不可用'
  );
  await owner.fill(inDialog('#edit-member-display-name'), 'Robert');
  await owner.click(dialogButton('Save'));
  await waitToast(owner, 'Display name updated.');
  await owner.wait(
    `__q.text(__q.row('bob')).includes('Robert')`,
    '列表里是新的显示名'
  );

  // 重置密码
  const oldToken = (await login('alice', alicePassword)).data.access_token;
  await rowAction(owner, 'alice', 'Reset password');
  await owner.wait(`!!${inDialog('#reset-member-password')}`, '重置密码弹窗');
  await owner.fill(inDialog('#reset-member-password'), 'short');
  await owner.click(dialogButton('Reset password'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('Password must be 8 to 20 characters.')`,
    '密码太短的提示'
  );
  check((await login('alice', alicePassword)).ok, '被拦住的重置没有改密码');
  await owner.fill(inDialog('#reset-member-password'), 'alice-new-pass');
  await owner.click(dialogButton('Reset password'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('Password updated')`,
    '重置成功'
  );
  check(
    (await dialogText(owner)).includes('alice-new-pass'),
    '成功页显示新密码'
  );
  await owner.click(dialogButton('Done'));
  await noDialog(owner);
  check(
    !(await login('alice', alicePassword)).ok &&
      (await login('alice', 'alice-new-pass')).ok,
    '只有新密码能登录'
  );
  check(
    !(await api('GET', '/api/user/self', oldToken)).ok,
    '旧的控制台登录失效'
  );
  check(
    (
      await fetch(API + '/v1/models', {
        headers: { Authorization: 'Bearer ' + aliceKey }
      })
    ).status === 200,
    'API key 不受影响'
  );
  alicePassword = 'alice-new-pass';
});

await section('主账号：搜索和状态筛选', async () => {
  owner.requests.length = 0;
  await owner.goto(WEB + '/dashboard/team?limit=500');
  await owner.wait(`__q.rows().length === 2`, '两个成员');
  const listRequest = owner.requests.find(
    ([method, url]) =>
      method === 'GET' && new URL(url).pathname === '/api/sub-user'
  );
  check(
    listRequest &&
      new URL(listRequest[1]).searchParams.get('pagesize') === '100',
    '地址栏里 limit=500 时成员列表按 100 请求',
    listRequest
  );
  check(new URL(listRequest[1]).origin === WEB, '成员列表经过本站的代理');
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(`__q.rows().length === 2`, '两个成员');
  await owner.fill(
    `document.querySelector('input[placeholder="Search members..."]')`,
    'bo'
  );
  await owner.press('Enter');
  await owner.wait(
    `__q.rows().length === 1 && !!__q.row('bob')`,
    '搜索 bo 只剩 bob'
  );
  check(
    (await owner.js('location.search')).includes('q=bo'),
    '搜索词在地址栏里'
  );
  check((await body(owner)).includes('Seats 2 / 2'), '搜索不影响席位的统计');
  await owner.click(`__q.byText('button', 'Reset Filters')`);
  await owner.wait(`__q.rows().length === 2`, '重置后两个成员');
  // 按显示名搜索
  await owner.fill(
    `document.querySelector('input[placeholder="Search members..."]')`,
    'Robert'
  );
  await owner.press('Enter');
  await owner.wait(
    `__q.rows().length === 1 && !!__q.row('bob')`,
    '按显示名也能搜到'
  );
  await owner.click(`__q.byText('button', 'Reset Filters')`);
  await owner.wait(`__q.rows().length === 2`, '重置后两个成员');
  await owner.click(`__q.byText('button', 'Status')`, '状态筛选');
  await owner.click(`__q.option('Disabled')`);
  await owner.wait(
    `__q.body().includes('No results found.')`,
    '没有已禁用的成员'
  );
  await owner.press('Escape');
  await owner.click(`__q.byText('button', 'Reset Filters')`);
  await owner.wait(`__q.rows().length === 2`, '重置后两个成员');
});

let drawerWarnings = [];
await section('主账号：中文界面和手机宽度', async () => {
  await owner.js(
    `document.cookie = 'linkinfra-locale=zh; Path=/; Max-Age=3600'; localStorage.setItem('ezlink-locale-v2', 'zh')`
  );
  try {
    await owner.goto(WEB + '/dashboard/team');
    await waitBody(owner, '席位 2 / 2');
    let text = await body(owner);
    for (const word of [
      '团队',
      '成员余额合计',
      '你的余额',
      '添加成员',
      '席位已满。',
      '累计消费',
      '成员用量',
      '余额流水'
    ])
      check(text.includes(word), '中文：' + word);
    check(
      (await owner.js(`__q.cells('bob')`))[1] === '正常',
      '状态显示为“正常”'
    );
    await openRowMenu(owner, 'bob', 'bob 的操作');
    check(
      (await owner.js(`__q.menuItems()`)).join('|') ===
        '划拨余额|收回余额|查看用量|查看余额流水|修改显示名|重置密码|禁用|删除成员',
      '操作菜单是中文',
      await owner.js(`__q.menuItems()`)
    );
    await owner.click(`__q.menuItem('划拨余额')`);
    await owner.wait(
      `__q.text(__q.dialog()).includes('把余额从你的账号划拨给 bob。')`,
      '划拨弹窗是中文'
    );
    // 后端返回的英文提示也翻译了
    await owner.fill(inDialog('#quota-amount'), '1');
    // 让前端的余额检查通过、由后端拒绝：页面上还是原来的余额，后端的余额先改小。
    // （不能改成 0：管理员的更新接口按非零字段更新，0 写不进去。）
    const saved = (await adminUser(ownerId)).quota;
    await api('PUT', '/api/user/', rootToken, { id: ownerId, quota: 1000 });
    check(
      (await adminUser(ownerId)).quota === 1000,
      '后端的主账号余额已经改小'
    );
    await owner.click(dialogButton('划拨'));
    await owner.wait(
      `__q.text(__q.dialog()).includes('你的余额不足。')`,
      '后端的“余额不足”显示为中文'
    );
    check(true, '后端返回的提示显示为中文，弹窗没有关闭');
    await api('PUT', '/api/user/', rootToken, { id: ownerId, quota: saved });
    await owner.click(dialogButton('取消'));
    await noDialog(owner);
    await owner.screenshot(SHOTS + '/09-zh.png');
    await owner.goto(WEB + '/dashboard/team/transfers');
    await owner.wait(`__q.rows().length === 4`, '流水');
    check(
      (await owner.js(`__q.headers()`)).join('|') ===
        '时间|成员|类型|金额|对你余额的影响|备注',
      '流水表头是中文',
      await owner.js(`__q.headers()`)
    );
    check(
      (await owner.js(`__q.rows().map((cells) => cells[2])`)).join('|') ===
        '收回|收回|划拨|划拨',
      '流水类型是中文'
    );

    // 手机宽度：三个页面都没有横向溢出
    await owner.setViewport(390, 844, true);
    for (const pathname of [
      '/dashboard/team',
      '/dashboard/team/logs',
      '/dashboard/team/transfers'
    ]) {
      await owner.goto(WEB + pathname);
      await waitBody(owner, '成员用量');
      await sleep(800);
      const widths = await owner.js(
        `[document.documentElement.scrollWidth, window.innerWidth]`
      );
      check(
        widths[0] <= widths[1],
        '390px 宽度没有横向溢出：' + pathname,
        widths
      );
      if (pathname === '/dashboard/team')
        check(
          await owner.js(`!!__q.byText('span', '席位已满。')`),
          '手机上也能看到不能添加的原因（席位已满）'
        );
      await owner.screenshot(
        `${SHOTS}/10-mobile${pathname.replace(/\//g, '-')}.png`
      );
    }
    // 手机上的侧栏（抽屉）里也有团队入口
    const errorsBeforeDrawer = owner.errors.length;
    await owner.click(
      `document.querySelector('header svg.lucide-menu')?.closest('button, svg')`,
      '打开抽屉菜单'
    );
    await owner.wait(
      `__q.all('[role=dialog] nav a').some((a) => __q.text(a) === '团队')`,
      '抽屉菜单里有团队'
    );
    check(true, '手机上的抽屉菜单里有团队入口');
    await owner.press('Escape');
    await sleep(300);
    // 抽屉是原有的组件，打开时 Radix 会报一条“缺少 DialogTitle”的无障碍警告
    // （在没有改动过的页面上打开抽屉同样会报）。这一条单独记下，不算进后面的检查。
    drawerWarnings = owner.errors.splice(errorsBeforeDrawer);
  } finally {
    // 这一节中途失败也要换回英文和桌面宽度，后面的检查按英文写
    await owner.setViewport(1440, 900);
    await owner.js(
      `document.cookie = 'linkinfra-locale=en; Path=/; Max-Age=3600'; localStorage.setItem('ezlink-locale-v2', 'en')`
    );
  }
});

// ================================================================ 成员账号

const memberContext = await browser.newContext();
const member = await browser.newPage(memberContext);
// 成员正常使用期间页面里的错误。之后有一节故意让成员的登录失效，那时的报错不算。
let memberErrors = null;

await section('成员账号：没有充值和团队的入口', async () => {
  await signIn(member, 'alice', alicePassword);
  await member.wait(`__q.nav().includes('Keys')`, '侧栏');
  await sleep(1500); // 等个人资料读回来，确认入口没有在之后冒出来
  const items = await nav(member);
  check(
    !['Top up', 'Orders & receipts', 'Referrals', 'Team'].some((name) =>
      items.includes(name)
    ),
    '侧栏没有财务和团队入口',
    items
  );
  check(
    items.join('|') ===
      'Dashboard|Usage|Statistics|Playground|Keys|Images|Videos|Profile|Security|Access tokens|Getting started|API docs',
    '成员可以使用概览、开发、账户和帮助菜单',
    items
  );
  check(
    (await hintCookie(member)) === aliceId + '.0',
    '成员账号记下的提示是“不显示”',
    await hintCookie(member)
  );
  check(
    !(await ssrHasTeamLink(member)) && !(await ssrHasBillingLink(member)),
    '服务端渲染出来的侧栏里就没有 Team 和 Billing'
  );
  // 把提示改成“显示”：会话里已经标明是成员，不起作用
  await setHintCookie(member, aliceId + '.1');
  check(
    !(await ssrHasTeamLink(member)),
    '成员把提示改成“显示”也不会渲染出 Team'
  );
  await setHintCookie(member, aliceId + '.0');
  await waitBody(member, 'Allocated by your team owner.');
  check(
    !(await member.js(
      `!!document.querySelector('main a[href="/dashboard/topup"]')`
    )),
    '概览页没有充值链接'
  );
  await member.click(
    `document.querySelector('button[aria-label="Account menu"]')`,
    '头像菜单'
  );
  await member.wait(`__q.menuItems().length > 0`, '头像菜单打开');
  const menu = await member.js(`__q.menuItems()`);
  check(
    menu.join('|') === 'Console|Profile|Security|Access tokens|Log out',
    '头像菜单里没有 Billing',
    menu
  );
  await member.press('Escape');
  await member.screenshot(SHOTS + '/11-member-dashboard.png');

  member.failures.length = 0;
  await member.goto(WEB + '/dashboard/topup');
  await waitBody(member, 'Your balance is allocated by your team owner');
  const text = await body(member);
  check(text.includes('Current balance $0.00'), '充值页显示成员自己的余额');
  check(
    !/Cumulative top-ups|Redeem|Invite|Stripe|Pay now/i.test(text),
    '没有充值、兑换码、邀请的内容',
    text.slice(0, 500)
  );
  check(
    member.failures.filter(([status]) => status === 403).length === 0,
    '充值页没有调用成员不能用的接口',
    member.failures
  );
  await member.screenshot(SHOTS + '/12-member-topup.png');

  for (const path of ['/dashboard/orders', '/dashboard/referrals']) {
    await member.goto(WEB + path);
    await waitBody(member, 'Your balance is allocated by your team owner');
    check(
      !(await member.js(`!!document.querySelector('main table, main input')`)),
      '成员直接打开 ' + path + ' 只有说明'
    );
  }

  await member.goto(WEB + '/dashboard/team');
  await waitBody(member, 'Team management is for the account owner');
  check(
    !(await body(member)).includes('Add member'),
    '成员直接打开团队页：只有说明'
  );
  for (const pathname of [
    '/dashboard/team/logs',
    '/dashboard/team/transfers'
  ]) {
    await member.goto(WEB + pathname);
    await waitBody(member, 'Team management is for the account owner');
    check(true, '成员直接打开 ' + pathname + '：只有说明');
  }

  await member.goto(WEB + '/getting-started');
  await waitBody(
    member,
    'Your balance is allocated by the owner of your team.'
  );
  const guide = await body(member);
  check(
    guide.includes('Open dashboard') && !guide.includes('Top up'),
    '新手引导第一步换成了成员的版本'
  );

  // 成员自己的页面照常可用，不会去调用被拒绝的接口
  for (const pathname of [
    '/dashboard',
    '/dashboard/token',
    '/dashboard/log',
    '/dashboard/profile',
    '/dashboard/setting/updateUser',
    '/dashboard/statistics'
  ]) {
    member.failures.length = 0;
    await member.goto(WEB + pathname);
    await sleep(1500);
    const denied = member.failures.filter(
      ([status]) => status === 401 || status === 403
    );
    check(
      denied.length === 0,
      '成员打开 ' + pathname + ' 没有被拒绝的请求',
      denied
    );
  }
  await member.goto(WEB + '/dashboard/log');
  await member.wait(`${CALLS}.length === 2`, '成员自己的两条调用日志');
  check(true, '成员能看到自己的调用日志');
  memberErrors = member.errors.slice();
});

await section('字段上线之前签发的会话（没有 parentId）', async () => {
  // 用同样的密钥签一个不带 parentId 的会话，相当于升级之前登录、之后才变成……不会：
  // 账号不会从主账号变成成员；这里覆盖的是“新后端先上线、成员用旧前端登录过”的会话。
  const require = createRequire(path.join(current.frontend, 'package.json'));
  const coreDir = path.join(
    path.dirname(require.resolve('next-auth')),
    '..',
    '@auth',
    'core'
  );
  const { encode, decode } = await import(
    pathToFileURL(path.join(coreDir, 'jwt.js')).href
  );
  const alice = (await login('alice', alicePassword)).data;
  const salt = 'authjs.session-token';
  const token = await encode({
    secret: current.secret,
    salt,
    token: {
      id: String(alice.id),
      username: 'alice',
      name: 'alice',
      display_name: 'alice',
      email: '',
      role: 1,
      accessToken: alice.access_token,
      sub: String(alice.id)
    }
  });
  const stale = await browser.newPage(await browser.newContext());
  await stale.send('Network.setCookie', {
    name: salt,
    value: token,
    url: WEB,
    httpOnly: true
  });
  await stale.goto(WEB + '/dashboard');
  const session = await stale.js(
    `fetch('/api/auth/session').then((r) => r.json())`
  );
  check(
    session?.user?.username === 'alice' && session.user.parentId === 0,
    '这个会话里没有主账号的信息（parentId 读出来是 0）',
    session?.user
  );
  await stale.wait(
    `__q.nav().includes('Keys') && !__q.nav().includes('Top up')`,
    '个人资料读到之后充值入口消失'
  );
  await sleep(1000);
  const items = await nav(stale);
  check(
    !['Top up', 'Orders & receipts', 'Referrals', 'Team'].some((name) =>
      items.includes(name)
    ),
    '靠运行时读到的资料识别出成员账号',
    items
  );
  await waitBody(stale, 'Allocated by your team owner.');
  check(true, '概览页同样按成员显示');
  // 正常登录得到的会话里有 parentId
  const fresh = await member.js(
    `fetch('/api/auth/session').then((r) => r.json())`
  );
  check(
    fresh?.user?.parentId === ownerId,
    '正常登录的会话里 parentId 是主账号的 id',
    fresh?.user
  );
  const cookies = (await member.send('Network.getCookies', { urls: [WEB] }))
    .cookies;
  const decoded = await decode({
    secret: current.secret,
    salt,
    token: cookies.find((cookie) => cookie.name === salt).value
  });
  check(
    decoded.parentId === ownerId,
    '会话的 JWT 里写入了 parentId',
    decoded.parentId
  );
  await stale.close();
});

await section('成员被重置密码、被禁用之后，已经打开的控制台', async () => {
  // 观察项：记录现在的表现，不作为通过条件
  const token = (await login('alice', alicePassword)).data.access_token;
  await api('PUT', '/api/sub-user/', ownerToken, {
    id: aliceId,
    password: 'alice-third-pass'
  });
  alicePassword = 'alice-third-pass';
  check(
    !(await api('GET', '/api/user/self', token)).ok,
    '重置密码后成员原来的登录在后端失效'
  );
  member.failures.length = 0;
  await member.goto(WEB + '/dashboard');
  await sleep(2000);
  console.log(
    '        （观察）重置密码后成员刷新控制台：地址 ' +
      (await member.js('location.pathname')) +
      '，被拒绝的请求 ' +
      member.failures.filter(([status]) => status === 401).length +
      ' 个'
  );
  await member.screenshot(SHOTS + '/13-member-after-reset.png');
});

// ================================================================ 管理员

const adminContext = await browser.newContext();
const admin = await browser.newPage(adminContext);

await section('管理员：用户列表的“主账号”一列', async () => {
  await signIn(admin, 'root', '12345678');
  await admin.goto(WEB + '/dashboard/user');
  await admin.wait(`!!__q.row('alice')`, '用户列表');
  const headers = await admin.js(`__q.headers()`);
  check(
    headers.includes('Owner account') &&
      headers.indexOf('Owner account') === headers.indexOf('Inviter') + 1,
    '表头有 Owner account，在 Inviter 后面',
    headers
  );
  const column = headers.indexOf('Owner account');
  const cellOf = async (name) =>
    (await admin.js(`__q.cells(${JSON.stringify(name)})`))[column];
  check(
    (await cellOf('alice')) === '#' + ownerId &&
      (await cellOf('bob')) === '#' + ownerId,
    '成员这一列是主账号的 id',
    [await cellOf('alice'), await cellOf('bob')]
  );
  check(
    (await cellOf('Plain')) === '-' && (await cellOf('Owner')) === '-',
    '主账号这一列是空的',
    [await cellOf('Plain'), await cellOf('Owner')]
  );
  check(
    await admin.js(
      `__q.row('alice').querySelector('a[href="/dashboard/user/${ownerId}"]') !== null`
    ),
    '点它可以打开主账号的编辑页'
  );
  await admin.screenshot(SHOTS + '/14-admin-users.png');
});

await section('管理员：用户表单里的团队席位', async () => {
  const seatsInput = `document.querySelector('input[name=sub_user_seats]')`;
  const save = `__q.byText('button[type=submit]', 'Save')`;
  const before = await adminUser(ownerId);
  await admin.goto(`${WEB}/dashboard/user/${ownerId}`);
  await admin.wait(`!!${seatsInput}`, '席位输入框');
  check(
    (await admin.js(`${seatsInput}.value`)) === '' &&
      (await admin.js(`${seatsInput}.placeholder`)) === 'Follows the tier',
    '没有单独设置时是空的'
  );
  await admin.screenshot(SHOTS + '/15-admin-user-form.png');
  // 不合法的输入：拦在前端
  await admin.fill(seatsInput, 'abc');
  await admin.click(save);
  await waitBody(
    admin,
    'Enter a whole number from 0 to 500, or leave it empty.'
  );
  check(
    (await admin.js('location.pathname')) === `/dashboard/user/${ownerId}` &&
      (await adminUser(ownerId)).sub_user_seats === -1,
    '没有保存'
  );
  await admin.fill(seatsInput, '501');
  await admin.click(save);
  await sleep(500);
  check((await adminUser(ownerId)).sub_user_seats === -1, '501 也被拦住');
  // 设成 5
  await admin.fill(seatsInput, '5');
  await admin.click(save);
  await admin.wait(`location.pathname === '/dashboard/user'`, '保存后回到列表');
  let after = await adminUser(ownerId);
  check(after.sub_user_seats === 5, '席位保存为 5', after.sub_user_seats);
  check(
    after.quota === before.quota &&
      after.group === before.group &&
      after.display_name === before.display_name,
    '其他字段没有变'
  );
  check(
    (await api('GET', '/api/user/self', ownerToken)).data
      .sub_user_seat_limit === 5,
    '主账号生效的席位是 5'
  );
  // 再打开：显示 5；设成 0
  await admin.goto(`${WEB}/dashboard/user/${ownerId}`);
  await admin.wait(`${seatsInput}?.value === '5'`, '再次打开显示 5');
  await admin.fill(seatsInput, '0');
  await admin.click(save);
  await admin.wait(`location.pathname === '/dashboard/user'`, '保存后回到列表');
  check(
    (await adminUser(ownerId)).sub_user_seats === 0,
    '可以保存为 0（没有席位）'
  );
  // 清空：回到按等级
  await admin.goto(`${WEB}/dashboard/user/${ownerId}`);
  await admin.wait(`${seatsInput}?.value === '0'`, '再次打开显示 0');
  await admin.fill(seatsInput, '');
  await admin.click(save);
  await admin.wait(`location.pathname === '/dashboard/user'`, '保存后回到列表');
  after = await adminUser(ownerId);
  check(
    after.sub_user_seats === -1 && after.quota === before.quota,
    '清空后回到按等级（-1）',
    after.sub_user_seats
  );

  // 成员账号的表单
  const aliceBefore = await adminUser(aliceId);
  await admin.goto(`${WEB}/dashboard/user/${aliceId}`);
  await waitBody(admin, `Team member of account #${ownerId}`);
  const text = await body(admin);
  check(!(await admin.js(`!!${seatsInput}`)), '成员账号没有席位输入框');
  check(
    text.includes('Follows the owner account and cannot be changed here.'),
    '分组显示为跟随主账号'
  );
  check(
    await admin.js(
      `!!document.querySelector('button[role=combobox]')?.disabled`
    ),
    '分组下拉框不可用'
  );
  check(!text.includes('Billing Tag discounts'), '没有折扣页签');
  await admin.screenshot(SHOTS + '/16-admin-member-form.png');
  await admin.fill(
    `document.querySelector('input[name=display_name]')`,
    'Alice A'
  );
  await admin.click(save);
  await admin.wait(
    `location.pathname === '/dashboard/user'`,
    '成员的表单可以保存'
  );
  const aliceAfter = await adminUser(aliceId);
  check(aliceAfter.display_name === 'Alice A', '显示名已改');
  check(
    aliceAfter.parent_id === ownerId &&
      aliceAfter.group === aliceBefore.group &&
      aliceAfter.sub_user_seats === aliceBefore.sub_user_seats &&
      aliceAfter.quota === aliceBefore.quota &&
      JSON.stringify(aliceAfter.billing_tag_discounts) ===
        JSON.stringify(aliceBefore.billing_tag_discounts),
    '归属、分组、席位、余额、折扣都没有变',
    { before: aliceBefore, after: aliceAfter }
  );
  // 成员自己行上留着折扣（只可能来自回滚到旧版本的那段时间，这里直接写进临时库来模拟），
  // 写法和前端序列化出来的不一样。管理员改别的字段时照样能保存，这一列原样不动。
  const leftover = '{"tag:vertex": 0.5,  "1": 0.9}';
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(current.run_dir, 'one-api.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  db.prepare('UPDATE users SET channel_ratios = ? WHERE id = ?').run(
    leftover,
    aliceId
  );
  db.close();
  check(
    (await adminUser(aliceId)).billing_tag_discounts.vertex === 0.5,
    '（准备）成员行上有一份写法不规范的折扣'
  );
  await admin.goto(`${WEB}/dashboard/user/${aliceId}`);
  await waitBody(admin, `Team member of account #${ownerId}`);
  await admin.fill(
    `document.querySelector('input[name=display_name]')`,
    'Alice B'
  );
  await admin.click(save);
  await admin.wait(
    `location.pathname === '/dashboard/user'`,
    '行上留着折扣的成员也能保存'
  );
  const withLeftover = await adminUser(aliceId);
  const readback = new DatabaseSync(path.join(current.run_dir, 'one-api.db'));
  const storedDiscounts = readback
    .prepare('SELECT channel_ratios FROM users WHERE id = ?')
    .get(aliceId).channel_ratios;
  readback.close();
  check(
    withLeftover.display_name === 'Alice B' && storedDiscounts === leftover,
    '显示名已改，折扣一个字符都没有动',
    storedDiscounts
  );

  // 新建用户的表单没有席位
  await admin.goto(`${WEB}/dashboard/user/create`);
  await admin.wait(
    `!!document.querySelector('input[name=username]')`,
    '新建用户表单'
  );
  check(!(await admin.js(`!!${seatsInput}`)), '新建用户时没有席位输入框');
});

await section('管理员：等级配置里的团队席位', async () => {
  await admin.goto(WEB + '/dashboard/setting/discount');
  await admin.wait(`!!__q.row('Enterprise')`, '等级列表');
  const headers = await admin.js(`__q.headers()`);
  const column = headers.indexOf('Team seats');
  check(column > 0, '表头有 Team seats', headers);
  const seats = async () =>
    Object.fromEntries(
      (await admin.js(`__q.rows()`)).map((cells) => [cells[0], cells[column]])
    );
  check(
    JSON.stringify(await seats()) ===
      JSON.stringify({ Start: '2', Build: '3', Scale: '6', Enterprise: '10' }),
    '四个等级的席位是 2、3、6、10',
    await seats()
  );
  await admin.click(
    `__q.row('Build').querySelector('button[title=Edit]')`,
    '编辑 Build'
  );
  await admin.wait(
    `${inDialog('#sub_user_seats')}?.value === '3'`,
    '弹窗里是 3'
  );
  await admin.screenshot(SHOTS + '/17-admin-tier.png');
  await admin.fill(inDialog('#sub_user_seats'), '501');
  await admin.click(dialogButton('Save'));
  await waitToast(admin, 'Team seats must be a whole number from 0 to 500.');
  await admin.fill(inDialog('#sub_user_seats'), '4');
  await admin.click(dialogButton('Save'));
  await waitToast(admin, 'Group updated.');
  await admin.wait(
    `(__q.cells('Build') || [])[${column}] === '4'`,
    '列表里 Build 是 4'
  );
  const stored = Object.fromEntries(
    (await api('GET', '/api/group-config/', rootToken)).data.map((group) => [
      group.group_key,
      [group.sub_user_seats, group.discount]
    ])
  );
  check(
    JSON.stringify(stored) ===
      JSON.stringify({
        Start: [2, 1],
        Build: [4, 1],
        Scale: [6, 1],
        Enterprise: [10, 1]
      }) ||
      (stored.Build[0] === 4 &&
        stored.Start[0] === 2 &&
        stored.Scale[0] === 6 &&
        stored.Enterprise[0] === 10),
    '后端只有 Build 的席位变了',
    stored
  );
  // 只改别的字段：席位不动
  await admin.click(
    `__q.row('Scale').querySelector('button[title=Edit]')`,
    '编辑 Scale'
  );
  await admin.wait(
    `${inDialog('#sub_user_seats')}?.value === '6'`,
    '弹窗里是 6'
  );
  await admin.fill(inDialog('#description'), 'walkthrough');
  await admin.click(dialogButton('Save'));
  await waitToast(admin, 'Group updated.');
  await sleep(300);
  const scale = (await api('GET', '/api/group-config/', rootToken)).data.find(
    (group) => group.group_key === 'Scale'
  );
  check(
    scale.sub_user_seats === 6 && scale.description === 'walkthrough',
    '只改说明时席位不变',
    scale
  );
});

await section(
  '管理员：改余额（包括改成 0），不覆盖表单打开之后的余额变化',
  async () => {
    const balanceInput = `__q.all('input[type=number]')[0]`;
    const adjustInput = `document.querySelector('input[placeholder="+10 or -5"]')`;
    const save = `__q.byText('button[type=submit]', 'Save')`;
    const quotaOf = async (id) => (await adminUser(id)).quota;
    const lastSave = () => {
      const request = admin.requests
        .filter(
          ([method, url]) =>
            method === 'PUT' && new URL(url).pathname === '/api/user'
        )
        .pop();
      return request ? JSON.parse(request[2]) : null;
    };
    const openForm = async (expected) => {
      await admin.goto(`${WEB}/dashboard/user/${plainId}`);
      await admin.wait(
        `${balanceInput}?.value === '${expected}'`,
        '表单里的余额是 ' + expected
      );
    };
    // 准备：plain 有 3 美元（用的就是按差额调整的接口）
    const start = await quotaOf(plainId);
    check(
      (
        await api('PUT', '/api/user/', rootToken, {
          id: plainId,
          quota_delta: 3 * DOLLAR - start
        })
      ).ok,
      '（准备）把 plain 的余额调到 3 美元'
    );
    check((await quotaOf(plainId)) === 3 * DOLLAR, '（准备）余额是 3 美元');

    // 1. 没有改余额：不提交余额。表单打开之后到账的钱不会被盖掉。
    await openForm('3.00');
    await api('PUT', '/api/user/', rootToken, {
      id: plainId,
      quota_delta: 2 * DOLLAR
    });
    await admin.fill(
      `document.querySelector('input[name=display_name]')`,
      'Plain One'
    );
    admin.requests.length = 0;
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    let sent = lastSave();
    check(
      sent && !('quota' in sent) && !('quota_delta' in sent),
      '没有改余额时不提交 quota 和 quota_delta',
      sent && Object.keys(sent)
    );
    check(
      (await quotaOf(plainId)) === 5 * DOLLAR,
      '表单打开之后到账的 2 美元还在（5 美元）',
      await quotaOf(plainId)
    );
    check(
      (await adminUser(plainId)).display_name === 'Plain One',
      '显示名已改'
    );

    // 2. 改了余额：按差额。表单里从 5 改成 4（少 1），这期间又到账 2：结果是 6，不是 4。
    await openForm('5.00');
    await api('PUT', '/api/user/', rootToken, {
      id: plainId,
      quota_delta: 2 * DOLLAR
    });
    await admin.fill(balanceInput, '4');
    admin.requests.length = 0;
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    sent = lastSave();
    check(
      sent && sent.quota === 4 * DOLLAR && sent.quota_delta === -DOLLAR,
      '同时提交最终值（4 美元）和差额（-1 美元）',
      sent && [sent.quota, sent.quota_delta]
    );
    check(
      (await quotaOf(plainId)) === 6 * DOLLAR,
      '余额是 7 - 1 = 6 美元，这期间到账的没有被盖掉',
      await quotaOf(plainId)
    );
    await waitToast(admin, 'Balance is now $6.00.');
    check(true, '提示里是调整之后实际的余额');

    // 3. 改成 0（原来改不了）
    await openForm('6.00');
    await admin.fill(balanceInput, '0');
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    check(
      (await quotaOf(plainId)) === 0,
      '把余额改成 0 生效了',
      await quotaOf(plainId)
    );

    // 4. 用“调整”那个输入框加 2.5
    await openForm('0.00');
    await admin.fill(adjustInput, '2.5');
    await admin.click(`__q.byText('button', 'Apply')`);
    await admin.wait(`${balanceInput}.value === '2.50'`, '余额输入框变成 2.50');
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    check(
      (await quotaOf(plainId)) === 2.5 * DOLLAR,
      '相对调整 +2.5 生效',
      await quotaOf(plainId)
    );

    // 5. 改成比现在还多的扣减：表单打开时是 2.5，这期间被花掉 2，改成 0 → 扣到 0 为止，不会变成负数
    await openForm('2.50');
    await api('PUT', '/api/user/', rootToken, {
      id: plainId,
      quota_delta: -2 * DOLLAR
    });
    await admin.fill(balanceInput, '0');
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    check(
      (await quotaOf(plainId)) === 0,
      '余额这期间变少了：扣到 0 为止，没有变成负数',
      await quotaOf(plainId)
    );
    // 管理日志里记的是每次实际改动的差额
    const logs = (
      await api(
        'GET',
        `/api/log/?page=1&pagesize=20&username=plain&type=3`,
        rootToken
      )
    ).data.list.map((log) => log.content);
    check(
      logs.some(
        (content) =>
          content.startsWith('Admin adjusted user quota by -') &&
          content.includes('(from')
      ),
      '管理日志里有按差额调整的记录',
      logs.slice(0, 3)
    );

    // 6. 保存结果不明：后端已经处理完了，响应没有回到页面。那次调整生效了一次；
    //    页面不会自己再提交，把余额输入框重置成当前的余额。
    await api('PUT', '/api/user/', rootToken, {
      id: plainId,
      quota_delta: 3 * DOLLAR
    });
    await openForm('3.00');
    await admin.fill(balanceInput, '2');
    let restore = await admin.failRequests('*/api/user', 'PUT', 'Response');
    await admin.click(save);
    await waitToast(
      admin,
      'The save could not be confirmed. The balance field now shows the current balance ($2.00).'
    );
    check((await restore()) === 1, '（准备）保存的请求到了后端，响应被拦掉了');
    check(
      (await quotaOf(plainId)) === 2 * DOLLAR,
      '响应丢了，但调整已经生效：余额是 2 美元',
      await quotaOf(plainId)
    );
    check(
      (await admin.js('location.pathname')) === `/dashboard/user/${plainId}` &&
        (await admin.js(`${balanceInput}.value`)) === '2.00',
      '页面留在表单上，余额输入框显示当前的余额'
    );
    // 再点保存：没有余额的改动可提交，不会调整第二次
    admin.requests.length = 0;
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    sent = lastSave();
    check(
      sent && !('quota' in sent) && !('quota_delta' in sent),
      '再点保存时不带余额的改动',
      sent && Object.keys(sent)
    );
    check(
      (await quotaOf(plainId)) === 2 * DOLLAR,
      '余额没有被调整第二次',
      await quotaOf(plainId)
    );

    // 7. 保存结果不明：请求根本没有到后端。余额没有变，输入框回到当前的余额，
    //    管理员填的数被丢掉（不是悄悄留着等下一次提交）。
    await openForm('2.00');
    await admin.fill(balanceInput, '1');
    restore = await admin.failRequests('*/api/user', 'PUT', 'Request');
    await admin.click(save);
    await waitToast(
      admin,
      'The save could not be confirmed. The balance field now shows the current balance ($2.00).'
    );
    await restore();
    check(
      (await quotaOf(plainId)) === 2 * DOLLAR &&
        (await admin.js(`${balanceInput}.value`)) === '2.00',
      '请求没有到后端：余额没有变，输入框回到 2.00',
      [await quotaOf(plainId), await admin.js(`${balanceInput}.value`)]
    );
    // 管理员看过之后重新填：只调整一次
    await admin.fill(balanceInput, '1');
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    check(
      (await quotaOf(plainId)) === DOLLAR,
      '重新填了之后保存：余额是 1 美元',
      await quotaOf(plainId)
    );

    // 8. 后端明确拒绝（这里是显示名太长）：余额没有动，表单保持原样，改对之后只调整一次
    await openForm('1.00');
    await admin.fill(balanceInput, '4');
    await admin.fill(
      `document.querySelector('input[name=display_name]')`,
      'A display name that is far too long'
    );
    await admin.click(save);
    await admin.wait(
      `__q.toasts().some((t) => t.startsWith('Invalid input'))`,
      '后端拒绝的提示'
    );
    check(
      (await quotaOf(plainId)) === DOLLAR &&
        (await admin.js(`${balanceInput}.value`)) === '4',
      '被拒绝时余额没有动，输入框里还是管理员填的 4',
      [await quotaOf(plainId), await admin.js(`${balanceInput}.value`)]
    );
    await admin.fill(
      `document.querySelector('input[name=display_name]')`,
      'Plain One'
    );
    await admin.click(save);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    check(
      (await quotaOf(plainId)) === 4 * DOLLAR,
      '改对之后保存：余额是 4 美元，只调整了一次',
      await quotaOf(plainId)
    );
    // 9. 连着点两次 Save（两次真实的鼠标点击，中间不等待）：差额不是幂等的，只能提交一次。
    await openForm('4.00');
    await admin.fill(balanceInput, '6');
    const saveButton = await admin.js(`(() => {
      const el = ${save};
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    admin.requests.length = 0;
    await admin.mouse(saveButton.x, saveButton.y);
    await admin.mouse(saveButton.x, saveButton.y);
    await admin.wait(
      `location.pathname === '/dashboard/user'`,
      '保存后回到列表'
    );
    await sleep(500);
    const saves = admin.requests.filter(
      ([method, url]) =>
        method === 'PUT' && new URL(url).pathname === '/api/user'
    );
    check(saves.length === 1, '连点两次 Save 只发出一次保存', saves.length);
    check(
      (await quotaOf(plainId)) === 6 * DOLLAR,
      '余额只调整了一次：6 美元（两次的话是 8 美元）',
      await quotaOf(plainId)
    );
    // 把余额还原成 0，后面的章节按没有余额的 plain 写
    await api('PUT', '/api/user/', rootToken, {
      id: plainId,
      quota_delta: -6 * DOLLAR
    });
  }
);

await section('席位被调低之后，已有的成员仍然可以管理', async () => {
  check(
    (
      await api('PUT', '/api/user/', rootToken, {
        id: ownerId,
        sub_user_seats: 0
      })
    ).ok,
    '管理员把 owner 的席位设成 0'
  );
  const self = (await api('GET', '/api/user/self', ownerToken)).data;
  check(
    self.sub_user_seat_limit === 0 && self.sub_user_seats_used === 2,
    '个人资料：席位 0，已有 2 个成员',
    { limit: self.sub_user_seat_limit, used: self.sub_user_seats_used }
  );
  await owner.goto(WEB + '/dashboard/team');
  await waitBody(owner, 'Seats 2 / 0');
  const text = await body(owner);
  check(
    text.includes(
      'Your seat limit was lowered. Existing members keep working, but you cannot add more.'
    ),
    '说明席位被调低了'
  );
  check(
    await owner.js(`__q.byText('button', 'Add member').disabled`),
    '不能再添加'
  );
  await owner.wait(`__q.nav().includes('Team')`, '侧栏仍然有 Team');
  check(true, '侧栏的 Team 入口还在');
  // 仍然可以划拨
  await rowAction(owner, 'bob', 'Allocate balance');
  await owner.fill(inDialog('#quota-amount'), '0.5');
  await owner.click(dialogButton('Allocate'));
  await waitToast(owner, '$0.50 allocated to bob.');
  check(true, '仍然可以给已有的成员划拨');
  await owner.screenshot(SHOTS + '/18-seats-lowered.png');
  await api('PUT', '/api/user/', rootToken, {
    id: ownerId,
    sub_user_seats: -1
  });
});

await section('没有席位也没有成员的账号', async () => {
  check(
    (
      await api('PUT', '/api/user/', rootToken, {
        id: plainId,
        sub_user_seats: 0
      })
    ).ok,
    '管理员把 plain 的席位设成 0'
  );
  const plain = await browser.newPage(await browser.newContext());
  await signIn(plain, 'plain', 'plain-pass-1');
  await plain.wait(`__q.nav().includes('Top up')`, '侧栏');
  await sleep(1500);
  const items = await nav(plain);
  check(
    items.includes('Top up') && !items.includes('Team'),
    '侧栏有充值入口、没有 Team',
    items
  );
  check(
    (await hintCookie(plain)) === plainId + '.0' &&
      !(await ssrHasTeamLink(plain)),
    '没有席位的账号：提示是“不显示”，服务端不渲染 Team',
    await hintCookie(plain)
  );
  // 提示与实际不符（席位刚被收回）：先按提示显示，读到资料后去掉，并改正提示
  await setHintCookie(plain, plainId + '.1');
  check(await ssrHasTeamLink(plain), '提示说显示时服务端先渲染出 Team');
  await plain.goto(WEB + '/dashboard');
  await plain.wait(
    `__q.nav().includes('Top up') && !__q.nav().includes('Team')`,
    '读到资料后 Team 去掉'
  );
  await plain.wait(
    `document.cookie.includes('linkinfra-team-nav=${plainId}.0')`,
    '提示被改正'
  );
  check(true, '提示与实际不符时，读到资料后以资料为准并改正提示');
  await plain.goto(WEB + '/dashboard/team');
  await waitBody(plain, 'Your account has no team seats');
  check(
    !(await body(plain)).includes('Add member'),
    '直接打开团队页：说明没有席位'
  );
  await plain.screenshot(SHOTS + '/19-no-seats.png');
  // 管理员把席位开回来之后，重新聚焦窗口就能看到入口（不用重新登录）
  await api('PUT', '/api/user/', rootToken, { id: plainId, sub_user_seats: 3 });
  await plain.goto(WEB + '/dashboard');
  await plain.wait(`__q.nav().includes('Team')`, '席位开通后侧栏出现 Team');
  check(true, '席位开通后刷新页面即可看到 Team，不用重新登录');
  await plain.close();
});

// ================================================================ 删除成员

await section('主账号：删除成员', async () => {
  const [ownerBefore, bobBefore] = [
    await adminUser(ownerId),
    await adminUser(bobId)
  ];
  check(
    bobBefore.quota > 0 && bobBefore.status === 1,
    '（准备）bob 有余额、状态正常',
    bobBefore.quota
  );
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(`__q.rows().length === 2`, '两个成员');
  check(
    await owner.js(`__q.byText('button', 'Add member').disabled`),
    '席位已满，不能添加'
  );

  await openRowMenu(owner, 'bob');
  const items = await owner.js(`__q.menuItems()`);
  check(
    items[items.length - 1] === 'Remove member',
    '操作菜单的最后一项是 Remove member',
    items
  );
  await owner.click(`__q.menuItem('Remove member')`);
  await owner.wait(
    `__q.text(__q.dialog()).includes('Remove bob?')`,
    '确认弹窗'
  );
  let text = await dialogText(owner);
  check(text.includes('This cannot be undone.'), '写明不能恢复', text);
  check(
    text.includes(
      `Their remaining balance (${usd(bobBefore.quota)}) returns to you.`
    ),
    '写明余额会回到主账号，金额是 bob 当前的余额',
    text
  );
  check(
    text.includes(
      'Their sign-in, console access and API keys stop working immediately.'
    ),
    '写明登录和 API key 会立即失效'
  );
  await owner.screenshot(SHOTS + '/20-remove-dialog.png');
  // 取消：什么都不发生
  await owner.click(dialogButton('Cancel'));
  await noDialog(owner);
  check(
    (await adminUser(bobId)).status === 1 &&
      (await owner.js(`__q.rows().length`)) === 2,
    '取消后 bob 还在'
  );

  // 确认删除
  await rowAction(owner, 'bob', 'Remove member');
  await owner.click(dialogButton('Remove member'));
  await waitToast(
    owner,
    `bob removed. ${usd(bobBefore.quota)} returned to your balance.`
  );
  await noDialog(owner);
  await owner.wait(
    `__q.rows().length === 1 && !__q.row('bob')`,
    '列表里没有 bob 了'
  );
  await waitBody(owner, 'Seats 1 / 2');
  text = await body(owner);
  check(
    text.includes('Your balance ' + usd(ownerBefore.quota + bobBefore.quota)),
    '页面上主账号的余额加上了 bob 的余额',
    text.slice(0, 300)
  );
  check(
    await owner.js(`!__q.byText('button', 'Add member').disabled`),
    '席位空出来了，可以再添加'
  );

  // 后端：行还在，登录信息清掉了，余额回到了主账号
  const bobAfter = await adminUser(bobId);
  check(
    bobAfter.status === 3 &&
      bobAfter.username.startsWith('deleted_') &&
      bobAfter.quota === 0 &&
      bobAfter.parent_id === ownerId,
    '后端：bob 的行还在，状态是已删除，余额为 0，归属不变',
    {
      status: bobAfter.status,
      username: bobAfter.username,
      quota: bobAfter.quota
    }
  );
  check(
    bobAfter.used_quota === bobBefore.used_quota &&
      bobAfter.request_count === bobBefore.request_count,
    '累计消费和请求数保留'
  );
  check(
    (await adminUser(ownerId)).quota === ownerBefore.quota + bobBefore.quota,
    '后端：主账号的余额加上了 bob 的余额'
  );
  check(!(await login('bob', 'bob-pass-01')).ok, '删除后 bob 不能登录');
  check(
    (
      await fetch(API + '/v1/models', {
        headers: { Authorization: 'Bearer ' + bobKey }
      })
    ).status === 403,
    '删除后 bob 的 API key 立即被拒'
  );
  check(
    (await api('GET', '/api/user/self', ownerToken)).data
      .sub_user_seats_used === 1,
    '个人资料里已用的席位是 1'
  );

  // 余额流水里有这一笔
  await owner.goto(WEB + '/dashboard/team/transfers');
  await owner.wait(
    `__q.rows().length >= 1 && __q.rows()[0][2] === 'Returned after removal'`,
    '流水的第一条是删除后退回'
  );
  const first = (await owner.js(`__q.rows()`))[0];
  check(
    first[1] === 'bob' &&
      first[3] === usd(bobBefore.quota) &&
      first[4] === '+' + usd(bobBefore.quota),
    '记的是 bob 原来的用户名，对主账号是 +',
    first
  );
  await owner.screenshot(SHOTS + '/21-transfers-after-removal.png');

  // 已删除成员的日志仍然可以看到；成员筛选里不再有它
  await owner.goto(WEB + '/dashboard/team/logs');
  await owner.wait(
    `${CALLS}.length === 3`,
    '全部成员的三条调用日志（包括已删除的 bob 的一条）'
  );
  check(
    (await owner.js(CALLS)).filter((cells) => cells.includes('bob')).length ===
      1,
    'bob 的调用日志还在'
  );
  await owner.click(`__q.hasText('button', 'Member')`, '成员筛选');
  await owner.wait(`__q.all('[cmdk-item]').length >= 1`, '成员筛选的选项');
  check(
    (await owner.js(`__q.all('[cmdk-item]').map((el) => __q.text(el))`)).join(
      '|'
    ) === 'alice (Alice B)',
    '成员筛选里只剩 alice',
    await owner.js(`__q.all('[cmdk-item]').map((el) => __q.text(el))`)
  );
  await owner.press('Escape');

  // 原来的用户名可以再用
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(`__q.rows().length === 1`, '一个成员');
  await owner.click(`__q.byText('button', 'Add member')`);
  await owner.fill(inDialog('#member-username'), 'bob');
  await owner.fill(inDialog('#member-password'), 'bob-pass-02');
  await owner.click(dialogButton('Create member'));
  await owner.wait(
    `__q.text(__q.dialog()).includes('Member created')`,
    '同名的成员创建成功'
  );
  await owner.click(dialogButton('Done'));
  await noDialog(owner);
  await waitBody(owner, 'Seats 2 / 2');
  const newBob = (await login('bob', 'bob-pass-02')).data;
  check(
    newBob.id !== bobId && newBob.parent_id === ownerId,
    '是一个新的账号',
    newBob.id
  );
  check(!(await login('bob', 'bob-pass-01')).ok, '旧密码登不上新账号');
  check(
    (await owner.js(`__q.cells('bob')`))[2] === '$0.00' &&
      (await owner.js(`__q.cells('bob')`))[4] === '0',
    '新账号的余额和请求数从 0 开始'
  );

  // 席位为 0 时删掉最后一个成员：页面变成“没有团队席位”，侧栏的入口随之消失
  check(
    (
      await api('PUT', '/api/user/', rootToken, {
        id: ownerId,
        sub_user_seats: 0
      })
    ).ok,
    '管理员把 owner 的席位设成 0'
  );
  await owner.goto(WEB + '/dashboard/team');
  await waitBody(owner, 'Seats 2 / 0');
  for (const name of ['bob', 'alice']) {
    await rowAction(owner, name, 'Remove member');
    await owner.wait(
      `__q.text(__q.dialog()).includes('Remove ${name}?')`,
      '确认弹窗'
    );
    // 余额为 0 的成员：弹窗里不提余额
    check(
      !(await dialogText(owner)).includes('remaining balance'),
      name + ' 没有余额，弹窗里不提余额'
    );
    await owner.click(dialogButton('Remove member'));
    await waitToast(owner, name + ' removed.');
    await noDialog(owner);
    if (name === 'bob') await waitBody(owner, 'Seats 1 / 0');
  }
  await waitBody(owner, 'Your account has no team seats');
  await owner.wait(
    `__q.nav().includes('Top up') && !__q.nav().includes('Team')`,
    '侧栏的 Team 消失'
  );
  check(true, '最后一个成员删掉之后：页面显示没有席位，侧栏的 Team 入口消失');
  await owner.wait(
    `document.cookie.includes('linkinfra-team-nav=${ownerId}.0')`,
    '提示改成不显示'
  );
  check(true, '入口的提示随之改成“不显示”');
  await owner.screenshot(SHOTS + '/22-after-last-removal.png');
  await api('PUT', '/api/user/', rootToken, {
    id: ownerId,
    sub_user_seats: -1
  });
});

// ================================================================ 充值记录

await section('充值记录：已退款的订单', async () => {
  // 充值订单要经过 Stripe 才建得出来，全额退款也是后端在 Stripe 的退款事件里把状态改成
  // refunded 的，本地都走不到。这里把三笔订单直接写进临时库（字段照后端建单和入账时的写法），
  // 看页面怎么显示后端的充值记录接口返回的状态。
  const now = Math.floor(Date.now() / 1000);
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(current.run_dir, 'one-api.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  const insert = db.prepare(
    `INSERT INTO top_ups (user_id, amount, money, trade_no, payment_method, currency, create_time, complete_time, status, other, receipt_url)
     VALUES (?, ?, ?, ?, 'stripe', 'USD', ?, ?, ?, '', ?)`
  );
  const receipt = 'https://pay.example/receipt';
  insert.run(
    ownerId,
    10,
    9.7,
    'walk_paid',
    now - 300,
    now - 290,
    'success',
    receipt
  );
  insert.run(
    ownerId,
    20,
    19.4,
    'walk_refunded',
    now - 200,
    now - 190,
    'refunded',
    receipt
  );
  insert.run(ownerId, 30, 30, 'walk_pending', now - 100, 0, 'pending', '');
  db.close();

  const fromBackend = (
    await api('GET', '/api/user/topup/self?page=1&pagesize=10', ownerToken)
  ).data;
  check(
    fromBackend.total === 3 &&
      fromBackend.list
        .map((row) => row.trade_no + ':' + row.status)
        .join(' ') ===
        'walk_pending:pending walk_refunded:refunded walk_paid:success',
    '（准备）后端的充值记录接口返回这三笔订单，其中一笔的状态是 refunded',
    fromBackend
  );

  await owner.goto(WEB + '/dashboard/orders');
  await owner.wait(`!!__q.row('walk_refunded')`, '充值记录里出现已退款的订单');
  const headers = await owner.js(`__q.headers()`);
  const [statusColumn, entryColumn, creditedColumn] = [
    headers.indexOf('Status'),
    headers.indexOf('Entry type'),
    headers.indexOf('Amount credited')
  ];
  check(
    statusColumn > 0 && entryColumn > 0 && creditedColumn > 0,
    '表头有 Amount credited、Status 和 Entry type',
    headers
  );
  const cells = (page, trade) => page.js(`__q.cells(${JSON.stringify(trade)})`);
  const refunded = await cells(owner, 'walk_refunded');
  check(
    refunded[statusColumn] === 'Refunded',
    '全额退款的订单，状态显示 Refunded',
    refunded
  );
  check(
    refunded[entryColumn] === 'Payment callback' &&
      refunded[creditedColumn] === '$19.40',
    '已退款的订单仍显示支付回调和原入账金额',
    refunded
  );
  const paid = await cells(owner, 'walk_paid');
  check(
    paid[statusColumn] === 'Paid' && paid[entryColumn] === 'Payment callback',
    '已支付的订单照旧显示 Paid',
    paid
  );
  const pending = await cells(owner, 'walk_pending');
  check(
    pending[statusColumn] === 'Pending' &&
      pending[entryColumn] === '-' &&
      pending[creditedColumn] === '—',
    '待支付的订单不将预计金额显示为入账金额',
    pending
  );
  // 聚焦已退款的订单。
  await owner.js(
    `__q.row('walk_refunded').scrollIntoView({ block: 'center' })`
  );
  await sleep(300);
  await owner.screenshot(SHOTS + '/23-topup-history-refunded.png');

  // 管理员看到的是所有人的订单，多一列用户和一列操作：已退款的订单没有 Complete 按钮
  await admin.goto(WEB + '/dashboard/orders');
  await admin.wait(`!!__q.row('walk_refunded')`, '管理员的充值记录');
  const adminHeaders = await admin.js(`__q.headers()`);
  const actions = adminHeaders.indexOf('Actions');
  check(
    adminHeaders[0] === 'User ID' && actions === adminHeaders.length - 1,
    '管理员的表格多了 User ID 和 Actions 两列',
    adminHeaders
  );
  const adminRefunded = await cells(admin, 'walk_refunded');
  check(
    adminRefunded[0] === String(ownerId) &&
      adminRefunded[adminHeaders.indexOf('Status')] === 'Refunded' &&
      adminRefunded[actions] === '',
    '管理员看到的也是 Refunded，这一行没有 Complete 按钮',
    adminRefunded
  );
  check(
    (await cells(admin, 'walk_pending'))[actions] === 'Complete' &&
      (await cells(admin, 'walk_paid'))[actions] === '',
    '只有待支付的订单有 Complete 按钮',
    [await cells(admin, 'walk_pending'), await cells(admin, 'walk_paid')]
  );
});

// ================================================================ 划拨的结果不明

await section('主账号：划拨的结果不明', async () => {
  // 这一段放在最后：它会多出两条流水，前面的章节按条数核对流水，不适合插在中间。
  const created = await api('POST', '/api/sub-user/', ownerToken, {
    username: 'dave',
    password: 'dave-pass-1'
  });
  check(created.ok, '（准备）新建一个没有余额的成员 dave', created);
  const daveId = created.data.id;
  // 席位在删除成员那一节被调低过又改回来，页面需要重新读一次
  await owner.goto(WEB + '/dashboard/team');
  await owner.wait(`!!__q.row('dave')`, '成员列表里有 dave');
  await rowAction(owner, 'dave', 'Allocate balance');
  await owner.wait(
    `__q.text(__q.dialog()).includes('Move balance from your account to dave.')`,
    '划拨弹窗'
  );
  const ownerBefore = (await adminUser(ownerId)).quota;
  await owner.fill(inDialog('#quota-amount'), '1');
  const restoreAllocate = await owner.failRequests(
    '*/api/sub-user/quota',
    'POST',
    'Response'
  );
  await owner.click(dialogButton('Allocate'));
  // 提示先出来（这时还在读余额），读到之后换成带着余额的那一句
  await owner.wait(
    `__q.text(__q.dialog()).includes('Your balance now shows')`,
    '结果不明的提示'
  );
  check(
    (await restoreAllocate()) === 1,
    '（准备）划拨的请求到了后端，响应被拦掉了'
  );
  check(
    (await adminUser(daveId)).quota === DOLLAR,
    '响应丢了，但划拨已经生效：dave 的余额是 $1.00',
    (await adminUser(daveId)).quota
  );
  const text = await dialogText(owner);
  check(
    text.includes(`Your balance now shows ${usd(ownerBefore - DOLLAR)}`) &&
      !text.includes('Please try again.'),
    '提示里是主账号现在的余额，没有让人直接重试',
    text
  );
  check(
    (await owner.js(`${inDialog('#quota-amount')}.value`)) === '',
    '输入框清空了，不会原样再提交一次'
  );
  check(
    !text.includes('Enter an amount.'),
    '清空输入框之后没有冒出“请输入金额”的校验提示',
    text
  );
  // 页面重新读了成员列表：弹窗里成员的余额也跟着是新的，两边对得上
  await owner.wait(
    `__q.text(__q.dialog()).includes("Member's balance $1.00")`,
    '弹窗里成员的余额变成 $1.00'
  );
  check(
    (await dialogText(owner)).includes(
      `Your balance ${usd(ownerBefore - DOLLAR)}`
    ),
    '弹窗里两边的余额都是划拨之后的',
    await dialogText(owner)
  );
  await owner.click(dialogButton('Cancel'));
  await noDialog(owner);
  check(
    (await adminUser(daveId)).quota === DOLLAR,
    '关掉弹窗之后余额还是 $1.00（没有再划一次）',
    (await adminUser(daveId)).quota
  );
  // 列表会重新读一次：dave 显示 $1.00
  await owner.wait(
    `(__q.cells('dave') || [])[2] === '$1.00'`,
    '列表里 dave 的余额变成 $1.00'
  );
  check(
    (await owner.js(`__q.cells('dave')`))[2] === '$1.00',
    '列表里 dave 的余额是 $1.00'
  );
});

// ================================================================ 管理员的旧表单

await section('管理员：成员的表单打开之后，主账号改了这个成员', async () => {
  // 表单会把读到的整个对象带回去，其中有状态。主账号在表单打开之后禁用了这个成员，
  // 管理员再保存：不能把禁用撤销掉，并且要告诉管理员发生了什么。
  const save = `__q.byText('button[type=submit]', 'Save')`;
  const nameInput = `document.querySelector('input[name=display_name]')`;
  const dave = (
    await api(
      'GET',
      '/api/sub-user/?page=1&pagesize=10&keyword=dave',
      ownerToken
    )
  ).data.list[0];
  await admin.goto(`${WEB}/dashboard/user/${dave.id}`);
  await waitBody(admin, `Team member of account #${ownerId}`);
  check(
    (
      await api('POST', '/api/sub-user/manage', ownerToken, {
        id: dave.id,
        action: 'disable'
      })
    ).ok,
    '（准备）表单打开之后，主账号禁用了 dave'
  );
  await admin.fill(nameInput, 'Dave by admin');
  await admin.click(save);
  await waitToast(
    admin,
    'This team member was changed after this page was loaded. Reload the page and try again.'
  );
  let row = await adminUser(dave.id);
  check(
    row.status === 2 && row.display_name !== 'Dave by admin',
    '保存被拒绝并说明了原因：dave 仍然是禁用的，显示名没有改',
    { status: row.status, display_name: row.display_name }
  );
  check(
    (await admin.js('location.pathname')) === `/dashboard/user/${dave.id}`,
    '页面留在表单上'
  );
  check(
    !(await login('dave', 'dave-pass-1')).ok,
    '被主账号禁用的 dave 仍然不能登录'
  );
  // 照提示重新加载之后再保存：成功，禁用的状态不变
  await admin.goto(`${WEB}/dashboard/user/${dave.id}`);
  await waitBody(admin, `Team member of account #${ownerId}`);
  await admin.fill(nameInput, 'Dave by admin');
  await admin.click(save);
  await admin.wait(`location.pathname === '/dashboard/user'`, '保存后回到列表');
  row = await adminUser(dave.id);
  check(
    row.status === 2 && row.display_name === 'Dave by admin',
    '重新加载之后保存成功，dave 仍然是禁用的',
    { status: row.status, display_name: row.display_name }
  );
});

// ================================================================ 注册赠送金额

await section('管理员：注册赠送金额', async () => {
  // 这一节放在后面：它改的是全站的选项，会让之后新建的账号带着余额。结束时改回 0。
  const CARD = `document.querySelector('#registration-bonus')`;
  const AMOUNT = `__q.text(document.querySelector('[data-testid=registration-bonus-amount]'))`;
  const NOTE = `__q.text(document.querySelector('[data-testid=registration-bonus-unconfirmed]'))`;
  const INPUT = inDialog('#registration-bonus-amount');
  const PREVIEW = `__q.text(${inDialog(
    '[data-testid=registration-bonus-preview]'
  )})`;
  const UNCERTAIN = 'the change may or may not have been saved';
  const UNCONFIRMED = 'The last change could not be confirmed.';
  const INVALID = 'The saved value is not a valid amount.';
  const change = (label = 'Change amount') =>
    `__q.byText('button', ${JSON.stringify(label)}, ${CARD})`;
  const cardText = () => admin.js(`__q.text(${CARD})`);
  const stored = async () =>
    (await api('GET', '/api/option/', rootToken)).data.find(
      (option) => option.key === 'QuotaForNewUser'
    ).value;
  const setOption = (key, value) =>
    api('PUT', '/api/option/', rootToken, { key, value });
  const setStored = (value) => setOption('QuotaForNewUser', value);
  // 页面发给 /api/option 的请求（经过前端的代理）
  const sent = (method) =>
    admin.requests.filter(
      ([verb, url]) => verb === method && url.endsWith('/api/option')
    );
  const saves = () => sent('PUT');
  const reads = () => sent('GET');
  // 管理员建一个新账号（与注册、OAuth 登录走同一个入库函数），返回它到手的余额和获赠额
  const newAccount = async (name) => {
    const created = await api('POST', '/api/user/', rootToken, {
      username: name,
      password: name + '-pass-1'
    });
    if (!created.ok) return { error: created.json };
    const session = await login(name, name + '-pass-1');
    const row = await adminUser(session.data.id);
    return {
      quota: row.quota,
      gift: row.gift_quota,
      token: session.data.access_token
    };
  };
  const open = async (label) => {
    await admin.click(change(label), '修改金额');
    await admin.wait(`!!${INPUT}`, '弹窗打开');
  };
  // 拦住页面发给 /api/option 的请求。decide(method, atResponse) 决定每一个怎么处理：
  // 'pass' 放行，'fail' 断开，{ json } 直接拿它当响应（请求不到后端）。
  // 每个请求会停两次：发出之前、响应回来之后。返回的函数停止拦截，并给出被拦过的请求。
  const intercept = async (decide) => {
    const seen = [];
    admin.eventHandlers.set('Fetch.requestPaused', (params) => {
      const { requestId, request } = params;
      const atResponse =
        params.responseStatusCode !== undefined ||
        params.responseErrorReason !== undefined;
      if (!atResponse) seen.push(request.method);
      const action = decide(request.method, atResponse);
      let done;
      if (action === 'fail')
        done = admin.send('Fetch.failRequest', {
          requestId,
          errorReason: 'ConnectionReset'
        });
      else if (action === 'pass')
        done = admin.send(
          atResponse ? 'Fetch.continueResponse' : 'Fetch.continueRequest',
          { requestId }
        );
      else
        done = admin.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' }
          ],
          body: Buffer.from(JSON.stringify(action.json)).toString('base64')
        });
      // 这里的错误只可能是页面已经跳走、请求不在了，不影响结果
      done.catch(() => {});
    });
    await admin.send('Fetch.enable', {
      patterns: ['Request', 'Response'].map((requestStage) => ({
        urlPattern: '*/api/option',
        requestStage
      }))
    });
    return async () => {
      await admin.send('Fetch.disable');
      admin.eventHandlers.delete('Fetch.requestPaused');
      return seen;
    };
  };
  // 一个读取的响应：赠送额度是 quota 个额度单位（后端的另一个实例还没有同步时读到的就是旧值）
  const optionList = (quota) => ({
    json: {
      success: true,
      message: '',
      data: [
        { key: 'QuotaForNewUser', value: String(quota) },
        { key: 'QuotaPerUnit', value: String(DOLLAR) }
      ]
    }
  });

  try {
    check((await stored()) === '0', '（准备）后端的注册赠送额度是 0');
    const plainBefore = (await adminUser(plainId)).quota;
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(`${AMOUNT} === 'Off'`, '卡片显示未开启');
    const card = await cardText();
    check(
      card.includes('Registration bonus') &&
        card.includes('New accounts start with no bonus balance.') &&
        card.includes(
          'Existing accounts and team member accounts are not affected.'
        ),
      '卡片上有标题和说明',
      card
    );
    await admin.wait(`!!__q.row('Enterprise')`, '等级列表照常显示');
    check(
      (await admin.js(`__q.headers()`)).includes('Team seats'),
      '等级列表的表头没有变'
    );

    // ---------------------------------------------------------------- 输入的校验
    const before = saves().length;
    await open();
    check((await admin.js(`${INPUT}.value`)) === '0', '弹窗里是当前的金额 0');
    check(
      (await admin.js(PREVIEW)) === 'This is the current amount.',
      '金额没有改动时预览写着与当前的相同'
    );
    await admin.fill(INPUT, '0.');
    await sleep(200);
    check(
      !(await dialogText(admin)).includes('Enter a plain number'),
      '输到一半（0.）时不报错',
      await dialogText(admin)
    );
    await admin.fill(INPUT, '');
    check(
      !(await dialogText(admin)).includes('Enter an amount.'),
      '清空输入框时先不报错'
    );
    await admin.click(dialogButton('Save'));
    await admin.wait(
      `__q.text(__q.dialog()).includes('Enter an amount.')`,
      '空着点保存：提示输入金额'
    );
    for (const text of ['abc', '-1', '1e3', '1,000', '0.1234567', '0.']) {
      await admin.fill(INPUT, text);
      await admin.wait(
        `__q.text(__q.dialog()).includes('Enter a plain number with up to 6 decimal places')`,
        '不是普通十进制数时提示：' + text
      );
      await admin.click(dialogButton('Save'));
    }
    await sleep(300);
    check(
      saves().length === before && (await stored()) === '0',
      '不合法的输入没有发出保存请求',
      saves().slice(before)
    );
    await admin.screenshot(SHOTS + '/24-registration-bonus-invalid.png');

    // ---------------------------------------------------------------- 设成 0.5 美元
    await admin.fill(INPUT, '0.5');
    await admin.wait(
      `${PREVIEW} === 'Each new account will receive $0.50.'`,
      '预览：每个新账号将获得 $0.50'
    );
    await admin.screenshot(SHOTS + '/25-registration-bonus-dialog.png');
    const readsBefore = reads().length;
    await admin.click(dialogButton('Save'));
    await waitToast(admin, 'Registration bonus set to $0.50.');
    await noDialog(admin);
    await admin.wait(`${AMOUNT} === '$0.50'`, '卡片显示 $0.50');
    check(
      (await cardText()).includes('$0.50 per new account'),
      '卡片写着每个新账号 $0.50'
    );
    check(
      (await stored()) === String(DOLLAR / 2),
      '后端存的是 250000 个额度单位',
      await stored()
    );
    const first = saves().slice(before);
    check(
      first.length === 1 &&
        first[0][2] ===
          JSON.stringify({ key: 'QuotaForNewUser', value: '250000' }),
      '只发了一次保存，只写这一个选项，值是字符串',
      first
    );
    await sleep(300);
    check(
      reads().length === readsBefore,
      '保存成功之后没有重新读取（别的实例这时可能还没有同步）',
      reads().length - readsBefore
    );
    await admin.screenshot(SHOTS + '/26-registration-bonus-card.png');

    const bonus1 = await newAccount('bonus1');
    check(
      bonus1.quota === DOLLAR / 2 && bonus1.gift === DOLLAR / 2,
      '之后新建的账号余额是 $0.50，并记入获赠额',
      bonus1
    );
    check(
      (await adminUser(plainId)).quota === plainBefore,
      '已有账号的余额没有变'
    );
    const member = await api('POST', '/api/sub-user/', bonus1.token, {
      username: 'bonusmember',
      password: 'bonusmember-pass-1'
    });
    check(member.ok, '（准备）新账号建一个团队成员', member.json);
    if (member.ok) {
      const row = await adminUser(member.data.id);
      check(row.quota === 0 && row.gift_quota === 0, '团队成员账号没有赠送', {
        quota: row.quota,
        gift: row.gift_quota
      });
    }

    // 重新打开页面：读回来的还是 $0.50
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(`${AMOUNT} === '$0.50'`, '刷新之后卡片还是 $0.50');
    await open();
    check(
      (await admin.js(`${INPUT}.value`)) === '0.5',
      '弹窗里是当前的金额 0.5'
    );

    // ---------------------------------------------------------------- 取消、回车保存
    await admin.fill(INPUT, '9');
    await admin.press('Escape');
    await noDialog(admin);
    check(
      (await stored()) === String(DOLLAR / 2) &&
        (await admin.js(AMOUNT)) === '$0.50',
      '按 Esc 关掉弹窗不保存'
    );
    await open();
    check(
      (await admin.js(`${INPUT}.value`)) === '0.5',
      '再打开时输入框回到当前的金额，不是上次没保存的 9'
    );
    await admin.fill(INPUT, '1.25');
    await admin.press('Enter');
    await waitToast(admin, 'Registration bonus set to $1.25.');
    await noDialog(admin);
    check(
      (await stored()) === String(DOLLAR * 1.25),
      '在输入框里按回车也能保存',
      await stored()
    );
    check(
      (await newAccount('bonus2')).quota === DOLLAR * 1.25,
      '改了之后新建的账号按新的金额'
    );

    // ---------------------------------------------------------------- 页面上的读数是旧的
    // 后端的另一个实例还没有同步时，页面读到的就是旧值。这里直接改后端来造出这个状态：
    // 页面显示 $1.25，实际已经是 $3.00。管理员想定回 $1.25，输入的数和页面上的一样，也要能保存。
    check(
      (await setStored(String(DOLLAR * 3))).ok,
      '（准备）页面还显示 $1.25，后端已经被改成 $3.00'
    );
    await open();
    check(
      (await admin.js(`${INPUT}.value`)) === '1.25' &&
        (await admin.js(PREVIEW)) === 'This is the current amount.',
      '弹窗里是页面上的 $1.25'
    );
    const beforeSame = saves().length;
    await admin.click(dialogButton('Save'));
    await noDialog(admin);
    check(
      saves().length === beforeSame + 1 &&
        (await stored()) === String(DOLLAR * 1.25),
      '金额和页面上显示的相同时也能保存：后端改回了 $1.25',
      await stored()
    );

    // ---------------------------------------------------------------- 保存的结果不明
    // 一、后端处理完了，响应没有回到页面；随后读到的正是刚提交的数：按保存成功处理
    await open();
    await admin.fill(INPUT, '2');
    const readsA = reads().length;
    const dropResponse = await admin.failRequests(
      '*/api/option',
      'PUT',
      'Response'
    );
    await admin.click(dialogButton('Save'));
    await waitToast(admin, 'Registration bonus set to $2.00.');
    await noDialog(admin);
    check(
      (await dropResponse()) === 1,
      '（准备）保存的请求到了后端，响应被拦掉了'
    );
    check(
      (await stored()) === String(DOLLAR * 2) && reads().length === readsA + 1,
      '响应没有回来时读了一遍，读到的就是刚提交的 $2.00',
      { stored: await stored(), reads: reads().length - readsA }
    );
    check(
      (await admin.js(AMOUNT)) === '$2.00' &&
        !(await cardText()).includes(UNCONFIRMED),
      '按保存成功处理：卡片显示 $2.00，没有“没有确认”的提示',
      await cardText()
    );

    // 二、网络断了：保存的请求和随后的读取都没有到后端
    await open();
    await admin.fill(INPUT, '4');
    let stop = await intercept(() => 'fail');
    let seen;
    try {
      await admin.click(dialogButton('Save'));
      await admin.wait(
        `__q.text(__q.dialog()).includes('${UNCERTAIN}') && !${INPUT}.disabled`,
        '请求没有到后端、读也读不到：提示结果不明'
      );
    } finally {
      seen = await stop();
    }
    check(
      seen.join() === 'PUT,GET',
      '（准备）保存和随后的读取都被拦在了发出之前',
      seen
    );
    check(
      (await stored()) === String(DOLLAR * 2),
      '后端的值没有变',
      await stored()
    );
    check((await admin.js(`${INPUT}.value`)) === '4', '输入框里还是填的 4');
    check(
      (await admin.js(AMOUNT)) === '$2.00' &&
        (await admin.js(NOTE)).includes(UNCONFIRMED) &&
        !(await cardText()).includes('Unable to load'),
      '卡片还显示原来的 $2.00，并提示上一次修改没有确认',
      await cardText()
    );
    await admin.screenshot(SHOTS + '/29-registration-bonus-uncertain.png');
    // 网络恢复之后再保存一次
    await admin.click(dialogButton('Save'));
    await waitToast(admin, 'Registration bonus set to $4.00.');
    await noDialog(admin);
    check(
      (await stored()) === String(DOLLAR * 4),
      '再保存一次生效',
      await stored()
    );
    check(
      (await admin.js(AMOUNT)) === '$4.00' &&
        !(await cardText()).includes(UNCONFIRMED),
      '保存成功之后卡片显示 $4.00，“没有确认”的提示消失',
      await cardText()
    );

    // 三、后端处理完了，响应没有回来；随后读到的是旧值（落到了还没有同步的实例上）
    await open();
    await admin.fill(INPUT, '5');
    stop = await intercept((method, atResponse) =>
      method === 'GET' ? optionList(DOLLAR * 4) : atResponse ? 'fail' : 'pass'
    );
    try {
      await admin.click(dialogButton('Save'));
      await admin.wait(
        `__q.text(__q.dialog()).includes('${UNCERTAIN}') && !${INPUT}.disabled`,
        '读到的不是刚提交的数：仍然提示结果不明'
      );
    } finally {
      seen = await stop();
    }
    check(
      seen.join() === 'PUT,GET' && (await stored()) === String(DOLLAR * 5),
      '（准备）这一次其实已经存上了 $5.00，读取拿到的是旧的 $4.00',
      { seen, stored: await stored() }
    );
    await admin.click(dialogButton('Cancel'));
    await noDialog(admin);
    check(
      (await admin.js(AMOUNT)) === '$4.00' &&
        (await admin.js(NOTE)).includes(UNCONFIRMED),
      '关掉弹窗之后卡片显示读到的 $4.00，并留着“没有确认”的提示',
      await cardText()
    );
    await sleep(300);
    await admin.screenshot(SHOTS + '/30-registration-bonus-unconfirmed.png');
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(`${AMOUNT} === '$5.00'`, '重新打开页面读到 $5.00');
    check(
      !(await cardText()).includes(UNCONFIRMED),
      '重新打开页面之后没有“没有确认”的提示'
    );

    // 四、请求没有到后端，随后读到的是另一个数（别人改过）：照实显示读到的
    await open();
    await admin.fill(INPUT, '6');
    stop = await intercept((method) =>
      method === 'GET' ? optionList(DOLLAR * 7) : 'fail'
    );
    try {
      await admin.click(dialogButton('Save'));
      await admin.wait(
        `__q.text(__q.dialog()).includes('${UNCERTAIN}') && !${INPUT}.disabled`,
        '读到的是另一个数：提示结果不明'
      );
    } finally {
      await stop();
    }
    check(
      (await admin.js(AMOUNT)) === '$7.00' &&
        (await admin.js(NOTE)).includes(UNCONFIRMED) &&
        (await admin.js(PREVIEW)) === 'Each new account will receive $6.00.',
      '卡片照实显示读到的 $7.00，弹窗里还是要保存的 $6.00',
      await cardText()
    );
    await admin.click(dialogButton('Save'));
    await waitToast(admin, 'Registration bonus set to $6.00.');
    await noDialog(admin);
    check(
      (await stored()) === String(DOLLAR * 6) &&
        (await admin.js(AMOUNT)) === '$6.00' &&
        !(await cardText()).includes(UNCONFIRMED),
      '再保存一次：后端和卡片都是 $6.00',
      await cardText()
    );

    // 五、金额没有改动、响应没有回来：读到的和提交的一样，但也和提交之前一样，说明不了这次存上了没有
    await open();
    const dropSame = await admin.failRequests(
      '*/api/option',
      'PUT',
      'Response'
    );
    try {
      await admin.click(dialogButton('Save'));
      await admin.wait(
        `__q.text(__q.dialog()).includes('${UNCERTAIN}') && !${INPUT}.disabled`,
        '金额没有改动时读到同一个数：仍然提示结果不明'
      );
    } finally {
      await dropSame();
    }
    check(
      (await admin.js(AMOUNT)) === '$6.00' &&
        (await admin.js(NOTE)).includes(UNCONFIRMED),
      '读到的数和提交之前一样时不当成已经确认',
      await cardText()
    );
    await admin.click(dialogButton('Save'));
    await noDialog(admin);
    check(
      (await stored()) === String(DOLLAR * 6) &&
        !(await cardText()).includes(UNCONFIRMED),
      '再保存一次成功，提示消失',
      await cardText()
    );

    // ---------------------------------------------------------------- 后端明确拒绝
    await open();
    await admin.fill(INPUT, '8');
    const readsRefused = reads().length;
    stop = await intercept((method) =>
      method === 'PUT'
        ? { json: { success: false, message: 'Simulated refusal.' } }
        : 'pass'
    );
    try {
      await admin.click(dialogButton('Save'));
      await admin.wait(
        `__q.text(__q.dialog()).includes('Simulated refusal.') && !${INPUT}.disabled`,
        '后端明确拒绝时显示它给的原因'
      );
    } finally {
      await stop();
    }
    await sleep(300);
    check(
      !(await dialogText(admin)).includes(UNCERTAIN) &&
        reads().length === readsRefused &&
        !(await cardText()).includes(UNCONFIRMED) &&
        (await admin.js(AMOUNT)) === '$6.00',
      '明确的拒绝不算结果不明：没有去读，卡片不变，也没有“没有确认”的提示',
      { dialog: await dialogText(admin), card: await cardText() }
    );
    await admin.click(dialogButton('Cancel'));
    await noDialog(admin);
    await open();
    check(
      !(await dialogText(admin)).includes('Simulated refusal.') &&
        (await admin.js(`${INPUT}.value`)) === '6',
      '再打开弹窗时上一次的提示已经清掉，输入框回到当前的金额'
    );
    await admin.press('Escape');
    await noDialog(admin);

    // ---------------------------------------------------------------- 读取失败和重试
    const dropLoad = await admin.failRequests('*/api/option', 'GET', 'Request');
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(
      `__q.text(${CARD}).includes('Unable to load the registration bonus.')`,
      '读不到当前的金额时提示加载失败'
    );
    check(
      (await admin.js(`${change()}.disabled`)) === true &&
        !(await cardText()).includes('$'),
      '读不到时不显示金额，也不能修改'
    );
    await admin.wait(`!!__q.row('Enterprise')`, '等级列表不受影响');
    await dropLoad();
    await admin.click(`__q.byText('button', 'Retry', ${CARD})`, '重试');
    await admin.wait(`${AMOUNT} === '$6.00'`, '重试之后显示 $6.00');

    // ---------------------------------------------------------------- 库里的值不是金额
    // 两头带空白的值后端解析失败、按 0 赠送：卡片不能去掉空白把它显示成 $0.50
    check(
      (await setStored(' 250000')).ok && (await stored()) === ' 250000',
      '（准备）直接把选项写成带空白的值，后端原样存下'
    );
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(
      `__q.text(${CARD}).includes('${INVALID}')`,
      '库里的值带空白时提示重新设置'
    );
    check(
      !(await cardText()).includes('$0.50'),
      '带空白的值没有被当成 $0.50 显示',
      await cardText()
    );
    check(
      (await newAccount('bonus4')).quota === 0,
      '后端这时按 0 赠送：新建的账号没有余额'
    );

    // 负数后端会照着发：金额照实显示，同时提示改掉
    check((await setStored('-500000')).ok, '（准备）直接把选项写成负数');
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(`${AMOUNT} === '-$1.00'`, '库里是负数时照实显示 -$1.00');
    check(
      (await cardText()).includes(INVALID),
      '负数旁边提示重新设置',
      await cardText()
    );
    await admin.screenshot(SHOTS + '/31-registration-bonus-negative.png');
    check(
      (await newAccount('bonus5')).quota === -DOLLAR,
      '后端这时照着发：新建的账号余额是 -$1.00'
    );
    await open();
    check(
      (await admin.js(`${INPUT}.value`)) === '',
      '负数不填进输入框，由管理员重新填'
    );
    await admin.press('Escape');
    await noDialog(admin);

    check((await setStored('abc')).ok, '（准备）直接把选项写成不是数字的值');
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(
      `__q.text(${CARD}).includes('${INVALID}')`,
      '库里的值不是整数时提示重新设置'
    );
    await open();
    check((await admin.js(`${INPUT}.value`)) === '', '弹窗里的输入框是空的');
    await admin.fill(INPUT, '0.000002');
    await admin.wait(
      `${PREVIEW} === 'Each new account will receive $0.000002.'`,
      '不足一分钱的金额照实预览'
    );
    await admin.click(dialogButton('Save'));
    await waitToast(admin, 'Registration bonus set to $0.000002.');
    check((await stored()) === '1', '存成 1 个额度单位', await stored());
    await noDialog(admin);

    // ---------------------------------------------------------------- 换算比例跟着后端
    // 页面用的是同一次读取里后端的 QuotaPerUnit，不是写死的 500000，也不是 localStorage 里的。
    // 两头带空白的比例后端照常用（它先去空白再解析），页面也要认
    check(
      (await setOption('QuotaPerUnit', ' ' + DOLLAR + ' ')).ok &&
        (await setStored(String(DOLLAR / 2))).ok,
      '（准备）换算比例写成两头带空白的 " 500000 "，赠送额度 250000'
    );
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(
      `${AMOUNT} === '$0.50'`,
      '换算比例两头带空白时卡片照常显示 $0.50'
    );
    check(
      (await newAccount('bonus6')).quota === DOLLAR / 2,
      '后端这时照常赠送 250000 个额度单位'
    );

    check(
      (await setOption('QuotaPerUnit', String(DOLLAR * 2))).ok,
      '（准备）后端改成一美元 1000000 个额度单位，赠送额度还是 250000'
    );
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(
      `${AMOUNT} === '$0.25'`,
      '按后端的比例显示：250000 个额度单位是 $0.25'
    );
    await open();
    check(
      (await admin.js(`${INPUT}.value`)) === '0.25',
      '弹窗里按后端的比例是 0.25'
    );
    await admin.fill(INPUT, '0.5');
    await admin.click(dialogButton('Save'));
    await waitToast(admin, 'Registration bonus set to $0.50.');
    check(
      (await stored()) === String(DOLLAR),
      '按后端的比例保存：$0.50 存成 500000 个额度单位',
      await stored()
    );
    await noDialog(admin);
    check(
      (await setOption('QuotaPerUnit', String(DOLLAR))).ok,
      '（准备）把比例改回 500000'
    );

    // ---------------------------------------------------------------- 中文和手机宽度
    await admin.js(
      `document.cookie = 'linkinfra-locale=zh; Path=/; Max-Age=3600'; localStorage.setItem('ezlink-locale-v2', 'zh')`
    );
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(
      `__q.text(${CARD}).includes('注册赠送金额')`,
      '中文界面的卡片'
    );
    const zhCard = await cardText();
    for (const word of [
      '新账号创建时赠送的余额。',
      '修改金额',
      '每个新账号',
      '只对之后创建的账号生效，已有账号和团队成员账号不受影响。',
      '修改后最长需要几分钟才会在所有服务器上生效。'
    ])
      check(zhCard.includes(word), '中文：' + word, zhCard);
    await open('修改金额');
    await admin.fill(INPUT, '0');
    await admin.wait(
      `${PREVIEW} === '新账号将不会获得赠送余额。'`,
      '中文的预览'
    );
    const zhDialog = await dialogText(admin);
    check(
      zhDialog.includes(
        '设置每个新账号创建时获得的赠送余额，填 0 表示不赠送。'
      ) && zhDialog.includes('金额（美元）'),
      '弹窗是中文',
      zhDialog
    );
    await sleep(300);
    await admin.screenshot(SHOTS + '/27-registration-bonus-zh.png');
    await admin.click(dialogButton('保存'));
    await waitToast(admin, '已关闭注册赠送。');
    await noDialog(admin);
    await admin.wait(`${AMOUNT} === '未开启'`, '卡片显示未开启');
    check((await stored()) === '0', '改回 0', await stored());
    check(
      (await newAccount('bonus3')).quota === 0,
      '改回 0 之后新建的账号没有余额'
    );

    await admin.setViewport(390, 844, true);
    await admin.goto(WEB + '/dashboard/setting/discount');
    await admin.wait(`${AMOUNT} === '未开启'`, '手机宽度下的卡片');
    await sleep(500);
    const box = await admin.js(
      `(() => { const c = ${CARD}.getBoundingClientRect(), b = ${change(
        '修改金额'
      )}.getBoundingClientRect(); return [c.left, c.right, b.left, b.right, window.innerWidth]; })()`
    );
    check(
      box[0] >= 0 && box[1] <= box[4] && box[2] >= box[0] && box[3] <= box[1],
      '390px 宽度下卡片和按钮都在屏幕以内',
      box
    );
    await admin.screenshot(SHOTS + '/28-registration-bonus-mobile.png');
  } finally {
    // 中途失败也要改回 0、英文和桌面宽度：后面的检查按这个状态写
    await admin.send('Fetch.disable').catch(() => {});
    admin.eventHandlers.delete('Fetch.requestPaused');
    await setOption('QuotaPerUnit', String(DOLLAR));
    await setStored('0');
    await admin.setViewport(1440, 900);
    await admin.js(
      `document.cookie = 'linkinfra-locale=en; Path=/; Max-Age=3600'; localStorage.setItem('ezlink-locale-v2', 'en')`
    );
  }
  check((await stored()) === '0', '（收尾）注册赠送额度是 0');
});

// ================================================================ 页面错误

await section('页面里的脚本错误', async () => {
  check(
    drawerWarnings.length <= 1 &&
      drawerWarnings.every((text) =>
        text.includes('`DialogContent` requires a `DialogTitle`')
      ),
    '打开手机抽屉菜单时只有原有的那一条无障碍警告',
    drawerWarnings
  );
  for (const [name, list] of [
    ['主账号', owner.errors],
    ['成员', memberErrors],
    ['管理员', admin.errors]
  ]) {
    if (!list) {
      check(false, name + '的页面没有走完，无法判断');
      continue;
    }
    const errors = list.filter(
      (text) => !/Failed to load resource|favicon/.test(text)
    );
    check(
      errors.length === 0,
      name + '的页面没有脚本异常和 console.error',
      errors.slice(0, 5)
    );
  }
});

console.log(`\n通过 ${passed} 项，失败 ${failed.length} 项`);
for (const what of failed) console.log('  FAIL  ' + what);
browser.close();
process.exit(failed.length ? 1 : 0);
