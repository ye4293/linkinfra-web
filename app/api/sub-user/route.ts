import { ApiHandler } from '@/app/lib/api-handler';

// 团队成员（后端叫子用户）的列表、创建、修改。
// 末尾的斜杠不能省：后端的路由是 /api/sub-user/，不带斜杠时 gin 会先回一个重定向。
const handler = new ApiHandler({
  endpoint: '/api/sub-user/'
});

export const GET = handler.get;
export const POST = handler.post;
export const PUT = handler.put;
