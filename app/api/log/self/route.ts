import { ApiHandler } from '@/app/lib/api-handler';

const handler = new ApiHandler({
  endpoint: '/api/log/self',
  noStore: true
});

export const GET = handler.get;
