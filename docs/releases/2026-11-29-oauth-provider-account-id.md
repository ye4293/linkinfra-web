# OAuth 登录改传 provider 的账号 ID

配合后端的同名修复使用，方案和验证结果见后端 `docs/plans/2026-11-29-oauth-provider-account-id.md`。没有数据库迁移。**这个前端可以先于后端发布**：对还没有升级的后端，行为与之前完全相同。

## 问题

线上用户换设备后用同一个谷歌账号登录，每次都注册出一个新账号，原账号进不去。

`auth.config.ts` 的 `signIn` 回调把 next-auth 的 `user` 对象原样发给后端的 `/api/google/login`、`/api/github/login`，后端按其中的 `id` 认人。但没有配置数据库适配器时，next-auth 把 `user.id` 设成 `crypto.randomUUID()`，每次登录都不同。provider 的账号 ID 在 `account.providerAccountId` 里，之前没有传过。

第一次登录之后的 30 天靠 next-auth 的会话，不会再调后端，所以要等到换设备、退出登录或会话过期才会出现。

## 改动

- 新增 `lib/oauth-login-payload.ts`，组装发给后端的请求体：
  - `provider_account_id`：`account.providerAccountId`。新后端只按它认人。
  - `email_verified`：provider 是否确认邮箱已验证。谷歌取 ID token 的 `email_verified`（并核对它说的就是要发送的那个地址）；GitHub 用这次登录拿到的 access token 请求 `api.github.com/user/emails`，取对应地址的 `verified`，请求失败或 5 秒超时都当作没有验证。后端用它决定能不能把登录的人和修复前建的旧账号对上。
  - `id`、`name`、`email`、`image`：`user` 对象的原样内容。
- `auth.config.ts` 的 GitHub 和谷歌两个分支改用它。
- 新增 `pnpm test:oauth-login`。

`id` 仍然是随机的 `user.id`，是故意保留的。还没有升级的后端只认 `id`，如果把账号 ID 放进 `id`，旧后端会建一个新号并把账号 ID 绑在它上面，后端升级之后按账号 ID 查到的就是这个新号，原账号再也认不回来。等所有后端实例都升级之后，`id` 可以不再发送。

## 与后端版本的组合

| 后端                           | 这个前端的表现                                                               |
| ------------------------------ | ---------------------------------------------------------------------------- |
| 还没有升级（`v0.1.48` 及更早） | 与之前相同：问题还在，每次重新登录仍会多一个号，但不会更糟                   |
| 已升级                         | 同一个账号每次登录都进同一个本站账号；修复前建的账号在本人下次登录时自动认回 |

反过来，后端先升级而前端还是旧版时，后端会拒绝 OAuth 登录（请求里没有账号 ID），用户会被带到 next-auth 自带的错误页（`/api/auth/error?error=AccessDenied`），直到这个前端发布。修复后的前端在后端拒绝登录时（例如旧账号的邮箱没有通过验证）也是到这个页面。

## 影响

- 每次 GitHub 登录多一次对 `api.github.com` 的请求。
- 邮箱密码登录不受影响。

## 验证

- `pnpm test:oauth-login`（12 项）通过。测试直接运行项目里安装的 `@auth/core` 0.39.0 的代码来生成两次登录的 `user` 和 `account`，断言两次发出的 `provider_account_id` 相同而 `id` 不同。
- 变异检查 17 处（账号 ID 取自 `user.id`、丢掉原有字段、邮箱验证的各种放宽、两个分支改回原样发 `user` 等），对应测试全部失败。
- `tsc --noEmit`、`next build` 通过。ESLint 在新增和修改的代码上没有报错；`auth.config.ts` 里原有的 `no-console` 警告没有动。
- 本地联调：`v0.1.47`（线上版本）和修复版两个后端二进制共用一个临时 SQLite 库，请求体由这里的代码生成。旧后端收到新请求体时与之前相同，真实的账号 ID 没有被写进库；修复版后端上认回了原账号。

没有验证的：真实的谷歌和 GitHub 登录全流程（需要线上的 OAuth 凭据和回调地址），包括真实回调里的 `profile.email_verified` 和对 GitHub 邮箱接口的真实请求，这两处是按 `@auth/core` 的源码和 GitHub 的接口文档写的。发布并升级后端之后，用受影响的账号实际登录一次确认。
