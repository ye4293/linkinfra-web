import { ApiHandler } from '@/app/lib/api-handler';

const handler = new ApiHandler({
  endpoint: '/api/log',
  noStore: true
});

export const GET = handler.get;
