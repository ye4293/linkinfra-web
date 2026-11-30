const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, modules = {}) {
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
  new Function('require', 'exports', compiled)((name) => {
    if (name in modules) return modules[name];
    throw new Error(`unexpected import ${name} in ${file}`);
  }, result);
  return result;
}

const team = load('lib/team.ts');
const { createAccountProfileStore } = load('lib/account-profile.ts', {
  './team': team
});

const ok = (data) => ({
  status: 200,
  json: async () => ({ success: true, message: '', data })
});

// 一个可以控制每次请求什么时候返回、返回什么的 fetch。
function controlledFetch() {
  const calls = [];
  const fetcher = (url, init) =>
    new Promise((resolve, reject) => {
      calls.push({ url, init, resolve, reject });
    });
  return { calls, fetcher };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('the profile keeps only the team fields of the signed-in account', async () => {
  const requests = [];
  const store = createAccountProfileStore(async (url, init) => {
    requests.push({ url, init });
    return ok({
      id: 12,
      username: 'owner',
      access_token: 'secret-token',
      quota: 5000,
      parent_id: 0,
      sub_user_seat_limit: 6,
      sub_user_seats_used: 2
    });
  });
  assert.deepEqual(store.getSnapshot(), { userKey: '', profile: null });
  assert.deepEqual(store.getServerSnapshot(), { userKey: '', profile: null });

  const seen = [];
  const stop = store.subscribe(() => seen.push(store.getSnapshot()));
  await store.load('12');
  stop();

  assert.deepEqual(requests, [
    { url: '/api/user/self', init: { cache: 'no-store' } }
  ]);
  assert.deepEqual(store.getSnapshot(), {
    userKey: '12',
    profile: { parent_id: 0, sub_user_seat_limit: 6, sub_user_seats_used: 2 }
  });
  // 订阅者先看到“这个账号还没有资料”，再看到资料
  assert.deepEqual(seen, [
    { userKey: '12', profile: null },
    store.getSnapshot()
  ]);
  assert.equal(team.canManageTeam(0, store.getSnapshot().profile), true);
  assert.equal(team.isMemberAccount(0, store.getSnapshot().profile), false);
});

test('a member account and an old backend are both read without a team', async () => {
  const member = createAccountProfileStore(async () =>
    ok({
      id: 30,
      parent_id: 12,
      sub_user_seat_limit: 0,
      sub_user_seats_used: 0
    })
  );
  await member.load('30');
  assert.equal(
    team.isMemberAccount(undefined, member.getSnapshot().profile),
    true
  );
  assert.equal(
    team.canManageTeam(undefined, member.getSnapshot().profile),
    false
  );

  // 旧版本的后端：没有这三个字段；类型不对的值同样当作没有
  const old = createAccountProfileStore(async () =>
    ok({ id: 12, username: 'owner', sub_user_seat_limit: '6', parent_id: null })
  );
  await old.load('12');
  assert.deepEqual(old.getSnapshot().profile, {
    parent_id: undefined,
    sub_user_seat_limit: undefined,
    sub_user_seats_used: undefined
  });
  assert.equal(
    team.isMemberAccount(undefined, old.getSnapshot().profile),
    false
  );
  assert.equal(team.canManageTeam(undefined, old.getSnapshot().profile), false);
});

test('the profile is cached for a minute and can be refreshed on demand', async () => {
  let clock = 1000;
  let calls = 0;
  const store = createAccountProfileStore(
    async () => ok({ parent_id: 0, sub_user_seat_limit: ++calls }),
    () => clock
  );
  await store.load('1');
  await store.load('1');
  clock += 59999;
  await store.load('1');
  assert.equal(calls, 1);
  clock += 1;
  await store.load('1');
  assert.equal(calls, 2);
  assert.equal(store.getSnapshot().profile.sub_user_seat_limit, 2);
  // 强制刷新不看缓存
  await store.load('1', true);
  assert.equal(calls, 3);
  assert.equal(store.getSnapshot().profile.sub_user_seat_limit, 3);
  // 没有登录的账号不发请求
  await store.load('');
  assert.equal(calls, 3);
});

test('concurrent loads share one request; a forced load waits and reads again', async () => {
  const { calls, fetcher } = controlledFetch();
  const store = createAccountProfileStore(fetcher);
  const first = store.load('1');
  const second = store.load('1');
  await flush();
  assert.equal(calls.length, 1);
  const forced = store.load('1', true);
  await flush();
  assert.equal(calls.length, 1);
  calls[0].resolve(ok({ parent_id: 0, sub_user_seat_limit: 1 }));
  await Promise.all([first, second]);
  await flush();
  // 强制的那一次在前一个请求结束之后重新读
  assert.equal(calls.length, 2);
  calls[1].resolve(ok({ parent_id: 0, sub_user_seat_limit: 5 }));
  await forced;
  assert.equal(store.getSnapshot().profile.sub_user_seat_limit, 5);
});

test('a failed read is not cached and does not drop what was already known', async () => {
  const responses = [
    () => {
      throw new Error('network');
    },
    () => ({
      status: 500,
      json: async () => ({ error: 'Internal Server Error' })
    }),
    // 代理包了一层的 401
    () => ({
      status: 401,
      json: async () => ({
        error: { success: false, message: 'Not logged in.' },
        status: 401,
        message: 'Unauthorized'
      })
    }),
    () => ({
      status: 200,
      json: async () => ({ success: false, message: 'nope' })
    }),
    () => ({
      status: 200,
      json: async () => {
        throw new Error('not json');
      }
    }),
    () => ok(null),
    // data 不是对象：不能当成“读到了一份没有团队字段的资料”
    () => ok('unexpected'),
    () => ok(42),
    () => ok({ parent_id: 0, sub_user_seat_limit: 2 }),
    () => {
      throw new Error('network again');
    }
  ];
  const failures = responses.length - 2;
  let calls = 0;
  const store = createAccountProfileStore(async () => responses[calls++]());
  for (let attempt = 1; attempt <= failures; attempt++) {
    await store.load('1');
    assert.equal(calls, attempt, 'each failure is retried by the next load');
    assert.deepEqual(store.getSnapshot(), { userKey: '1', profile: null });
  }
  await store.load('1');
  assert.equal(store.getSnapshot().profile.sub_user_seat_limit, 2);
  // 读到之后再失败：已经读到的资料留着
  await store.load('1', true);
  assert.equal(calls, failures + 2);
  assert.equal(store.getSnapshot().profile.sub_user_seat_limit, 2);
  // 失败之后缓存作废，下一次不带 force 的调用也会重试
  responses.push(() => ok({ parent_id: 0, sub_user_seat_limit: 9 }));
  await store.load('1');
  assert.equal(calls, failures + 3);
  assert.equal(store.getSnapshot().profile.sub_user_seat_limit, 9);
});

test('switching accounts drops the previous profile at once and ignores its late response', async () => {
  const { calls, fetcher } = controlledFetch();
  const store = createAccountProfileStore(fetcher);

  const owner = store.load('owner');
  await flush();
  calls[0].resolve(ok({ parent_id: 0, sub_user_seat_limit: 6 }));
  await owner;
  assert.equal(team.canManageTeam(0, store.getSnapshot().profile), true);

  // 换成另一个账号：新账号的资料读回来之前，不能还显示上一个账号的团队入口
  const memberLoad = store.load('member');
  assert.deepEqual(store.getSnapshot(), { userKey: 'member', profile: null });
  await flush();
  assert.equal(calls.length, 2);

  // 再换回来，这时 member 的请求还没有返回
  const ownerAgain = store.load('owner');
  assert.deepEqual(store.getSnapshot(), { userKey: 'owner', profile: null });
  await flush();
  assert.equal(calls.length, 3);

  // member 的响应晚到：丢弃
  calls[1].resolve(ok({ parent_id: 7 }));
  await memberLoad;
  assert.deepEqual(store.getSnapshot(), { userKey: 'owner', profile: null });

  calls[2].resolve(ok({ parent_id: 0, sub_user_seat_limit: 3 }));
  await ownerAgain;
  assert.deepEqual(store.getSnapshot(), {
    userKey: 'owner',
    profile: {
      parent_id: 0,
      sub_user_seat_limit: 3,
      sub_user_seats_used: undefined
    }
  });

  // 晚到的失败同样不影响当前账号：当前账号的资料已经读到并缓存之后，
  // 另一个账号的请求才失败。
  const other = store.load('other');
  await flush();
  const back = store.load('owner');
  await flush();
  calls[4].resolve(ok({ parent_id: 0, sub_user_seat_limit: 4 }));
  await back;
  calls[3].reject(new Error('late failure'));
  await other;
  assert.equal(store.getSnapshot().profile.sub_user_seat_limit, 4);
  // 当前账号的缓存没有被别的账号的失败作废。
  // 先看有没有多发请求、再等结果：这里的请求不会自己返回，缓存如果失效了，
  // 直接等会让测试一直挂着，而不是失败。
  const cached = store.load('owner');
  await flush();
  assert.equal(calls.length, 5);
  await cached;
});
