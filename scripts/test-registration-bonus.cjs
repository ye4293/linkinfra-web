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
  new Function('exports', 'require', compiled)(result, (name) => {
    if (!(name in modules)) throw new Error('unexpected import: ' + name);
    return modules[name];
  });
  return result;
}

const team = load('lib/team.ts');
const bonus = load('lib/registration-bonus.ts', { '@/lib/team': team });

// 用码点构造，不在源码里写这个看不见的字符
const BOM = String.fromCharCode(0xfeff);

const options = (quota, rate = '500000') => [
  { key: 'SystemName', value: 'One API' },
  { key: 'QuotaForNewUser', value: quota },
  { key: 'QuotaPerUnit', value: rate }
];

// ---------------------------------------------------------------- 读取

test('the bonus and the exchange rate are read from the option list', () => {
  assert.deepEqual(bonus.parseRegistrationBonus(options('250000')), {
    quota: 250000,
    quotaPerUnit: 500000
  });
  assert.deepEqual(bonus.parseRegistrationBonus(options('0')), {
    quota: 0,
    quotaPerUnit: 500000
  });
  // 数字类型的值也认
  assert.deepEqual(bonus.parseRegistrationBonus(options(100, 1000)), {
    quota: 100,
    quotaPerUnit: 1000
  });
  // 后端的 strconv.ParseInt / ParseFloat 认的另外几种写法：正号、指数、小数点在两头
  for (const [quota, rate, expected] of [
    ['+250000', '+500000', { quota: 250000, quotaPerUnit: 500000 }],
    ['250000', '5e5', { quota: 250000, quotaPerUnit: 500000 }],
    ['250000', '5E+5', { quota: 250000, quotaPerUnit: 500000 }],
    ['250000', '500000.', { quota: 250000, quotaPerUnit: 500000 }],
    ['1', '.5', { quota: 1, quotaPerUnit: 0.5 }],
    // 换算比例后端是先去两头的空白再解析的（赠送额度不去，见下面）
    ['250000', ' 500000', { quota: 250000, quotaPerUnit: 500000 }],
    ['250000', '500000\n', { quota: 250000, quotaPerUnit: 500000 }],
    ['250000', '\t500000 ', { quota: 250000, quotaPerUnit: 500000 }],
    ['-0', '500000', { quota: -0, quotaPerUnit: 500000 }]
  ])
    assert.deepEqual(
      bonus.parseRegistrationBonus(options(quota, rate)),
      expected,
      JSON.stringify([quota, rate])
    );
  // 换算比例不一定是 500000，也不一定是整数
  assert.deepEqual(bonus.parseRegistrationBonus(options('7', '1000000.5')), {
    quota: 7,
    quotaPerUnit: 1000000.5
  });
});

test('nothing is returned without a usable exchange rate or without the option', () => {
  for (const rate of [
    '0',
    '-1',
    '',
    '  ',
    'abc',
    'NaN',
    'Infinity',
    '1e999',
    // Number() 读得出数、后端却解析失败（保留原来的比例）的写法：带进制前缀、中间有空白
    '0x7a120',
    '500 000',
    // trim() 会去掉 U+FEFF，后端的 TrimSpace 不去，带着它的值后端解析不了
    BOM + '500000',
    '500000' + BOM,
    ' ' + BOM + '500000',
    '0b101',
    '0o17',
    '5e',
    '.',
    '-500000',
    null,
    true
  ])
    assert.equal(
      bonus.parseRegistrationBonus(options('250000', rate)),
      null,
      JSON.stringify(rate)
    );
  assert.equal(
    bonus.parseRegistrationBonus([{ key: 'QuotaForNewUser', value: '1' }]),
    null
  );
  assert.equal(
    bonus.parseRegistrationBonus([{ key: 'QuotaPerUnit', value: '500000' }]),
    null
  );
  for (const list of [null, undefined, {}, 'QuotaForNewUser', 5])
    assert.equal(bonus.parseRegistrationBonus(list), null);
  // 列表里混着不成形的项时不报错
  assert.deepEqual(
    bonus.parseRegistrationBonus([null, 'x', 3, {}, ...options('5')]),
    { quota: 5, quotaPerUnit: 500000 }
  );
});

test('a stored value that is not an integer is reported as unreadable, not as an amount', () => {
  for (const stored of [
    'abc',
    '',
    '1.5',
    '1e3',
    '0x10',
    '99999999999999999999', // 超出能精确表示的整数
    '9007199254740992',
    // 两头带空白的值后端解析失败、按 0 处理，不能去掉空白当成金额显示
    ' 250000',
    '250000 ',
    '250000\n',
    '\t250000',
    '250 000',
    '1_000',
    '+',
    '-'
  ])
    assert.deepEqual(
      bonus.parseRegistrationBonus(options(stored)),
      { quota: null, quotaPerUnit: 500000 },
      stored
    );
  // 负数是后端会照着发的值，照实显示出来让管理员改掉
  assert.deepEqual(bonus.parseRegistrationBonus(options('-500000')), {
    quota: -500000,
    quotaPerUnit: 500000
  });
});

// ---------------------------------------------------------------- 输入

test('a dollar amount becomes a whole number of quota units, and 0 is allowed', () => {
  const cases = [
    ['0.5', 250000],
    ['1', 500000],
    [' 2 ', 1000000],
    ['0.000002', 1],
    ['10.25', 5125000],
    ['0', 0],
    ['0.00', 0],
    ['0.000000', 0],
    ['999999999', 499999999500000]
  ];
  for (const [input, quota] of cases)
    assert.deepEqual(
      bonus.parseBonusAmount(input, 500000),
      { ok: true, quota },
      input
    );
  // 浮点乘法的误差不带进结果里
  assert.deepEqual(bonus.parseBonusAmount('1.005', 500000), {
    ok: true,
    quota: 502500
  });
  assert.deepEqual(bonus.parseBonusAmount('0.1', 500000), {
    ok: true,
    quota: 50000
  });
});

test('anything other than a plain non-negative decimal is rejected', () => {
  for (const input of ['', '   '])
    assert.deepEqual(bonus.parseBonusAmount(input, 500000), {
      ok: false,
      message: 'Enter an amount.'
    });
  for (const input of [
    '-1',
    '+1',
    '1e3',
    '0x10',
    '1,000',
    '.5',
    '5.',
    '1.2345678',
    'abc',
    '1 000',
    '５', // 全角数字
    '1000000000', // 整数部分超过 9 位
    'Infinity'
  ])
    assert.deepEqual(
      bonus.parseBonusAmount(input, 500000),
      {
        ok: false,
        message:
          'Enter a plain number with up to 6 decimal places, such as 12.50.'
      },
      input
    );
  assert.deepEqual(bonus.parseBonusAmount('999999999', 1e10), {
    ok: false,
    message: 'The amount is too large.'
  });
});

test('a positive amount that rounds to no quota at all is not saved as 0', () => {
  assert.deepEqual(bonus.parseBonusAmount('0.001', 100), {
    ok: false,
    message: 'This amount is too small to save. Enter 0 to turn the bonus off.'
  });
  // 同样的比例下 0 仍然可以存
  assert.deepEqual(bonus.parseBonusAmount('0', 100), { ok: true, quota: 0 });
});

test('the saved amount is shown in the input as dollars and reads back unchanged', () => {
  const cases = [
    [250000, '0.5'],
    [500000, '1'],
    [0, '0'],
    [1, '0.000002'],
    [5000000, '10'],
    [50000000, '100'],
    [5125000, '10.25'],
    [null, ''],
    [-500000, '']
  ];
  for (const [quota, text] of cases)
    assert.equal(bonus.bonusAmountInput(quota, 500000), text, String(quota));
  // 最后一个是输入框接受的最大金额（整数部分 9 位）
  for (const quota of [
    0, 1, 2, 3, 49999, 250000, 500000, 123456789, 499999999500000
  ])
    assert.deepEqual(
      bonus.parseBonusAmount(bonus.bonusAmountInput(quota, 500000), 500000),
      { ok: true, quota },
      String(quota)
    );
});

// ---------------------------------------------------------------- 接口

async function withFetch(handler, run) {
  const previous = global.fetch;
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  try {
    await run(calls);
  } finally {
    global.fetch = previous;
  }
}

const reply = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => {
    if (body === undefined) throw new SyntaxError('not json');
    return body;
  }
});

test('reading asks the option endpoint once and returns the parsed values', async () => {
  await withFetch(
    () => reply(200, { success: true, data: options('250000') }),
    async (calls) => {
      assert.deepEqual(await bonus.readRegistrationBonus(), {
        ok: true,
        data: { quota: 250000, quotaPerUnit: 500000 }
      });
      assert.equal(calls.length, 1);
      assert.equal(calls[0].url, '/api/option');
      assert.equal(calls[0].init.method, undefined);
      assert.equal(calls[0].init.cache, 'no-store');
      assert.equal(calls[0].init.credentials, 'include');
    }
  );
});

test('reading fails when the request fails or the answer has no usable values', async () => {
  const failures = [
    () => reply(200, { success: false, message: 'no permission' }),
    () => reply(403, { error: { success: false, message: 'no permission' } }),
    () => reply(500, { error: 'Internal Server Error' }),
    () => reply(200, undefined),
    () => reply(200, { success: true, data: [] }),
    () => reply(200, { success: true, data: options('250000', '0') }),
    () => {
      throw new TypeError('network');
    }
  ];
  for (const handler of failures)
    await withFetch(handler, async () => {
      const result = await bonus.readRegistrationBonus();
      assert.equal(result.ok, false);
      assert.equal(result.message, 'Unable to load the registration bonus.');
    });
});

test('saving writes only this option, as a string of quota units', async () => {
  await withFetch(
    () => reply(200, { success: true, message: '' }),
    async (calls) => {
      assert.deepEqual(await bonus.saveRegistrationBonus(250000), {
        ok: true,
        data: null
      });
      assert.deepEqual(await bonus.saveRegistrationBonus(0), {
        ok: true,
        data: null
      });
      // 能精确表示的最大整数也不会写成指数
      await bonus.saveRegistrationBonus(Number.MAX_SAFE_INTEGER);
      assert.equal(calls.length, 3);
      for (const call of calls) {
        assert.equal(call.url, '/api/option');
        assert.equal(call.init.method, 'PUT');
        assert.equal(call.init.headers['Content-Type'], 'application/json');
        assert.equal(call.init.cache, 'no-store');
        assert.equal(call.init.credentials, 'include');
      }
      assert.deepEqual(
        calls.map((call) => JSON.parse(call.init.body)),
        [
          { key: 'QuotaForNewUser', value: '250000' },
          { key: 'QuotaForNewUser', value: '0' },
          { key: 'QuotaForNewUser', value: '9007199254740991' }
        ]
      );
    }
  );
});

test('a value the backend would misread is never sent', async () => {
  await withFetch(
    () => reply(200, { success: true }),
    async (calls) => {
      for (const quota of [-1, 1.5, NaN, Infinity, 2 ** 53, '5', null])
        await assert.rejects(
          bonus.saveRegistrationBonus(quota),
          RangeError,
          String(quota)
        );
      assert.equal(calls.length, 0);
    }
  );
});

test('a refusal carries the reason, and an unknown outcome is marked as such', async () => {
  await withFetch(
    () => reply(200, { success: false, message: 'Invalid parameter' }),
    async () => {
      const result = await bonus.saveRegistrationBonus(1);
      assert.equal(result.ok, false);
      assert.equal(result.message, 'Invalid parameter');
      assert.equal(result.uncertain, undefined);
    }
  );
  await withFetch(
    () => reply(403, { error: { success: false, message: 'no permission' } }),
    async () => {
      const result = await bonus.saveRegistrationBonus(1);
      assert.equal(result.ok, false);
      assert.equal(result.message, 'no permission');
      assert.equal(result.uncertain, undefined);
    }
  );
  const unknown = [
    () => reply(500, { error: 'Internal Server Error' }),
    () => reply(502, undefined),
    () => reply(200, undefined), // 状态是成功，响应体没有读出来
    () => {
      throw new TypeError('network');
    }
  ];
  for (const handler of unknown)
    await withFetch(handler, async () => {
      const result = await bonus.saveRegistrationBonus(1);
      assert.equal(result.ok, false);
      assert.equal(result.uncertain, true);
    });
});

// 一直不返回、直到被中止的请求。和真的 fetch 一样，信号已经中止时立刻失败
const hanging = (url, init) =>
  new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('aborted', 'AbortError'));
    if (init.signal.aborted) stop();
    else init.signal.addEventListener('abort', stop);
  });
// 响应头回来了、响应体一直读不完的请求
const stalledBody = (url, init) => ({
  status: 200,
  ok: true,
  json: () => hanging(url, init)
});

test('a request that gets no answer is given up after the time limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const handler of [hanging, stalledBody])
    await withFetch(handler, async (calls) => {
      const reading = bonus.readRegistrationBonus();
      const saving = bonus.saveRegistrationBonus(250000);
      assert.equal(calls.length, 2);
      // 先让两个请求各自走到等待的地方（等响应，或者等响应体），再推进时间
      await new Promise((resolve) => setImmediate(resolve));
      t.mock.timers.tick(bonus.REQUEST_TIMEOUT_MS - 1);
      assert.deepEqual(
        calls.map((call) => call.init.signal.aborted),
        [false, false]
      );
      t.mock.timers.tick(1);
      assert.deepEqual(
        calls.map((call) => call.init.signal.aborted),
        [true, true]
      );
      const read = await reading;
      assert.equal(read.ok, false);
      assert.equal(read.message, 'Unable to load the registration bonus.');
      // 保存等不到结果时后端可能已经处理完了：结果不明，不是明确的失败
      const saved = await saving;
      assert.equal(saved.ok, false);
      assert.equal(saved.uncertain, true);
    });
});

test('a finished request leaves no timer behind', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await withFetch(
    () => reply(200, { success: true, data: options('1') }),
    async (calls) => {
      assert.equal((await bonus.readRegistrationBonus()).ok, true);
      assert.equal((await bonus.saveRegistrationBonus(1)).ok, true);
      t.mock.timers.tick(bonus.REQUEST_TIMEOUT_MS * 2);
      assert.deepEqual(
        calls.map((call) => call.init.signal.aborted),
        [false, false]
      );
    }
  );
});

test('reading stops when the caller gives up', async () => {
  await withFetch(hanging, async (calls) => {
    const controller = new AbortController();
    const reading = bonus.readRegistrationBonus(controller.signal);
    assert.equal(calls[0].init.signal.aborted, false);
    controller.abort();
    assert.equal(calls[0].init.signal.aborted, true);
    assert.equal((await reading).ok, false);
  });
  // 调用之前就已经放弃的：请求一发出去就是中止的，不等到时限
  await withFetch(hanging, async (calls) => {
    const controller = new AbortController();
    controller.abort();
    const reading = bonus.readRegistrationBonus(controller.signal);
    assert.equal(calls[0].init.signal.aborted, true);
    assert.equal((await reading).ok, false);
  });
});

// ---------------------------------------------------------------- 翻译

test('every message of the registration bonus card has a Chinese translation', () => {
  const messages = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '..', 'locales', 'interface-zh.json'),
      'utf8'
    )
  );
  const sources = [
    'sections/setting/registration-bonus-settings.tsx',
    'lib/registration-bonus.ts'
  ].map((file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
  // 组件里交给 tr() 的文案，加上库里作为提示返回的那几句
  const keys = new Set();
  for (const source of sources) {
    for (const match of source.matchAll(/tr\(\s*'((?:[^'\\]|\\.)+)'/g))
      keys.add(match[1]);
    for (const match of source.matchAll(
      /(?:message:|const [A-Z_]+ =)\s*'((?:[^'\\]|\\.)+)'/g
    ))
      keys.add(match[1]);
  }
  for (const reason of ['empty', 'invalid', 'too-large'])
    keys.add(team.amountErrorMessage(reason));
  keys.delete('QuotaForNewUser');
  keys.delete('QuotaPerUnit');
  assert.ok(keys.size >= 18, 'found ' + keys.size + ' messages');
  for (const key of keys)
    assert.equal(typeof messages[key], 'string', 'no translation: ' + key);
  // 带占位符的文案，译文里要有同样的占位符
  for (const key of keys)
    assert.deepEqual(
      (messages[key].match(/\{\w+\}/g) || []).sort(),
      (key.match(/\{\w+\}/g) || []).sort(),
      key
    );
});
