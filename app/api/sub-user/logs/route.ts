import { ApiHandler } from '@/app/lib/api-handler';

const handler = new ApiHandler({
  endpoint: '/api/sub-user/logs',
  noStore: true
});

export const GET = handler.get;
