import { ApiHandler } from '@/app/lib/api-handler';

const handler = new ApiHandler({
  endpoint: '/api/reset_password',
  requireAuth: false,
  noStore: true
});

export const POST = handler.post;
