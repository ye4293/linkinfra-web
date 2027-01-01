const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(
  path.join(__dirname, '../lib/channel-test.ts'),
  'utf8'
);
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020
  }
});

function loadTestChannel(fetch) {
  const api = {};
  new Function('exports', 'fetch', outputText)(api, fetch);
  return api.testChannel;
}

test('行内测试保留上游状态、模型、错误码和耗时', async () => {
  const request = loadTestChannel(async (url, options) => {
    assert.equal(url, '/api/channel/test/28');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), {});
    return Response.json({
      success: false,
      status_code: 429,
      model: 'gpt-4o',
      message: 'HTTP 429 · Retry in 20 seconds',
      error_code: 'rate_limit_exceeded',
      time: 0
    });
  });
  assert.deepEqual(await request(28), {
    success: false,
    model: 'gpt-4o',
    time: 0,
    message: 'HTTP 429 · Retry in 20 seconds (rate_limit_exceeded)'
  });
});

test('指定模型测试优先显示代理包装的具体错误，重试后清空', async () => {
  let attempt = 0;
  const request = loadTestChannel(async (_, options) => {
    assert.deepEqual(JSON.parse(options.body), { model: 'gpt-5-codex' });
    if (attempt++ === 0) {
      return Response.json(
        { message: 'Forbidden', error: { message: 'Model access denied' } },
        { status: 403 }
      );
    }
    return Response.json({ success: true, time: 0.52 });
  });
  const first = await request(8, 'gpt-5-codex');
  assert.equal(first.message, 'HTTP 403 Model access denied');
  assert.equal(first.model, 'gpt-5-codex');
  const retry = await request(8, 'gpt-5-codex');
  assert.equal(retry.success, true);
  assert.equal(retry.time, 0.52);
  assert.equal(retry.message, '');
});

test('网关 HTML、网络断开与旧接口消息分别处理', async () => {
  const responses = [
    new Response('<html>bad gateway</html>', { status: 502 }),
    Response.json({ success: false, message: 'No models configured' })
  ];
  const request = loadTestChannel(async () => {
    if (responses.length) return responses.shift();
    throw new Error('Failed to fetch');
  });
  assert.equal((await request(42)).message, 'HTTP 502');
  assert.equal((await request(42)).message, 'No models configured');
  assert.equal((await request(42)).message, 'Failed to fetch');
});
