const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, modules = {}) {
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '..', file), 'utf8'),
    {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
        jsx: ts.JsxEmit.ReactJSX
      }
    }
  );
  const exports = {};
  new Function('require', 'exports', compiled.outputText)(
    (name) => modules[name] || require(name),
    exports
  );
  return exports;
}

const routing = load('lib/provider-routing.ts');

const sources = [
  {
    name: 'anthropic',
    display_name: 'Anthropic',
    models: ['claude-a', 'claude-b', 'claude-direct-only']
  },
  { name: 'vertex', display_name: 'vertex', models: ['claude-a', 'claude-b'] },
  { name: 'aws', display_name: 'AWS', models: ['claude-a', 'claude-aws-only'] }
];
const empty = routing.EMPTY_PROVIDER_ROUTING;

test('reads routing from an API response', () => {
  assert.deepEqual(routing.readProviderRouting(undefined), empty);
  assert.deepEqual(routing.readProviderRouting(null), empty);
  assert.deepEqual(routing.readProviderRouting('vertex'), empty);
  assert.deepEqual(
    routing.readProviderRouting({ order: null, only: false, ignore: null }),
    empty
  );
  assert.deepEqual(
    routing.readProviderRouting({
      order: [' Vertex ', 'anthropic', 'vertex', 3, ''],
      only: true,
      ignore: ['AWS']
    }),
    { order: ['vertex', 'anthropic'], only: true, ignore: ['aws'] }
  );
  // The backend rejects these combinations; a response that has them is repaired instead of resubmitted.
  assert.deepEqual(
    routing.readProviderRouting({
      order: ['vertex'],
      ignore: ['vertex', 'aws']
    }),
    { order: ['vertex'], only: false, ignore: ['aws'] }
  );
  assert.deepEqual(
    routing.readProviderRouting({ order: [], only: true, ignore: [] }),
    empty
  );
  assert.equal(routing.isProviderRoutingEmpty(empty), true);
  assert.equal(
    routing.isProviderRoutingEmpty({ order: [], only: false, ignore: ['aws'] }),
    false
  );
});

test('ignore wins over the selection, and only restricts to it', () => {
  const allowed = (value, name) => routing.providerAllowed(value, name);
  assert.equal(allowed(empty, 'aws'), true);
  const ordered = { order: ['vertex'], only: false, ignore: ['aws'] };
  assert.equal(allowed(ordered, 'vertex'), true);
  assert.equal(allowed(ordered, 'anthropic'), true);
  assert.equal(allowed(ordered, 'aws'), false);
  const only = { order: ['vertex'], only: true, ignore: [] };
  assert.equal(allowed(only, 'vertex'), true);
  assert.equal(allowed(only, 'anthropic'), false);
});

test('editing keeps the routing in a shape the backend accepts', () => {
  let value = routing.selectProvider(empty, 'vertex');
  value = routing.selectProvider(value, 'anthropic');
  value = routing.selectProvider(value, 'vertex');
  assert.deepEqual(value.order, ['vertex', 'anthropic']);

  // "Only selected" cannot be on without a selection.
  assert.equal(routing.setOnlySelected(empty, true).only, false);
  value = routing.setOnlySelected(value, true);
  assert.equal(value.only, true);

  // Ignoring a selected provider removes it from the selection.
  value = routing.toggleIgnoredProvider(value, 'anthropic');
  assert.deepEqual(value, {
    order: ['vertex'],
    only: true,
    ignore: ['anthropic']
  });
  // Selecting an ignored provider removes it from the ignore list.
  value = routing.selectProvider(value, 'anthropic');
  assert.deepEqual(value, {
    order: ['vertex', 'anthropic'],
    only: true,
    ignore: []
  });

  value = routing.reorderProviders(value, ['anthropic', 'vertex']);
  assert.deepEqual(value.order, ['anthropic', 'vertex']);
  assert.equal(value.only, true);

  // Removing the last selected provider turns "only selected" off.
  value = routing.deselectProvider(value, 'anthropic');
  assert.equal(value.only, true);
  value = routing.deselectProvider(value, 'vertex');
  assert.deepEqual(value, empty);

  // The ignore list is kept sorted, and a second toggle removes the entry.
  value = routing.toggleIgnoredProvider(empty, 'vertex');
  value = routing.toggleIgnoredProvider(value, 'aws');
  assert.deepEqual(value.ignore, ['aws', 'vertex']);
  value = routing.toggleIgnoredProvider(value, 'vertex');
  assert.deepEqual(value.ignore, ['aws']);
  // Ignoring the only selected provider also turns "only selected" off.
  value = routing.toggleIgnoredProvider(
    { order: ['vertex'], only: true, ignore: [] },
    'vertex'
  );
  assert.deepEqual(value, { order: [], only: false, ignore: ['vertex'] });

  // Helpers never mutate their input.
  assert.deepEqual(empty, { order: [], only: false, ignore: [] });
});

test('lists the models a routing makes unavailable', () => {
  assert.deepEqual(routing.unavailableModels(sources, empty), []);
  // Other providers still back up the selection while "only" is off.
  assert.deepEqual(
    routing.unavailableModels(sources, {
      order: ['vertex'],
      only: false,
      ignore: []
    }),
    []
  );
  assert.deepEqual(
    routing.unavailableModels(sources, {
      order: ['vertex'],
      only: true,
      ignore: []
    }),
    ['claude-aws-only', 'claude-direct-only']
  );
  assert.deepEqual(
    routing.unavailableModels(sources, {
      order: [],
      only: false,
      ignore: ['aws']
    }),
    ['claude-aws-only']
  );
  assert.deepEqual(
    routing.unavailableModels(sources, {
      order: ['vertex', 'aws'],
      only: true,
      ignore: []
    }),
    ['claude-direct-only']
  );

  const none = {
    order: [],
    only: false,
    ignore: ['anthropic', 'aws', 'vertex']
  };
  assert.deepEqual(routing.usableSources(sources, none), []);
  assert.equal(routing.unavailableModels(sources, none).length, 4);
  assert.deepEqual(
    routing.usableSources(sources, { order: ['aws'], only: true, ignore: [] }),
    [sources[2]]
  );
});

test('flags providers the account cannot use right now', () => {
  assert.deepEqual(routing.unknownProviders(sources, empty), []);
  assert.deepEqual(
    routing.unknownProviders(sources, {
      order: ['vertex', 'openrouter'],
      only: false,
      ignore: ['azure', 'aws']
    }),
    ['azure', 'openrouter']
  );
  // A selection made only of missing providers leaves nothing usable when "only" is on.
  assert.deepEqual(
    routing.usableSources(sources, {
      order: ['openrouter'],
      only: true,
      ignore: []
    }),
    []
  );
});

test('a child selection is exclusive, scoped to its parent and survives editing', () => {
  const rows = [
    { name: 'state-a', provider_group: 'openai', source: 'low', models: ['shared'] },
    { name: 'state-a', provider_group: 'openai', source: 'standard', models: ['premium'] },
    { name: 'state-b', provider_group: 'azure', source: 'low', models: ['azure-only'] }
  ];
  const selected = routing.selectProvider(empty, 'S:openai/low');
  assert.equal(selected.only, true);
  assert.deepEqual(routing.usableSources(rows, selected), [rows[0]]);
  assert.deepEqual(routing.unavailableModels(rows, selected), ['azure-only', 'premium']);
  assert.deepEqual(routing.selectProvider(routing.selectProvider(empty, 'G:openai'), 'S:openai/low'), selected);
  assert.deepEqual(routing.selectProvider(selected, 'G:openai').order, ['G:openai']);
  const wire = { order: [{provider_group: 'openai', source: 'low'}], only: true, ignore: [] };
  assert.deepEqual(routing.writeProviderRouting(selected), wire);
  assert.deepEqual(routing.readProviderRouting(wire), selected);
  const parent = routing.toggleIgnoredProvider(routing.selectProvider(empty, 'G:openai'), 'S:openai/standard');
  assert.deepEqual(routing.usableSources(rows, parent), [rows[0]]);
  const choices = routing.providerChoices(rows, selected);
  assert.deepEqual(choices.find(row => row.name === 'G:openai').models, ['premium', 'shared']);
  assert.ok(!choices.some(row => row.name === 'state-a'));
  assert.deepEqual(routing.unknownProviders(rows, parent), []);
});

test('Claude labels are consistent while saved routing keys stay lowercase', () => {
  const rows = [
    {
      name: 'anthropic',
      display_name: 'Anthropic',
      provider_group: 'claude',
      source: 'ccmax',
      models: ['claude-a'],
      effective_discount: { min: 0.5, max: 0.5 }
    },
    {
      name: 'claude',
      display_name: 'claude',
      provider_group: 'claude',
      source: 'vercel',
      models: ['claude-b'],
      effective_discount: { min: 1, max: 1 }
    }
  ];
  const [group] = routing.groupSources(rows);
  assert.equal(group.key, 'G:claude');
  assert.equal(group.label, 'Claude');
  assert.deepEqual(group.effective_discount, { min: 0.5, max: 1 });
  const selected = routing.selectProvider(empty, 'S:claude/vercel');
  const labels = routing.providerChoices(rows, selected);
  assert.deepEqual(
    labels.map((row) => row.display_name),
    ['Claude', 'Claude / ccmax', 'Claude / vercel']
  );
  assert.deepEqual(routing.writeProviderRouting(selected).order, [
    { provider_group: 'claude', source: 'vercel' }
  ]);
});

test('source prices show zero percent off at full price in English', () => {
  const { createElement } = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const locale = { lang: 'en' };
  const modules = {
    '@/components/providers/locale-provider': { useLocale: () => locale },
    '@/locales/interface-zh.json': require('../locales/interface-zh.json'),
    '@/components/ui/dialog': {},
    '@/components/ui/button': {},
    '@/lib/provider-routing': routing,
    '@/lib/utils': load('lib/utils.ts')
  };
  modules['@/components/locale-text'] = load(
    'components/locale-text.tsx',
    modules
  );
  const { SourcePrice } = load('sections/token/source-picker.tsx', modules);
  const render = (min, max = min) =>
    renderToStaticMarkup(createElement(SourcePrice, { discount: { min, max } }));
  assert.match(render(1), />0% off</);
  assert.match(render(0.5), />50% off</);
  assert.match(render(0.5, 1), />0–50% off</);
  assert.match(render(1.2), />1.2×</);
  locale.lang = 'zh';
  assert.match(render(1), />原价</);
  assert.match(render(0.5, 1), />5–10 折</);
});

test('source tree supports parent, partial, exclusions, prices and priority', () => {
  const rows = [
    { name: 'state-a', provider_group:'openai', source:'low', display_name:'OpenAI', effective_discount:{min:.53,max:.53} },
    { name: 'state-b', provider_group:'openai', source:'low', display_name:'OpenAI', effective_discount:{min:.7,max:.7} },
    { name: 'state-a', provider_group:'openai', source:'standard', display_name:'OpenAI',effective_discount:{min:1,max:1} }
  ];
  const [group] = routing.groupSources(rows);
  const [low, standard] = group.children.map(c=>c.name);
  assert.deepEqual(group.children[0].effective_discount,{min:.53,max:.7});
  assert.deepEqual(group.effective_discount,{min:.53,max:1});
  const whole = routing.editSourceSelection({...empty,order:['first','G:openai','last'],only:true}, 'order',group,[standard],false);
  assert.deepEqual(whole.order,['first',low,'last']);
  const parent = routing.editSourceSelection(empty,'order',group,[group.key],true);
  const excluded = routing.editSourceSelection(parent,'ignore',group,[standard],true);
  assert.deepEqual(excluded.order,[group.key]);
  assert.ok(!routing.sourceChecked(excluded,'order',group,standard));
  assert.ok(routing.sourceChecked(excluded,'order',group,low));
  assert.deepEqual(routing.editSourceSelection(excluded,'order',group,[standard],true),parent);
  assert.deepEqual(routing.editSourceSelection(whole,'order',group,[group.key],true).order,['first',group.key,'last']);
});
