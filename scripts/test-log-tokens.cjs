const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const compiled = ts.transpileModule(
  fs.readFileSync(path.join(__dirname, '../lib/log-tokens.ts'), 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020
    }
  }
).outputText;
const tokens = {};
new Function('exports', compiled)(tokens);
const { getLogTokenBreakdown, getCacheReadPercent } = tokens;

test('Claude native logs keep cache outside prompt_tokens', () => {
  // 5m 写入同时出现在细分字段和 cache_creation_input_tokens 里，不能加两遍。
  const breakdown = getLogTokenBreakdown(
    { prompt_tokens: 4, completion_tokens: 47019, cached_tokens: 0 },
    {
      input_tokens: 4,
      output_tokens: 47019,
      claude_cache_creation_5_m_tokens: 48,
      cache_creation_input_tokens: 48,
      cache_read_input_tokens: 220700
    },
    { billing_type: 'token' }
  );
  assert.deepEqual(breakdown, {
    prompt: 4,
    completion: 47019,
    cacheRead: 220700,
    cacheWrite: 48,
    uncachedInput: 4,
    totalInput: 220752,
    reasoning: 0
  });
  assert.equal(getCacheReadPercent(breakdown), 99.9);

  assert.equal(
    getLogTokenBreakdown(
      { prompt_tokens: 10 },
      {
        claude_cache_creation_5_m_tokens: 100,
        claude_cache_creation_1_h_tokens: 200,
        cache_creation_input_tokens: 300
      }
    ).cacheWrite,
    300
  );
  // 上游没给 5m/1h 细分时，用总数。
  const writeOnly = getLogTokenBreakdown(
    { prompt_tokens: 10 },
    { cache_creation_input_tokens: 500 }
  );
  assert.equal(writeOnly.cacheWrite, 500);
  assert.equal(writeOnly.uncachedInput, 10);
  assert.equal(writeOnly.totalInput, 510);
  assert.equal(getCacheReadPercent(writeOnly), null);
});

test('other relay paths count cache inside prompt_tokens', () => {
  // OpenAI Responses
  assert.deepEqual(
    getLogTokenBreakdown(
      { prompt_tokens: 24357, completion_tokens: 289 },
      {
        input_tokens: 24357,
        output_tokens: 289,
        total_tokens: 24646,
        cache_tokens: 13323,
        cache_write_tokens: 11031,
        reasoning_tokens: 64
      },
      { cached_tokens: 13323, cache_write_tokens: 11031 }
    ),
    {
      prompt: 24357,
      completion: 289,
      cacheRead: 13323,
      cacheWrite: 11031,
      uncachedInput: 3,
      totalInput: 24357,
      reasoning: 64
    }
  );
  // Gemini native
  assert.deepEqual(
    getLogTokenBreakdown(
      { prompt_tokens: 9000, completion_tokens: 700, cached_tokens: 8000 },
      {
        input_text: 9000,
        output_text: 400,
        output_reasoning: 300,
        cached_tokens: 8000
      },
      { cached_tokens: 8000 }
    ),
    {
      prompt: 9000,
      completion: 700,
      cacheRead: 8000,
      cacheWrite: 0,
      uncachedInput: 1000,
      totalInput: 9000,
      reasoning: 300
    }
  );
  // Chat completions：没有 usageDetails，只有 billingDetails 和日志行上的 cached_tokens
  const chat = getLogTokenBreakdown(
    { prompt_tokens: 1200, completion_tokens: 30, cached_tokens: 1000 },
    null,
    { cached_tokens: 1000, cache_write_tokens: 100 }
  );
  assert.equal(chat.cacheRead, 1000);
  assert.equal(chat.cacheWrite, 100);
  assert.equal(chat.uncachedInput, 100);
  assert.equal(chat.totalInput, 1200);
  // 没有 billingDetails 的旧日志
  const legacy = getLogTokenBreakdown({ prompt_tokens: 80, cached_tokens: 50 });
  assert.equal(legacy.cacheRead, 50);
  assert.equal(legacy.uncachedInput, 30);
});

test('rows without usable cache data stay at zero', () => {
  const plain = getLogTokenBreakdown({
    prompt_tokens: 10,
    completion_tokens: 20
  });
  assert.deepEqual(plain, {
    prompt: 10,
    completion: 20,
    cacheRead: 0,
    cacheWrite: 0,
    uncachedInput: 10,
    totalInput: 10,
    reasoning: 0
  });
  assert.equal(getCacheReadPercent(plain), null);

  for (const value of [undefined, null, -5, NaN, Infinity, '120', {}]) {
    const breakdown = getLogTokenBreakdown(
      { prompt_tokens: value, completion_tokens: value, cached_tokens: value },
      { cache_read_input_tokens: value, cache_tokens: value },
      { cached_tokens: value, cache_write_tokens: value }
    );
    assert.equal(breakdown.totalInput, 0, String(value));
    assert.equal(breakdown.cacheRead, 0, String(value));
    assert.equal(breakdown.cacheWrite, 0, String(value));
  }

  // 上游报的缓存数比 prompt 还大：和后端一样把未缓存部分截到 0。
  const inconsistent = getLogTokenBreakdown({ prompt_tokens: 100 }, null, {
    cached_tokens: 150
  });
  assert.equal(inconsistent.uncachedInput, 0);
  assert.equal(inconsistent.totalInput, 150);
});

test('cache read percent rounds down to one decimal', () => {
  const percent = (cacheRead, totalInput) =>
    getCacheReadPercent({ cacheRead, totalInput });
  assert.equal(percent(100, 100), 100);
  assert.equal(percent(57, 100), 57);
  assert.equal(percent(1, 3), 33.3);
  assert.equal(percent(9999, 10000), 99.9);
  assert.equal(percent(0, 100), null);
});
