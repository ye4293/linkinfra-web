import { ApiHandler } from '@/app/lib/api-handler';

const handler = new ApiHandler({
  endpoint: '/api/user/reset',
  requireAuth: false,
  noStore: true
});

export const POST = handler.post;
