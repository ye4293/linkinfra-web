import { ApiHandler } from '@/app/lib/api-handler';

// 同样筛选条件下成员的消耗合计。
const handler = new ApiHandler({
  endpoint: '/api/sub-user/logs/stat'
});

export const GET = handler.get;
