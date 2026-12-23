const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { NextRequest } = require('next/server');

const site = 'https://console.example';
const origin = { origin: site, 'sec-fetch-site': 'same-origin' };
const privateUser = {
  id: 17,
  username: 'member',
  role: 1,
  access_token: 'private-bearer',
  login_proof: 'private-proof',
  parent_id: 0
};

function load(
  file,
  mocks = {},
  fetcher = () => assert.fail('unexpected fetch')
) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020
    }
  });
  const exports = {};
  const dependencies = (name) => {
    if (name in mocks) return mocks[name];
    if (name === 'next/server') return require(name);
    if (name.startsWith('next-auth/providers/'))
      return { default: (options) => options };
    assert.fail('unexpected dependency ' + name);
  };
  const env = {
    AUTH_URL: site,
    NEXT_PUBLIC_API_BASE_URL: 'https://backend.example',
    NODE_ENV: 'production',
    OAUTH_LOGIN_SECRET: 'only-on-server'
  };
  new Function('require', 'exports', 'fetch', 'process', compiled.outputText)(
    dependencies,
    exports,
    fetcher,
    { env }
  );
  return exports;
}

function configModule(fetcher) {
  return load(
    'auth.config.ts',
    {
      'next/headers': { cookies: () => ({ get: () => undefined }) },
      '@/lib/team': { toParentId: (value) => Number(value) || 0 },
      '@/lib/aff-code': { sanitizeAffCode: () => '' },
      '@/lib/oauth-login-payload': {
        resolveOAuthLoginPayload: async () => ({})
      },
      '@/lib/oauth-provider-config': {
        getOAuthProviderConfig: async () => ({})
      }
    },
    fetcher
  );
}

test('OAuth proof, bearer and per-login binding stay server-side', async () => {
  const auth = configModule(async (url, options) => {
    assert.equal(url, 'https://backend.example/api/google/login');
    assert.equal(options.headers['X-OAuth-Login-Secret'], 'only-on-server');
    assert.equal(options.redirect, 'error');
    return Response.json({
      success: true,
      data: privateUser,
      login_proof: privateUser.login_proof
    });
  });
  const publicConfig = await auth.createAuthConfig();
  const internal = await auth.createAuthConfig(true);
  assert.deepEqual(publicConfig.providers[0].checks, ['pkce', 'state']);
  assert.deepEqual(publicConfig.providers[1].checks, [
    'pkce',
    'state',
    'nonce'
  ]);
  const account = { provider: 'google' };
  const user = { id: 'random-provider-id' };
  assert.equal(await publicConfig.callbacks.signIn({ user, account }), true);
  const token = await publicConfig.callbacks.jwt({ token: {}, user, account });
  const another = await publicConfig.callbacks.jwt({
    token: {},
    user,
    account
  });
  assert.ok(token.consoleSession);
  assert.notEqual(token.consoleSession, another.consoleSession);
  const session = () => ({ user: { ...privateUser }, expires: 'later' });
  const exposed = await publicConfig.callbacks.session({
    session: session(),
    token
  });
  const internalSession = await internal.callbacks.session({
    session: session(),
    token
  });
  assert.equal(exposed.user.id, '17');
  assert.equal(internalSession.user.accessToken, privateUser.access_token);
  assert.equal(internalSession.user.loginProof, privateUser.login_proof);
  assert.equal(internalSession.user.consoleSession, token.consoleSession);
  for (const value of [
    privateUser.access_token,
    privateUser.login_proof,
    token.consoleSession
  ]) {
    assert.equal(JSON.stringify(exposed).includes(value), false);
  }
});

test('credential login ignores session patches and both JWT readers reject legacy and expired cookies', async () => {
  const auth = configModule(async (url, options) => {
    assert.equal(url, 'https://backend.example/api/user/login');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    return Response.json({ success: true, data: privateUser });
  });
  const config = await auth.createAuthConfig();
  const user = await config.providers[2].authorize({
    username: 'member',
    password: 'example'
  });
  const token = await config.callbacks.jwt({ user, token: {} });
  const patched = await config.callbacks.jwt({
    token,
    trigger: 'update',
    session: { user: { role: 100, accessToken: 'other' } }
  });
  assert.equal(patched.role, 1);
  assert.equal(patched.accessToken, privateUser.access_token);
  for (const reader of [config, auth.default]) {
    assert.ok(await reader.callbacks.jwt({ token }));
    assert.equal(
      await reader.callbacks.jwt({ token: { accessToken: 'old' } }),
      null
    );
    const expired = {
      ...token,
      consoleLoginTime: Date.now() - 12 * 3600 * 1000
    };
    assert.equal(await reader.callbacks.jwt({ token: expired }), null);
  }
  assert.equal(
    await config.callbacks.redirect({
      url: '//elsewhere.example/',
      baseUrl: site
    }),
    site
  );
});

test('Turnstile goes only to challenge endpoints and never enters the URL', async () => {
  const { ApiHandler } = load(
    'app/lib/api-handler.ts',
    {
      '@/auth': {},
      './console-security': {}
    },
    async (url, options) => {
      assert.equal(url.includes('challenge-proof'), false);
      assert.equal(
        options.headers.get('X-Turnstile-Token'),
        url.endsWith('/status') ? null : 'challenge-proof'
      );
      return Response.json({ success: true });
    }
  );
  for (const endpoint of [
    '/api/verification',
    '/api/user/register',
    '/api/reset_password',
    '/api/status'
  ]) {
    const handler = new ApiHandler({
      endpoint,
      requireAuth: false,
      noStore: true
    });
    const request = new NextRequest(site + endpoint, {
      headers: { 'X-Turnstile-Token': 'challenge-proof' }
    });
    const response = await handler.get(request);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
});

function routeFixture(fetcher) {
  const session = {
    user: {
      accessToken: privateUser.access_token,
      consoleSession: 'browser-key',
      loginProof: privateUser.login_proof
    }
  };
  const security = load('app/lib/console-security.ts', {
    'next/headers': {
      cookies: () => ({ get: () => ({ value: 'existing-grant' }) })
    }
  });
  const route = load(
    'app/api/user/mfa/[action]/route.ts',
    {
      '@/auth': { serverAuth: async () => session },
      '@/app/lib/console-security': security
    },
    fetcher
  );
  return async (action, headers = origin, method = 'POST') => {
    const req = new NextRequest(site + '/api/user/mfa/' + action, {
      method,
      headers: {
        ...headers,
        'X-MFA-Session': 'from-client',
        'X-MFA-Grant': 'from-client'
      },
      body:
        method === 'GET'
          ? undefined
          : JSON.stringify({ login_proof: 'from-client', code: '123456' })
    });
    return route[method](req, { params: { action } });
  };
}

test('MFA proxy rejects cross-site requests and unknown actions before forwarding', async () => {
  const call = routeFixture();
  assert.equal(
    (await call('setup', { origin: 'https://elsewhere.example' })).status,
    403
  );
  assert.equal(
    (await call('verify', { 'sec-fetch-site': 'same-site' })).status,
    403
  );
  assert.equal((await call('other')).status, 404);
  assert.equal((await call('verify', origin, 'GET')).status, 404);
  assert.equal((await call('recovery-codes', origin, 'GET')).status, 404);
  assert.equal(
    (await call('recovery-codes', { origin: 'https://elsewhere.example' }))
      .status,
    403
  );
  assert.equal((await call('status')).status, 404);
});

test('MFA proxy pins login proof and stores verified grants only in a short-lived strict HttpOnly cookie', async () => {
  const call = routeFixture(async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer private-bearer');
    assert.equal(options.headers['X-MFA-Session'], 'browser-key');
    assert.equal(options.headers['X-MFA-Grant'], 'existing-grant');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.equal(
      body.login_proof,
      url.endsWith('/setup') || url.endsWith('/recovery-codes')
        ? privateUser.login_proof
        : undefined
    );
    return Response.json({
      success: true,
      data: { grant: 'fresh-grant', expires_at: 4321 }
    });
  });
  const setup = await call('setup');
  assert.equal(setup.headers.get('set-cookie'), null);
  const codes = await call('recovery-codes');
  assert.equal(codes.status, 200);
  assert.equal(codes.headers.get('set-cookie'), null);
  assert.equal((await codes.json()).data.grant, undefined);
  const verified = await call('verify');
  assert.deepEqual(await verified.json(), {
    success: true,
    data: { expires_at: 4321 }
  });
  assert.match(verified.headers.get('cache-control'), /no-store/);
  const cookie = verified.headers.get('set-cookie');
  for (const pattern of [
    /__Host-linkinfra-mfa=fresh-grant/,
    /HttpOnly/i,
    /Secure/i,
    /SameSite=strict/i,
    /Max-Age=300/i,
    /Path=\//
  ]) {
    assert.match(cookie, pattern);
  }
  assert.match(
    (await call('logout-all')).headers.get('set-cookie'),
    /Max-Age=0/i
  );
});

test('unsuccessful verification cannot issue an authorization cookie', async () => {
  const call = routeFixture(async () =>
    Response.json({ success: false, data: { grant: 'untrusted' } })
  );
  const result = await call('verify');
  assert.equal(result.headers.get('set-cookie'), null);
  assert.deepEqual(await result.json(), { success: false, data: {} });
});
