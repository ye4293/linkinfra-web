import { ApiHandler } from '@/app/lib/api-handler';

// 审计日志（管理员）：GET /api/audit/events，对应后端的 controller.GetUserAuditLogs。
const handler = new ApiHandler({
  endpoint: '/api/audit/events',
  noStore: true
});

export const GET = handler.get;
