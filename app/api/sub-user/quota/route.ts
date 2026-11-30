import { ApiHandler } from '@/app/lib/api-handler';

// 向成员划拨余额、从成员收回余额。
const handler = new ApiHandler({
  endpoint: '/api/sub-user/quota'
});

export const POST = handler.post;
