import { ApiHandler } from '@/app/lib/api-handler';

// 主账号与成员之间的余额流水。
const handler = new ApiHandler({
  endpoint: '/api/sub-user/transfers'
});

export const GET = handler.get;
