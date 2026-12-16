const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const api = {};
new Function(
  'exports',
  ts.transpileModule(
    require('fs').readFileSync(require.resolve('../lib/log-export.ts'), 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020
      }
    }
  ).outputText
)(api);
test('export reads each page once, including the partial last page', async () => {
  const pages = [];
  const rows = await api.collectLogs(async (page) => {
    pages.push(page);
    return {
      total: 11,
      list: [page * 2 - 1, page * 2]
        .filter((id) => id <= 11)
        .map((id) => ({ id }))
    };
  }, 2);
  assert.deepEqual(pages, [1, 2, 3, 4, 5, 6]);
  assert.equal(rows.at(-1).id, 11);
});
test('incomplete and duplicated exports fail', async () => {
  for (const list of [[{ id: 1 }], [{ id: 1 }, { id: 1 }]])
    await assert.rejects(api.collectLogs(async () => ({ total: 2, list }), 2));
});
test('CSV quotes special characters and guards spreadsheet formulas', () => {
  assert.equal(api.csvCell('a,"b"'), '"a,""b"""');
  assert.equal(api.csvCell('=1+2'), "'=1+2");
  assert.equal(api.csvCell(-2), '-2');
});
