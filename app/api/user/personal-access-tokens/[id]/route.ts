import { ApiHandler } from '@/app/lib/api-handler';
import { NextRequest } from 'next/server';

const handler = new ApiHandler({
  endpoint: '/api/user/personal-access-tokens/:id',
  useParams: true,
  noStore: true
});

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!/^[1-9]\d*$/.test(params.id)) {
    return Response.json(
      { success: false, message: 'Invalid token ID.' },
      { status: 400 }
    );
  }
  return handler.delete(request);
}
