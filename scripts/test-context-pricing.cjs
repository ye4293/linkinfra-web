const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const source = fs.readFileSync(
  require.resolve('../lib/context-pricing.ts'),
  'utf8'
);
const api = {};
new Function(
  'exports',
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020
    }
  }).outputText
)(api);
const tier = { after: 272000, input: 2, output: 1.5 };
const model = {
  model_name: 'gpt-6.3-astra',
  input_price: 8,
  context_pricing: { tiers: [tier] }
};
test('12h USD prices convert to input ratios while preserving explicit free writes', () => {
  assert.equal(
    api.contextPayload(model, [tier], '20').pricing.write_12h_ratio,
    2.5
  );
  assert.equal(
    api.contextPayload(model, [tier], '0').pricing.write_12h_ratio,
    0
  );
  assert.equal(
    api.contextPayload(model, [tier], '').pricing.write_12h_ratio,
    undefined
  );
});
test('tier editor only removes the selected model and includes original pricing for conflict detection', () => {
  assert.deepEqual(api.contextPayload(model, [], ''), {
    model_name: model.model_name,
    previous: model.context_pricing,
    remove: true
  });
});
test('reject unordered, negative, fractional, or invalid input', () => {
  for (const item of [
    tier,
    { ...tier, after: 1.5 },
    { ...tier, after: 300000, output: 0 },
    { ...tier, after: NaN }
  ])
    assert.equal(api.contextPayload(model, [tier, item], ''), null);
  for (const price of ['-1', 'Infinity', 'garbage'])
    assert.equal(api.contextPayload(model, [tier], price), null);
});

test('exact Haiku and Qwen tier suggestions use decimal thresholds and absolute factors', () => {
  const first = api.nextTier('qwen3.7-flash', []);
  const second = api.nextTier('qwen3.7-flash', [first]);
  assert.deepEqual(first, { after: 32000, input: 10 / 3, output: 40 / 13 });
  assert.deepEqual(second, { after: 256000, input: 20 / 3, output: 80 / 13 });
  assert.deepEqual(api.nextTier('qwen3.7-plus-2026-05-26', []), {
    after: 256000,
    input: 3,
    output: 3
  });
  assert.deepEqual(api.nextTier('claude-haiku-5-5', []), {
    after: 100000,
    input: 5,
    output: 5
  });
  assert.equal(api.nextTier('claude-haiku-5-5-other', []).input, 1);
});
