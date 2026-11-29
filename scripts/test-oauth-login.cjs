const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const ts = require('typescript');

// The body the signIn callback posts to the backend's OAuth login endpoints.
//
// The backend identifies the user by the id in that body. Until 2026-11-29 the
// callback posted next-auth's `user` object as it was, and `user.id` is a UUID
// that next-auth generates anew on every sign-in, so the same Google account
// got a new backend account each time it signed in. These tests run the code
// of the installed @auth/core that produces `user` and `account`, instead of
// hand-written fixtures, so that they see the ids the library really produces.

function load(file) {
  const compiled = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '..', file), 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020
      }
    }
  );
  const exports = {};
  new Function('require', 'exports', compiled.outputText)(require, exports);
  return exports;
}

const login = load('lib/oauth-login-payload.ts');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// @auth/core is a dependency of next-auth and is installed next to it.
const authCoreDir = path.join(
  path.dirname(require.resolve('next-auth')),
  '..',
  '@auth',
  'core'
);

let authCorePromise;
function authCore() {
  if (!authCorePromise) {
    const load = (file) =>
      import(pathToFileURL(path.join(authCoreDir, file)).href);
    authCorePromise = Promise.all([
      load('lib/actions/callback/oauth/callback.js'),
      load('lib/utils/providers.js'),
      load('providers/google.js'),
      load('providers/github.js')
    ]).then(([callback, providers, google, github]) => ({
      getUserAndAccount: callback.getUserAndAccount,
      parseProviders: providers.default,
      Google: google.default,
      GitHub: github.default
    }));
  }
  return authCorePromise;
}

const silentLogger = { debug() {}, warn() {}, error() {} };

// What next-auth passes to the signIn callback for one sign-in. The providers
// are configured the way auth.config.ts configures them.
async function signInArgs(providerId, profile, tokens) {
  const core = await authCore();
  const { provider } = core.parseProviders({
    providerId,
    url: new URL('https://example.com/api/auth'),
    config: {
      providers: [
        core.GitHub({
          clientId: 'client-id',
          clientSecret: 'client-secret',
          issuer: 'https://github.com/login/oauth'
        }),
        core.Google({ clientId: 'client-id', clientSecret: 'client-secret' })
      ]
    }
  });
  const result = await core.getUserAndAccount(
    profile,
    provider,
    tokens,
    silentLogger
  );
  assert.ok(result, 'next-auth could not build the user from the profile');
  return { user: result.user, account: result.account, profile };
}

const googleProfile = {
  iss: 'https://accounts.google.com',
  sub: '112233445566778899001',
  name: 'Returning User',
  email: 'Returning.User@Example.com',
  email_verified: true,
  picture: 'https://example.com/avatar.png'
};

const githubProfile = {
  id: 583231,
  login: 'octocat',
  name: 'The Octocat',
  email: 'octocat@example.com',
  avatar_url: 'https://example.com/octocat.png'
};

function githubEmails(entries, calls = []) {
  return async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => entries };
  };
}

test('the same Google account sends the same account id on every sign-in', async () => {
  const first = await login.resolveOAuthLoginPayload(
    await signInArgs('google', googleProfile, { id_token: 'x' })
  );
  const second = await login.resolveOAuthLoginPayload(
    await signInArgs('google', googleProfile, { id_token: 'y' })
  );

  assert.equal(first.provider_account_id, '112233445566778899001');
  assert.equal(second.provider_account_id, first.provider_account_id);
  assert.equal(first.email_verified, true);
  assert.equal(first.email, 'returning.user@example.com');
  assert.equal(first.name, 'Returning User');

  // The root cause of the 2026-11-29 incident: next-auth's user.id is random.
  // It stays in the body only so that a backend that has not been upgraded
  // keeps behaving as before.
  assert.match(first.id, UUID);
  assert.match(second.id, UUID);
  assert.notEqual(first.id, second.id);
});

test('the same GitHub account sends the same account id on every sign-in', async () => {
  const calls = [];
  const fetchImpl = githubEmails(
    [{ email: 'octocat@example.com', primary: true, verified: true }],
    calls
  );
  const first = await login.resolveOAuthLoginPayload(
    await signInArgs('github', githubProfile, { access_token: 'gho_first' }),
    fetchImpl
  );
  const second = await login.resolveOAuthLoginPayload(
    await signInArgs('github', githubProfile, { access_token: 'gho_second' }),
    fetchImpl
  );

  // GitHub's id is a number; the backend expects a string.
  assert.strictEqual(first.provider_account_id, '583231');
  assert.strictEqual(second.provider_account_id, '583231');
  assert.equal(first.email_verified, true);
  assert.notEqual(first.id, second.id);

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.github.com/user/emails?per_page=100');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer gho_first');
  assert.equal(calls[1].init.headers.Authorization, 'Bearer gho_second');
});

test('the body is the user object plus the two new fields', async () => {
  const args = await signInArgs('google', googleProfile, {});
  const payload = await login.resolveOAuthLoginPayload(args);

  // A backend that does not know the new fields must receive what it always did.
  const rest = { ...payload };
  delete rest.provider_account_id;
  delete rest.email_verified;
  assert.deepEqual(rest, { ...args.user });
  assert.deepEqual(Object.keys(rest).sort(), ['email', 'id', 'image', 'name']);

  // The backend binds these two strictly: a string and a boolean.
  const sent = JSON.parse(JSON.stringify(payload));
  assert.strictEqual(typeof sent.provider_account_id, 'string');
  assert.strictEqual(typeof sent.email_verified, 'boolean');
});

test('a missing account id is sent as an empty string, never as user.id', () => {
  const user = { id: 'f3b1c2d4-0000-4000-8000-000000000000', email: 'a@b.c' };
  for (const account of [null, undefined, {}, { providerAccountId: null }]) {
    const payload = login.buildOAuthLoginPayload(user, account, true);
    assert.strictEqual(payload.provider_account_id, '');
    assert.strictEqual(payload.id, user.id);
  }
  assert.strictEqual(
    login.buildOAuthLoginPayload(user, { providerAccountId: 42 }, true)
      .provider_account_id,
    ''
  );
});

test('email_verified is true only for the boolean true', () => {
  const user = { id: 'x', email: 'a@b.c' };
  const account = { providerAccountId: '1' };
  for (const value of ['true', 1, {}, null, undefined, false]) {
    assert.strictEqual(
      login.buildOAuthLoginPayload(user, account, value).email_verified,
      false
    );
  }
  assert.strictEqual(
    login.buildOAuthLoginPayload(user, account, true).email_verified,
    true
  );
});

test('Google: verified only when the ID token says so about the same address', () => {
  const verified = { email: 'User@Example.com', email_verified: true };
  assert.equal(login.isGoogleEmailVerified(verified, 'user@example.com'), true);
  assert.equal(
    login.isGoogleEmailVerified(verified, ' USER@example.com '),
    true
  );

  assert.equal(
    login.isGoogleEmailVerified(verified, 'other@example.com'),
    false
  );
  assert.equal(login.isGoogleEmailVerified(verified, ''), false);
  assert.equal(login.isGoogleEmailVerified(verified, null), false);
  assert.equal(login.isGoogleEmailVerified(verified, undefined), false);

  for (const flag of [false, 'true', 1, null, undefined]) {
    assert.equal(
      login.isGoogleEmailVerified(
        { email: 'user@example.com', email_verified: flag },
        'user@example.com'
      ),
      false
    );
  }
  assert.equal(
    login.isGoogleEmailVerified({ email_verified: true }, 'user@example.com'),
    false
  );
  assert.equal(
    login.isGoogleEmailVerified({ email: '', email_verified: true }, ''),
    false
  );
  for (const profile of [null, undefined, 'profile', 42]) {
    assert.equal(
      login.isGoogleEmailVerified(profile, 'user@example.com'),
      false
    );
  }
});

test('Google: an unverified address reaches the backend as unverified', async () => {
  const payload = await login.resolveOAuthLoginPayload(
    await signInArgs('google', { ...googleProfile, email_verified: false }, {})
  );
  assert.equal(payload.provider_account_id, '112233445566778899001');
  assert.equal(payload.email_verified, false);
});

test('GitHub: verified only when the email list marks that address verified', async () => {
  const list = [
    { email: 'old@example.com', primary: false, verified: true },
    { email: 'Octocat@Example.com', primary: true, verified: true },
    { email: 'pending@example.com', primary: false, verified: false }
  ];
  const check = (email, entries = list) =>
    login.isGitHubEmailVerified('gho_token', email, githubEmails(entries));

  assert.equal(await check('octocat@example.com'), true);
  assert.equal(await check('old@example.com'), true);
  assert.equal(await check('pending@example.com'), false);
  assert.equal(await check('stranger@example.com'), false);

  assert.equal(
    await check('a@example.com', [
      { email: 'a@example.com', verified: 'true' }
    ]),
    false
  );
  assert.equal(
    await check('a@example.com', [{ email: 'a@example.com' }]),
    false
  );
  assert.equal(await check('a@example.com', [null, 'a@example.com', 7]), false);
  assert.equal(await check('a@example.com', []), false);
});

test('GitHub: any failure of the lookup counts as unverified', async () => {
  const verified = [{ email: 'a@example.com', verified: true }];
  const ok = githubEmails(verified);

  const notOk = async () => ({ ok: false, json: async () => verified });
  const throws = async () => {
    throw new Error('network down');
  };
  const badJson = async () => ({
    ok: true,
    json: async () => {
      throw new Error('not json');
    }
  });
  const notAList = async () => ({
    ok: true,
    json: async () => ({ message: 'Requires authentication' })
  });

  assert.equal(
    await login.isGitHubEmailVerified('t', 'a@example.com', ok),
    true
  );
  for (const fetchImpl of [notOk, throws, badJson, notAList]) {
    assert.equal(
      await login.isGitHubEmailVerified('t', 'a@example.com', fetchImpl),
      false
    );
  }

  // Without a token or an address there is nothing to look up.
  const calls = [];
  const counting = githubEmails(verified, calls);
  for (const [token, email] of [
    ['', 'a@example.com'],
    [null, 'a@example.com'],
    [undefined, 'a@example.com'],
    ['t', ''],
    ['t', null]
  ]) {
    assert.equal(
      await login.isGitHubEmailVerified(token, email, counting),
      false
    );
  }
  assert.equal(calls.length, 0);
});

test('GitHub: a failed lookup still sends the account id', async () => {
  const payload = await login.resolveOAuthLoginPayload(
    await signInArgs('github', githubProfile, { access_token: 'gho_x' }),
    async () => {
      throw new Error('network down');
    }
  );
  assert.strictEqual(payload.provider_account_id, '583231');
  assert.equal(payload.email_verified, false);
});

test('an unknown provider is never reported as verified', async () => {
  const calls = [];
  const payload = await login.resolveOAuthLoginPayload(
    {
      user: { id: 'x', email: 'user@example.com' },
      account: { provider: 'something-else', providerAccountId: 'abc' },
      profile: { email: 'user@example.com', email_verified: true }
    },
    githubEmails([{ email: 'user@example.com', verified: true }], calls)
  );
  assert.equal(payload.email_verified, false);
  assert.equal(payload.provider_account_id, 'abc');
  assert.equal(calls.length, 0);
});

test('both OAuth branches of the signIn callback build the body this way', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'auth.config.ts'),
    'utf8'
  );
  const start = source.indexOf('async signIn(');
  const end = source.indexOf('async redirect(');
  assert.ok(start > 0 && end > start, 'signIn callback not found');
  const signIn = source.slice(start, end);

  const branch = (provider, next) => {
    const from = signIn.indexOf(`account?.provider === '${provider}'`);
    assert.ok(from >= 0, `${provider} branch not found`);
    const to = next
      ? signIn.indexOf(`account?.provider === '${next}'`)
      : signIn.length;
    return signIn.slice(from, to);
  };

  for (const [provider, next] of [
    ['github', 'google'],
    ['google', null]
  ]) {
    const code = branch(provider, next);
    assert.match(
      code,
      /const params = await resolveOAuthLoginPayload\(\{\s*user,\s*account,\s*profile\s*\}\);/,
      `${provider}: the body must come from resolveOAuthLoginPayload`
    );
    assert.match(
      code,
      new RegExp(`withAffCode\\('/api/${provider}/login'\\)`),
      `${provider}: wrong endpoint`
    );
    assert.match(code, /body: JSON\.stringify\(params\)/);
  }

  // The bug: posting next-auth's user object as the identity.
  assert.doesNotMatch(signIn, /params = \{\s*\.\.\.user\s*\}/);
});
