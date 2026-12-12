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
