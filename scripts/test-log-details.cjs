const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(module, fetcher) {
  const exports = {};
  const code = ts.transpileModule(
    fs.readFileSync(require.resolve('../lib/' + module + '.ts'), 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020
      }
    }
  ).outputText;
  new Function('exports', 'fetch', code)(exports, fetcher);
  return exports;
}
const { modelPrices, logText, logTiming, elapsed } = load('log-details');

test('旧倍率日志使用原始单价，保留小额价格和免费输出', () => {
  const log = {
    type: 2,
    content:
      '模型倍率 2.50，等级折扣 1.00，渠道折扣 1.00，计费标签折扣 1.00，补全倍率 6.00'
  };
  const details = {
    billing_type: 'token',
    model_ratio: 2.5,
    completion_ratio: 6,
    group_ratio: 0.85
  };
  const summary = 'Input $5 / 1M tokens, output $30 / 1M tokens';
  assert.equal(logText(log, details).note, '');
  assert.equal(logText(log, details).csv, summary);
  assert.equal(logText(log, null).csv, '');
  assert.equal(modelPrices(details).unit(0.1), '$0.5');
  assert.equal(modelPrices(details).unit(1.25), '$6.25');
  assert.equal(modelPrices(details).unit(undefined), '—');
  assert.equal(
    modelPrices({ ...details, model_ratio: 0.015, completion_ratio: 0 })
      .summary,
    'Input $0.03 / 1M tokens, output $0 / 1M tokens'
  );
  assert.equal(
    modelPrices({ billing_type: 'fixed_price', model_price: 0.000025 }).summary,
    '$0.000025 / request'
  );
  assert.equal(modelPrices({ billing_type: 'token' }).summary, '');
});

test('仅提取精确的多模态单价，过滤旧图片计费模板', () => {
  for (const content of [
    '$0.012 / image',
    '$0.000023 / minute',
    'Text input $5 / 1M tokens, audio output $12 / 1M tokens'
  ]) {
    const row = { type: 2, content };
    assert.equal(modelPrices(null, row).summary, content);
    assert.equal(logText(row, null).note, '');
    assert.equal(
      modelPrices(null, { ...row, content: content + ', private' }).summary,
      ''
    );
  }
  const legacy = {
    type: 2,
    content:
      'Gemini Form Request - Model: example, group ratio: 0.85, quota: 123'
  };
  assert.equal(logText(legacy, null).csv, '');
  assert.equal(logText(legacy, null).note, '');
});

test('多模态按请求当时的分项单价展示和导出，缓存使用对应模态的费率', () => {
  const billing = {
    billing_type: 'token',
    model_ratio: 0.25,
    completion_ratio: 6,
    token_rates: [
      { item: 'Text input', tokens: 1000, usd_per_million: 0.5 },
      { item: 'Cached audio', tokens: 1000, usd_per_million: 0.1 },
      { item: 'Image output', tokens: 30, usd_per_million: 23 }
    ]
  };
  const summary =
    'Text input $0.5 / 1M tokens, Cached audio $0.1 / 1M tokens, Image output $23 / 1M tokens';
  const { rates } = modelPrices(billing);
  assert.deepEqual(rates, billing.token_rates);
  assert.equal(modelPrices(billing).summary, summary);
  assert.equal(logText({ type: 2, content: summary }, billing).csv, summary);
  assert.equal(logText({ type: 2, content: summary }, billing).note, '');
  assert.deepEqual(
    modelPrices({
      ...billing,
      token_rates: [null, { item: 'private', tokens: 1, usd_per_million: 1 }]
    }).rates,
    []
  );
});

test('保留原生路径的安全选项及故障信息', () => {
  const log = {
    type: 2,
    content: 'Claude API /v1/messages?key=private&beta=true'
  };
  assert.deepEqual(logText(log, null), {
    note: '',
    path: '/v1/messages?beta=true',
    csv: '/v1/messages?beta=true'
  });
  const error = { type: 5, content: 'Model ratio is not configured' };
  assert.equal(logText(error, null).csv, error.content);
  assert.equal(logText(error, null).note, error.content);
  assert.equal(
    logText({ type: 2, content: 'Upstream timeout' }, null).note,
    'Upstream timeout'
  );
});

test('耗时按同一次尝试拆分，缺少网关或首字观测值时不猜测', () => {
  const log = { duration: 4.15, completion_tokens: 28, first_word_latency: 7 };
  const details = { gateway_ms: 11, first_token_ms: 3767 };
  const timing = logTiming(log, details);
  assert.equal(elapsed(timing.gateway), '11ms');
  assert.equal(elapsed(timing.first - timing.gateway), '3.76s');
  assert.equal(timing.speed.toFixed(1), '73.1');
  assert.equal(logTiming(log).first, null);
  assert.equal(logTiming(log).gateway, null);
  assert.equal(
    logTiming(log, { gateway_ms: 10, first_token_ms: 2 }).generation,
    null
  );
  assert.equal(logTiming({ ...log, first_word_latency: 1 }, {}).first, null);
  assert.equal(logTiming({ ...log, first_word_latency: 1 }).first, 1);
});

const response = (total) =>
  Response.json({ success: true, data: { list: [], total } });
test('当前页先可用，延迟统计仅更新总数', async () => {
  const events = [];
  let finish;
  const { loadLogPage } = load('log-page', async (url) => {
    events.push(url);
    if (url.endsWith('view=page')) return response(null);
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const controller = new AbortController();
  const work = loadLogPage(
    '/api/log?page=1',
    true,
    controller.signal,
    () => events.push('rows'),
    (n) => events.push(n)
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(events, [
    '/api/log?page=1&view=page',
    'rows',
    '/api/log?page=1&view=count'
  ]);
  finish(response(345));
  await work;
  assert.equal(events.at(-1), 345);
});

test('已知总数、团队接口和被新筛选替换的请求没有冗余统计', async () => {
  const requests = [];
  const { loadLogPage } = load('log-page', async (url) => {
    requests.push(url);
    return response(4);
  });
  for (const split of [true, false]) {
    await loadLogPage(
      '/api/log?page=1',
      split,
      new AbortController().signal,
      (page) => assert.equal(page.total, 4),
      assert.fail
    );
  }
  const old = new AbortController();
  const pending = loadLogPage(
    '/api/log?page=2',
    true,
    old.signal,
    assert.fail,
    assert.fail
  );
  old.abort();
  await pending;
  assert.deepEqual(requests, ['/api/log?page=1&view=page', '/api/log?page=1']);
});
test('后台统计失败或取消不影响已返回的记录', async () => {
  for (const cancel of [false, true]) {
    const abort = new AbortController();
    let seen = 0;
    const { loadLogPage } = load('log-page', async (url) => {
      if (url.endsWith('view=page')) return response(null);
      if (!cancel) throw Error('stats unavailable');
      abort.abort();
      return response(10);
    });
    await loadLogPage(
      '/api/log?page=1',
      true,
      abort.signal,
      () => seen++,
      assert.fail
    );
    assert.equal(seen, 1);
  }
});
