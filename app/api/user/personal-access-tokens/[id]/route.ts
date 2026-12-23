import { ApiHandler } from '@/app/lib/api-handler';
import { NextRequest } from 'next/server';

const handler = new ApiHandler({
  endpoint: '/api/user/personal-access-tokens/:id',
  useParams: true,
  noStore: true
});

async function handle(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!/^[1-9]\d*$/.test(params.id)) {
    return Response.json(
      { success: false, message: 'Invalid token ID.' },
      { status: 400 }
    );
  }
  return request.method === 'PUT'
    ? handler.put(request)
    : handler.delete(request);
}

export const PUT = handle;
export const DELETE = handle;
