const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

// The catalog helpers have only type imports; transpile with the project's own
// TypeScript version to run regression checks without another test dependency.
const source = readFileSync(
  join(__dirname, '../components/landing/catalog.ts'),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020
  }
});
const catalog = {};
new Function('exports', compiled.outputText)(catalog);

test('source identity survives representative channel changes and separates sources', () => {
  const openai = {
    model_name: 'gpt-6-astra',
    provider: 'OpenAI',
    source_key: 'openai',
    channel_id: 1
  };
  const replacement = { ...openai, channel_id: 5 };
  const azure = {
    ...openai,
    provider: 'Azure',
    source_key: 'azure',
    channel_id: 2
  };
  assert.equal(
    catalog.modelEntryKey(openai),
    catalog.modelEntryKey(replacement)
  );
  assert.notEqual(catalog.modelEntryKey(openai), catalog.modelEntryKey(azure));
  assert.match(catalog.modelDetailHref(azure), /source_key=azure/);
});

test('model discount preserves original prices and applies once across price types', () => {
  const item = {
    base_input_price: 5,
    base_output_price: 30,
    base_fixed_price: 0.1,
    base_duration_price_per_minute: 0.006,
    channel_discount: 1,
    model_discount: 0.53,
    group_prices: []
  };
  const prices = catalog.modelPrices(item, '');
  assert.equal(catalog.formatPrice(prices.input), '$2.65');
  assert.equal(catalog.formatPrice(prices.output), '$15.9');
  assert.equal(catalog.formatPrice(prices.fixed), '$0.053');
  assert.equal(catalog.formatPrice(prices.duration), '$0.00318');
  assert.equal(item.base_input_price, 5);
  item.group_prices = [
    {
      group_key: 'test',
      combined_discount: 0.4,
      final_input_price: 2,
      final_output_price: 12,
      final_fixed_price: 0.04,
      final_duration_price_per_minute: 0.0024
    }
  ];
  assert.equal(catalog.modelPrices(item, 'test').input, 2);
  assert.equal(catalog.modelPrices(item, 'test').discount, 0.4);
  assert.equal(
    catalog.modelPrices(
      { ...item, model_discount: undefined, group_prices: [] },
      ''
    ).input,
    5
  );
});

function model(model_name, overrides = {}) {
  return {
    model_name,
    provider: 'Anthropic',
    price_type: 'ratio',
    base_input_price: 5,
    base_output_price: 25,
    base_fixed_price: 0,
    channel_discount: 1,
    group_prices: [],
    ...overrides
  };
}

test('duration catalog accepts paid and zero tariffs and rejects missing minute prices', async () => {
  const previous = global.fetch;
  try {
    for (const amount of [0, 0.0045]) {
      const item = model('gpt-transcribe', {
        price_type: 'duration',
        base_duration_price_per_minute: amount
      });
      global.fetch = async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            models: [item],
            groups: [],
            providers: [],
            total: 1,
            page_size: 100
          }
        })
      });
      const result = await catalog.fetchCatalog(new AbortController().signal);
      assert.equal(result.models[0].base_duration_price_per_minute, amount);
    }
    for (const amount of [undefined, null, -1, '0.0045', Infinity]) {
      global.fetch = async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            models: [
              model('gpt-transcribe', {
                price_type: 'duration',
                base_duration_price_per_minute: amount
              })
            ],
            total: 1,
            page_size: 100
          }
        })
      });
      await assert.rejects(catalog.fetchCatalog(new AbortController().signal));
    }
  } finally {
    global.fetch = previous;
  }
});

test('model labels preserve version numbers and distinguish thinking variants', () => {
  assert.equal(catalog.modelTitle('deepseek-v3'), 'DeepSeek V3');
  assert.equal(catalog.modelTitle('deepseek-v3.2'), 'DeepSeek V3.2');
  assert.equal(catalog.modelTitle('claude-fable-5-1'), 'Claude Fable 5.1');
  assert.equal(catalog.modelTitle('claude-opus-5-5'), 'Claude Opus 5.5');
  assert.equal(
    catalog.modelTitle('global.anthropic.claude-haiku-4-5-20251001-v1:0'),
    'Claude Haiku 4.5'
  );
  assert.equal(
    catalog.modelTitle('claude-haiku-4-5-20251001-thinking'),
    'Claude Haiku 4.5 Thinking'
  );
});

test('search accepts displayed labels, exact IDs, and the visible provider alias', () => {
  const gpt = model('gpt-6-astra', { provider: 'OpenAI' });
  for (const query of ['gpt6', 'GPT 6', 'gpt-6', 'gpt_6', '  gpt6  ']) {
    assert.equal(catalog.matchesModel(gpt, query), true, query);
  }
  assert.equal(catalog.matchesModel(gpt, 'gpt7'), false);
  assert.equal(
    catalog.matchesModel(model('claude-fable-5-1'), ' Claude Fable 5.1 '),
    true
  );
  assert.equal(
    catalog.matchesModel(model('claude-fable-5-1'), 'claude-fable-5-1'),
    true
  );
  assert.equal(
    catalog.matchesModel(model('glm-5.3', { provider: 'Zhipu' }), 'Z.ai'),
    true
  );
  assert.equal(
    catalog.matchesModel(
      model('deepseek-v3.2', { provider: 'DeepSeek' }),
      'DeepSeek V3.2'
    ),
    true
  );
  assert.equal(
    catalog.matchesModel(model('claude-fable-5-1'), 'unrelated'),
    false
  );
});

test('homepage features the newest direct Opus ahead of Fable', () => {
  const models = [
    model('claude-fable-5-1'),
    model('claude-opus-5-1'),
    model('global.anthropic.claude-opus-5-5'),
    model('claude-opus-5-5-thinking'),
    model('claude-opus-5-5')
  ];
  const featured = catalog.orderModels(models)[0];
  assert.equal(featured.model_name, 'claude-opus-5-5');
  assert.equal(
    catalog.modelDetailHref(featured),
    '/model-plaza/claude-opus-5-5'
  );
});

test('numeric release ordering selects newer direct models without mutating input', () => {
  const models = [
    model('claude-fable-9'),
    model('global.anthropic.claude-fable-12'),
    model('claude-fable-12-thinking'),
    model('claude-fable-12')
  ];
  const original = [...models];
  assert.equal(catalog.orderModels(models)[0].model_name, 'claude-fable-12');
  assert.deepEqual(models, original);
});

test('zero and group prices are respected and invalid display prices are not shown as free', () => {
  const item = model('claude-fable-5-1', {
    group_prices: [
      {
        group_key: 'discount',
        final_input_price: 0,
        final_output_price: 12.5,
        final_fixed_price: 0.2
      }
    ]
  });
  assert.deepEqual(catalog.modelPrices(item, 'discount'), {
    input: 0,
    output: 12.5,
    fixed: 0.2,
    duration: undefined,
    discount: 1
  });
  assert.deepEqual(catalog.modelPrices(item, 'base'), {
    input: 5,
    output: 25,
    fixed: 0,
    duration: undefined,
    discount: 1
  });
  assert.equal(catalog.formatPrice(0), '$0');
  assert.equal(catalog.formatPrice(Infinity), '—');
  assert.equal(catalog.formatPrice(undefined), '—');
});

test('all catalog pages are loaded and repeated IDs are deduplicated', async (t) => {
  const pages = [];
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.signal, controller.signal);
    const page = Number(
      new URL(url, 'http://localhost').searchParams.get('page')
    );
    pages.push(page);
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: {
          models:
            page === 1
              ? [model('claude-fable-9'), model('claude-fable-12')]
              : [model('claude-fable-12')],
          groups: [],
          providers: [],
          total: 3,
          page_size: 2
        }
      })
    };
  });
  const result = await catalog.fetchCatalog(controller.signal);
  assert.deepEqual(pages, [1, 2]);
  assert.equal(result.models.length, 2);
  assert.equal(result.models[0].model_name, 'claude-fable-12');
});

test('nullable empty collections are safe to render', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      success: true,
      data: {
        models: [],
        groups: null,
        providers: null,
        total: 0,
        page_size: 100
      }
    })
  }));
  const result = await catalog.fetchCatalog(new AbortController().signal);
  assert.deepEqual(result.groups, []);
  assert.deepEqual(result.providers, []);
});

test('same model from different channels keeps separate prices and detail links', async (t) => {
  const official = model('deepseek-v3.2', {
    channel_id: 1,
    provider: 'DeepSeek',
    channel_discount: 0.8
  });
  const qianfan = model('deepseek-v3.2', {
    channel_id: 2,
    provider: 'Baidu',
    channel_discount: 0.7
  });
  const secondOfficial = model('deepseek-v3.2', {
    channel_id: 3,
    provider: 'DeepSeek',
    channel_discount: 0.9
  });
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: true,
    json: async () => ({
      success: true,
      data: {
        models:
          new URL(url, 'http://localhost').searchParams.get('page') === '1'
            ? [official, qianfan]
            : [qianfan, secondOfficial],
        groups: [],
        providers: [],
        total: 4,
        page_size: 2
      }
    })
  }));
  const result = await catalog.fetchCatalog(new AbortController().signal);
  assert.equal(result.models.length, 3);
  assert.equal(new Set(result.models.map(catalog.modelEntryKey)).size, 3);
  assert.deepEqual(
    result.models
      .map((m) => [m.channel_id, catalog.modelPrices(m, '').input])
      .sort(),
    [
      [1, 4],
      [2, 3.5],
      [3, 4.5]
    ]
  );
  assert.equal(
    catalog.modelDetailHref(qianfan),
    '/model-plaza/deepseek-v3.2?channel_id=2'
  );
  assert.equal(
    catalog.modelDetailHref(model('org/model')),
    '/model-plaza/org%2Fmodel'
  );
});

test('malformed catalog entries, prices and pagination use the error path', async (t) => {
  let data;
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ success: true, data })
  }));
  for (const invalid of [
    { models: [null], total: 1 },
    { models: [model('bad-price', { base_input_price: 'free' })], total: 1 },
    { models: [], total: 0, page_size: 0 },
    { models: [], total: 0, providers: {} }
  ]) {
    data = invalid;
    await assert.rejects(
      catalog.fetchCatalog(new AbortController().signal),
      /Invalid catalog/
    );
  }
});

test('plaza groups providers by exact model name and preserves the displayed offer', () => {
  const first = {
    model_name: 'claude-opus',
    provider: 'claude / ccmax',
    base_input_price: 2
  };
  const other = { ...first, provider: 'claude / vercel', base_input_price: 4 };
  const rows = catalog.groupModels([
    first,
    other,
    first,
    { ...first, model_name: 'claude-opus-mini' }
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual([...rows[0].providers], [first.provider, other.provider]);
  assert.equal(rows[0].base_input_price, 2);
  assert.equal(catalog.groupModels([other])[0].base_input_price, 4);
});

test('homepage keeps the first offer and features different providers before filling gaps', () => {
  const first = model('opus', {
    provider: 'Anthropic',
    source_key: 'direct',
    channel_discount: 0.5
  });
  const extra = model('sonnet', { provider: 'Anthropic' });
  const alternate = { ...first, provider: 'Azure', source_key: 'azure' };
  const other = model('gpt', { provider: 'OpenAI' });
  const grouped = catalog.groupModels([first, extra, alternate, other]);
  const cards = catalog.showcaseModels(grouped);

  assert.deepEqual(
    cards.map((m) => m.model_name),
    ['opus', 'gpt', 'sonnet']
  );
  assert.equal(
    catalog.modelDetailHref(cards[0]),
    '/model-plaza/opus?source_key=direct'
  );
  assert.equal(catalog.modelPrices(cards[0], '').input, 2.5);
  assert.equal(grouped[1].model_name, 'sonnet');
  assert.deepEqual(catalog.showcaseModels([]), []);
});

test('homepage limits its preview to eight models even with a single provider', () => {
  const rows = Array.from({ length: 12 }, (_, index) =>
    model('model-' + index)
  );
  for (const data of [
    rows,
    rows.map((item, i) => ({ ...item, provider: 'provider-' + i }))
  ]) {
    assert.deepEqual(
      catalog
        .showcaseModels(catalog.groupModels(data))
        .map((m) => m.model_name),
      rows.slice(0, 8).map((m) => m.model_name)
    );
  }
});

test('billing filters count distinct IDs after selecting matching offers', () => {
  const token = model('shared', { provider: 'one' });
  const fixed = model('shared', { provider: 'two', price_type: 'fixed' });
  const timed = model('timed', {
    price_type: 'duration',
    base_duration_price_per_minute: 0.01
  });
  const groups = catalog.modelCollections([token, fixed, timed, token]);
  assert.deepEqual(
    Object.values(groups).map((rows) => rows.length),
    [2, 1, 1, 1]
  );
  assert.equal(groups.all[0].provider, 'one');
  assert.equal(groups.fixed[0].provider, 'two');
  assert.equal(groups.duration[0].base_duration_price_per_minute, 0.01);
});

test('quick search prioritizes exact IDs and titles and preserves provider-specific results', () => {
  const models = [
    model('claude-opus-5-6'),
    model('claude-opus-5'),
    model('claude-opus-5', { provider: 'Azure', source_key: 'azure' })
  ];
  for (const query of [' claude-opus-5 ', 'Claude Opus 5']) {
    const results = catalog.searchModels(models, query);
    assert.equal(results.length, 2);
    assert.equal(results[0].model_name, 'claude-opus-5');
  }
  assert.equal(catalog.searchModels(models, 'Azure')[0].source_key, 'azure');
  assert.equal(
    catalog.searchModels(models, '')[0].model_name,
    'claude-opus-5-6'
  );
  assert.deepEqual(catalog.searchModels(models, 'no-such-model'), []);
});
