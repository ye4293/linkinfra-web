import { ApiHandler } from '@/app/lib/api-handler';

const handler = new ApiHandler({
  endpoint: '/api/verification',
  requireAuth: false,
  noStore: true
});

export const GET = handler.get;
