import {
  createSearchParamsCache,
  createSerializer,
  parseAsInteger,
  parseAsString
} from 'nuqs/server';

export const searchParams = {
  page: parseAsInteger.withDefault(1),
  limit: parseAsInteger.withDefault(10),
  q: parseAsString,
  gender: parseAsString,
  task_id: parseAsString,
  provider: parseAsString,
  status: parseAsString,
  categories: parseAsString,
  token_name: parseAsString,
  model_name: parseAsString,
  channel: parseAsString,
  username: parseAsString,
  x_request_id: parseAsString,
  x_response_id: parseAsString,
  type: parseAsString,
  start_timestamp: parseAsString,
  end_timestamp: parseAsString,
  // 审计日志：操作、结果
  action: parseAsString,
  success: parseAsString,
  // 团队页面：按成员筛选（成员账号的 id）
  member: parseAsString
};

export const searchParamsCache = createSearchParamsCache(searchParams);
export const serialize = createSerializer(searchParams);
