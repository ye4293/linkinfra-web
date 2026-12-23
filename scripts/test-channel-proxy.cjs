const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const source = fs.readFileSync(
  path.join(__dirname, '../lib/channel-proxy.ts'),
  'utf8'
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020
  }
}).outputText;
const api = {};
new Function('exports', compiled)(api);

test('渠道代理可留空，支持四种协议、IPv6 和转义后的凭据', () => {
  for (const raw of [
    '',
    '   ',
    'http://example.com',
    ' https://user:p%40ss@proxy.example:3128/ ',
    'socks5://[::1]:1080',
    'SOCKS5H://user:pass@proxy.example'
  ]) {
    assert.equal(api.isChannelProxy(raw), true, raw);
  }
});

test('拒绝无效代理、路径和查询参数', () => {
  for (const raw of [
    'http://',
    'proxy.example:1080',
    'ftp://example.com',
    'https://host:0',
    'http://host:',
    'http://host:65536',
    'https://host/v1',
    'https://host/..',
    'socks5://host?a=1',
    'socks5h://host#',
    'http://:pass@host:8080',
    'https://user:%0a@host',
    'socks5://user:' + 'p'.repeat(256) + '@host'
  ]) {
    assert.equal(api.isChannelProxy(raw), false, raw);
  }
});
