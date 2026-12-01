# 充值记录显示“已退款”

配合后端的 Checkout 退款处理使用，方案见后端 `docs/plans/2026-12-01-admin-quota-delta-and-checkout-refund.md` 的 2.2。没有数据库迁移。**前后端可以按任意顺序发布。**

## 背景

后端在 Stripe 的退款事件（`charge.refunded`）里扣回 Checkout 充值入账的额度。全额退款之后，充值订单的状态从 `success` 变成 `refunded`；部分退款的订单仍然是 `success`。

## 改动

`sections/topup/transaction-history.tsx`（充值页面下方的充值记录）：

- 状态多认一个 `refunded`，显示为 `Refunded`。原来不认识的状态会直接显示后端的原文，所以这个前端后发布时，已退款的订单显示成小写的 `refunded`，别的不受影响。
- “Entry type”一栏：已退款的订单当初也是支付回调入账的，照旧显示 `Payment callback`。原来只有 `success` 的订单显示它，别的状态显示 `-`。

没有做的：

- 部分退款的订单没有单独的标记，仍然显示 `Paid`。扣回了多少在用户的日志里（`Top-up <订单号> was partially refunded, … deducted from the balance`）。
- 充值记录里没有“已退金额”一列：后端的充值记录接口不返回它（它记在后端的 `top_up_refunds` 表里）。
- 这张表格在中文界面下也是英文（原来就是，整个组件没有接翻译），新的状态跟着显示英文。

## 与后端版本的组合

| 后端       | 这个前端的表现                                  |
| ---------- | ----------------------------------------------- |
| 还没有升级 | 不会出现 `refunded` 状态，页面与原来相同        |
| 已升级     | 全额退款的订单显示 `Refunded`，入账方式照旧显示 |

## 验证

- `tsc --noEmit`、`next build` 通过；ESLint 在这个文件上改动前后相同（只有原有的一条 `no-console` 警告）；`pnpm test:team` 20 项通过。
- 界面走查（`scripts/team-walkthrough/walk.mjs`，真实的后端二进制加临时 SQLite 库、这份代码的生产构建、无头 Chrome）加了一节，9 项，连同原有的共 224 项全部通过：
  - 后端的充值记录接口返回状态是 `refunded` 的订单时，页面显示 `Refunded`，入账方式是 `Payment callback`，实付金额还在；
  - 已支付、待支付的订单显示与原来相同；
  - 管理员的表格里已退款的订单同样显示 `Refunded`，这一行没有 `Complete` 按钮（只有待支付的订单有）。
- 新前端配旧后端（`walk-old-backend.mjs`，`v0.1.49` 的二进制）用这份构建重跑，29 项通过。

没有验证的：

- 走查里的三笔订单是直接写进临时库的（字段照后端建单和入账时的写法）：充值订单要经过 Stripe 才建得出来，状态也是后端在 Stripe 的退款事件里改的，本地都走不到。所以验证的是“接口返回 `refunded` 时页面怎么显示”，不是从退款到页面的整条链路；后端那一段的验证见后端的计划文档。
- 只在 Chrome 上验证。
