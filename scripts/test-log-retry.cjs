const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const api = {};
new Function(
  'exports',
  ts.transpileModule(
    require('fs').readFileSync(require.resolve('../lib/log-retry.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }
  ).outputText
)(api);

test('区分重试上限、渠道耗尽、查询失败和请求准备失败', () => {
  const reasons = [
    'retry_limit_reached',
    'no_available_channel',
    'channel_lookup_failed',
    'retry_preparation_failed'
  ];
  for (const zh of [true, false]) {
    const labels = reasons.map((reason) => api.retryStopLabel(reason, zh));
    assert.ok(labels.every(Boolean));
    assert.equal(new Set(labels).size, reasons.length);
  }
  assert.equal(
    api.retryStopLabel('channel_lookup_failed', true),
    '渠道查询失败'
  );
  assert.equal(
    api.retryStopLabel('retry_limit_reached', false),
    'Retry limit reached'
  );
});

test('旧日志和未知原因不显示未识别的内部字段', () => {
  for (const reason of [undefined, '', 'unknown', '__proto__']) {
    assert.equal(api.retryStopLabel(reason, true), null);
  }
});
