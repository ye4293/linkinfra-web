import { ApiHandler } from '@/app/lib/api-handler';

// 自己的审计记录：GET /api/audit/events/self，对应后端的 controller.GetSelfUserAuditLogs。
const handler = new ApiHandler({
  endpoint: '/api/audit/events/self',
  noStore: true
});

export const GET = handler.get;
