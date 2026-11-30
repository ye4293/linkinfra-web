import { ApiHandler } from '@/app/lib/api-handler';

// 启用、禁用成员。
const handler = new ApiHandler({
  endpoint: '/api/sub-user/manage'
});

export const POST = handler.post;
