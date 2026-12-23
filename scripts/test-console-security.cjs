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
    fileName: file,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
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

function configModule(fetcher, jar = { get: () => undefined }) {
  return load(
    'auth.config.ts',
    {
      'next/headers': { cookies: () => jar },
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
      recoveryProof: 'replace-device-only',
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
        'X-MFA-Recovery': 'from-client',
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
      options.headers['X-MFA-Recovery'],
      url.endsWith('/setup') ? 'replace-device-only' : undefined
    );
    assert.equal(
      body.login_proof,
      url.endsWith('/setup') ||
        url.endsWith('/recovery-codes') ||
        url.endsWith('/disable')
        ? privateUser.login_proof
        : undefined
    );
    return Response.json({
      success: true,
      data: { grant: 'fresh-grant', expires_at: 4321 }
    });
  });
  assert.match((await call('disable')).headers.get('set-cookie'), /Max-Age=0/i);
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

test('password, GitHub and Google sign-in pause before issuing a session and use a private cookie', async () => {
  for (const provider of ['credentials', 'github', 'google']) {
    const challenge = '17.' + 'a'.repeat(32);
    const pending = '__Host-linkinfra-pending';
    const store = new Map();
    const jar = {
      set(key, value, options) {
        store.set(key, { value, options });
      },
      get(key) {
        return store.get(key);
      },
      delete(key) {
        store.delete(key);
      }
    };
    const auth = configModule(async (url, options) => {
      assert.equal(options.cache, 'no-store');
      assert.equal(options.redirect, 'error');
      if (url.endsWith('/login/mfa')) {
        const body = JSON.parse(options.body);
        assert.equal(body.challenge, challenge);
        assert.deepEqual(Object.keys(body).sort(), ['challenge', 'code']);
        if (body.code !== '123456')
          return Response.json({ success: false }, { status: 403 });
        return Response.json({
          success: true,
          data: privateUser,
          login_proof: 'private-proof',
          recovery_proof: 'private-recovery'
        });
      }
      assert.equal(
        url,
        'https://backend.example/api/' +
          (provider === 'credentials' ? 'user' : provider) +
          '/login'
      );
      return Response.json({ success: false, code: 'mfa_required', challenge });
    }, jar);
    const config = await auth.createAuthConfig();
    const credentials = config.providers[2];
    const user =
      provider === 'credentials'
        ? await credentials.authorize({
            username: 'member',
            password: 'example'
          })
        : { id: 'provider-user' };
    const account = { provider };
    assert.equal(
      await config.callbacks.signIn({
        user,
        account,
        credentials: { callbackUrl: '//other.example' }
      }),
      '/sign-in/mfa'
    );
    assert.equal(
      await config.callbacks.jwt({ user, account, token: {} }),
      null
    );
    assert.deepEqual(jar.get(pending), {
      value: challenge,
      options: {
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 300
      }
    });
    assert.equal(
      await credentials.authorize({
        mfaCode: '999999',
        challenge: 'from-client'
      }),
      null
    );
    assert.ok(jar.get(pending));
    const confirmed = await credentials.authorize({
      mfaCode: '123456',
      challenge: 'from-client'
    });
    assert.equal(jar.get(pending), undefined);
    assert.equal(
      await credentials.authorize({ mfaCode: '123456', challenge }),
      null
    );
    const token = await config.callbacks.jwt({
      token: {},
      user: confirmed,
      account: { provider: 'credentials' }
    });
    assert.equal(token.loginProof, 'private-proof');
    assert.equal(token.recoveryProof, 'private-recovery');
    const session = await config.callbacks.session({
      token,
      session: { user: {} }
    });
    assert.equal(JSON.stringify(session).includes('private-'), false);
  }
});

test('only personal token creation and permission edits forward the server proof', async () => {
  for (const endpoint of [
    '/api/user/personal-access-tokens',
    '/api/user/personal-access-tokens/:id',
    '/api/user/self'
  ]) {
    const { ApiHandler } = load(
      'app/lib/api-handler.ts',
      {
        '@/auth': {
          serverAuth: async () => ({
            user: { accessToken: 'bearer', loginProof: 'private-proof' }
          })
        },
        './console-security': {
          sameOrigin: () => true,
          consoleHeaders: () => ({})
        }
      },
      async (url, { method, headers }) => {
        assert.equal(
          headers.get('X-Login-Proof'),
          (endpoint.endsWith('personal-access-tokens') && method === 'POST') ||
            (endpoint.endsWith('personal-access-tokens/:id') &&
              method === 'PUT')
            ? 'private-proof'
            : null
        );
        return Response.json({ success: true });
      }
    );
    const handler = new ApiHandler({
      endpoint,
      useParams: endpoint.endsWith(':id')
    });
    for (const method of ['get', 'post', 'put', 'delete']) {
      const request = new NextRequest(site + endpoint.replace(':id', '7'), {
        headers: { ...origin, 'X-Login-Proof': 'client-value' },
        method: method.toUpperCase()
      });
      assert.equal((await handler[method](request)).status, 200);
    }
  }
});

function mediaLogs(role, fetcher) {
  return load(
    'app/lib/media-logs.ts',
    {
      '@/auth': { serverAuth: async () => ({ user: { role } }) },
      './console-security': {
        consoleHeaders: () => ({ 'X-MFA-Session': 'bound-session' })
      },
      '@/lib/searchparams': {
        searchParamsCache: {
          all: () => ({ page: 2, limit: 50, task_id: 'a+b', channel: '17' })
        }
      }
    },
    fetcher
  ).loadMediaLogs;
}

test('media lists target the exact Gin route without following authenticated redirects', async () => {
  const data = { list: [{ task_id: 'a+b' }], total: 51 };
  for (const role of [1, 10, 100]) {
    for (const kind of ['image', 'video']) {
      let request;
      const read = mediaLogs(role, async (url, options) => {
        request = { url: new URL(url), options };
        return Response.json({ success: true, data });
      });
      assert.deepEqual(await read(kind), data);
      const { url, options } = request;
      assert.equal(url.pathname, '/api/' + kind + (role === 1 ? '/self' : '/'));
      assert.deepEqual(Object.fromEntries(url.searchParams), {
        page: '2',
        pagesize: '50',
        taskid: 'a+b',
        channel_id: '17'
      });
      assert.equal(options.headers['X-MFA-Session'], 'bound-session');
      assert.equal(options.redirect, 'error');
      assert.equal(options.cache, 'no-store');
    }
  }
});

test('media lists distinguish empty results from failed upstream requests', async () => {
  const data = { list: [], total: 0 };
  const empty = mediaLogs(1, async () =>
    Response.json({ success: true, data })
  );
  assert.deepEqual(await empty('image'), data);
  for (const fetcher of [
    async () => {
      throw new TypeError('unexpected redirect');
    },
    async () => new Response('Bad gateway', { status: 502 }),
    async () => new Response('<html>'),
    async () => Response.json({ success: false, data }),
    async () => Response.json({ success: true, data: { list: {}, total: 0 } })
  ]) {
    assert.equal(await mediaLogs(10, fetcher)('video'), null);
  }
});

test('permission updates and revocation proxy only a positive token ID', async () => {
  const calls = [];
  const route = load('app/api/user/personal-access-tokens/[id]/route.ts', {
    '@/app/lib/api-handler': {
      ApiHandler: class {
        put() {
          calls.push('PUT');
          return new Response();
        }
        delete() {
          calls.push('DELETE');
          return new Response();
        }
      }
    }
  });
  for (const method of ['PUT', 'DELETE']) {
    for (const id of ['0', '-1', '1e2', 'me', '../token', '7']) {
      const request = new NextRequest(
        site + '/api/user/personal-access-tokens/' + id,
        { method }
      );
      assert.equal(
        (await route[method](request, { params: { id } })).status,
        id === '7' ? 200 : 400
      );
    }
  }
  assert.deepEqual(calls, ['PUT', 'DELETE']);
});

test('token templates and custom grants follow current role and known permissions', () => {
  const {
    allowedTemplates,
    grantFor,
    canGrant,
    highImpact,
    scopeLabels,
    scopeSections
  } = load('lib/personal-token.ts');
  const personal = ['profile:read', 'personal:read'];
  const monitor = ['profile:read', 'channels:read', 'logs:read', 'stats:read'];
  const templates = {
    personal,
    monitor,
    management: ['channels:configure', 'channels:delete'],
    operations: ['channels:operate', 'unknown']
  };
  const member = { available_scopes: personal, templates };
  const admin = {
    available_scopes: [...Object.keys(scopeLabels), 'unknown'],
    templates
  };
  assert.deepEqual(allowedTemplates(member), ['personal', 'custom']);
  assert.deepEqual(allowedTemplates(admin), [
    'personal',
    'monitor',
    'management',
    'custom'
  ]);
  assert.deepEqual(grantFor(admin, { scopes: null }), {
    template: 'personal',
    scopes: personal
  });
  assert.equal(
    grantFor(admin, { scopes: monitor.slice().reverse() }).template,
    'monitor'
  );
  assert.equal(grantFor(member, { scopes: monitor }).template, 'custom');
  assert.equal(canGrant(member, monitor), false);
  assert.equal(canGrant(admin, []), false);
  assert.equal(canGrant(admin, [...monitor, monitor[0]]), false);
  assert.equal(canGrant(admin, ['unknown']), false);
  assert.equal(canGrant(admin, monitor), true);
  assert.ok(templates.management.every(highImpact));
  assert.ok(!monitor.some(highImpact));
  for (const scope of Object.keys(scopeLabels)) {
    assert.equal(
      scopeSections.filter(({ resources }) =>
        resources.includes(scope.split(':')[0])
      ).length,
      1
    );
    assert.ok(scopeLabels[scope].every(Boolean));
  }
});

test('select all grants only visible token permissions and keeps individual edits', () => {
  const { Children, isValidElement } = require('react');
  const { TokenPermissions } = load('sections/profile/token-permissions.tsx', {
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': require('lucide-react'),
    '@/lib/utils': { cn: () => '' },
    '@/components/providers/locale-provider': {
      useLocale: () => ({ lang: 'zh' })
    },
    '@/lib/personal-token': load('lib/personal-token.ts')
  });
  const catalog = {
    available_scopes: [
      'profile:read',
      'channels:delete',
      'unknown',
      'profile:read'
    ],
    templates: {}
  };
  let value = { template: 'custom', scopes: ['profile:read'] };
  function controls() {
    const tree = TokenPermissions({
      catalog,
      value,
      onChange: (next) => (value = next)
    });
    const buttons = {};
    const boxes = [];
    function visit(node) {
      if (!isValidElement(node)) return;
      if (node.type === 'button') buttons[node.props.children] = node.props;
      if (node.type === 'input') boxes.push(node.props);
      Children.forEach(node.props.children, visit);
    }
    visit(tree);
    return { buttons, boxes };
  }
  const selectAll = controls().buttons['全选'];
  assert.equal(selectAll.type, 'button');
  assert.equal(selectAll.disabled, false);
  selectAll.onClick();
  assert.deepEqual(value, {
    template: 'custom',
    scopes: ['profile:read', 'channels:delete']
  });
  const selected = controls();
  assert.equal(selected.buttons['全选'].disabled, true);
  assert.equal(selected.boxes.length, 2);
  assert.ok(selected.boxes.every((box) => box.checked));
  selected.boxes[1].onChange();
  assert.deepEqual(value.scopes, ['profile:read']);
  assert.equal(controls().buttons['全选'].disabled, false);
  controls().buttons['清空'].onClick();
  assert.deepEqual(value.scopes, []);
  assert.equal(controls().buttons['清空'].disabled, true);
});

test('channel operation labels distinguish enables, disables and deletions', () => {
  const { auditActionLabel } = load('sections/audit/types.ts');
  for (const [action, label] of Object.entries({
    'channel.test': '测试渠道',
    'channel.copy': '复制渠道',
    'channel.disable_batch': '批量停用渠道',
    'channel.enable_batch': '批量启用渠道',
    'channel.delete_batch': '批量删除渠道',
    'redemption.delete_batch': '批量删除兑换码'
  })) {
    assert.equal(auditActionLabel(action), label);
  }
});
