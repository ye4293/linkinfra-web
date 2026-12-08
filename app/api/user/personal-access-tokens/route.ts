import { ApiHandler } from '@/app/lib/api-handler';

export const dynamic = 'force-dynamic';

const handler = new ApiHandler({
  endpoint: '/api/user/personal-access-tokens',
  noStore: true
});

export const GET = handler.get;
export const POST = handler.post;
