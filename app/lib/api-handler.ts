import { serverAuth } from '@/auth';
import { consoleHeaders, sameOrigin } from './console-security';
import { NextRequest } from 'next/server';

interface ApiHandlerOptions {
  requireAuth?: boolean;
  endpoint: string;
  useParams?: boolean;
  noStore?: boolean;
}

export class ApiHandler {
  private baseUrl: string;
  private endpoint: string;
  private requireAuth: boolean;
  private useParams: boolean;
  private noStore: boolean;

  constructor(options: ApiHandlerOptions) {
    this.baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || '';
    this.endpoint = options.endpoint;
    this.requireAuth = options.requireAuth ?? true;
    this.useParams = options.useParams ?? false;
    this.noStore = options.noStore ?? false;
  }

  private async getAuthHeaders(method: string) {
    const session = await serverAuth();
    if (!session?.user?.accessToken) return {};
    const headers = consoleHeaders(session);
    if (
      ((method === 'POST' &&
        this.endpoint === '/api/user/personal-access-tokens') ||
        (method === 'PUT' &&
          this.endpoint === '/api/user/personal-access-tokens/:id')) &&
      session.user.loginProof
    ) {
      headers['X-Login-Proof'] = session.user.loginProof;
    }
    if (session.user.id) {
      headers['Ezlinkai-User'] = String(session.user.id);
    }
    return headers;
  }

  private async handleRequest(req: NextRequest, method: string) {
    try {
      if (this.requireAuth && !sameOrigin(req)) {
        return Response.json(
          { success: false, message: 'Forbidden' },
          { status: 403 }
        );
      }
      let endpoint = this.endpoint;
      if (
        /^\/api\/(user|token|option|group|group-config|dashboard|channel|image|video|log)$/.test(
          endpoint
        )
      ) {
        endpoint += '/';
      }

      // 处理路由参数
      if (this.useParams) {
        const url = new URL(req.url);
        const pathParts = url.pathname.split('/');
        const paramPattern = /:[a-zA-Z]+/g;

        // 替换所有 :param 形式的参数
        endpoint = endpoint.replace(paramPattern, () => {
          const paramValue = pathParts[pathParts.length - 1]; // 获取URL最后一段作为参数值
          return paramValue;
        });
      }

      const url = new URL(this.baseUrl + endpoint);
      req.nextUrl.searchParams.forEach((value, key) => {
        url.searchParams.set(key, value);
      });

      const authHeaders = this.requireAuth
        ? await this.getAuthHeaders(method)
        : {};
      const headers = new Headers();
      const challenge = req.headers.get('x-turnstile-token');
      if (
        challenge &&
        [
          '/api/verification',
          '/api/user/register',
          '/api/reset_password'
        ].includes(this.endpoint)
      ) {
        headers.set('X-Turnstile-Token', challenge);
      }
      const isMetrics = this.endpoint.startsWith('/api/model-plaza/metrics/');
      if (isMetrics && req.headers.get('if-none-match')) {
        headers.set('if-none-match', req.headers.get('if-none-match')!);
      }

      // 合并认证头
      Object.entries(authHeaders).forEach(([key, value]) => {
        headers.set(key, value);
      });

      // 构建请求选项
      const fetchOptions: RequestInit = {
        method,
        headers,
        redirect: 'error'
      };
      if (this.requireAuth || isMetrics || this.noStore || method !== 'GET')
        fetchOptions.cache = 'no-store';

      const logList =
        method === 'GET' &&
        (this.endpoint === '/api/log' || this.endpoint === '/api/log/self');
      if (logList) fetchOptions.signal = req.signal;

      // 只对非 GET 请求处理请求体
      if (method !== 'GET') {
        const contentType = req.headers.get('content-type');
        const body = await req.text();

        if (body) {
          fetchOptions.body = body;
          headers.set('content-type', contentType || 'application/json');
          headers.set('content-length', Buffer.byteLength(body).toString());
        }
      }

      const response = await fetch(url.toString(), fetchOptions);
      const responseHeaders = new Headers({
        'Content-Type': 'application/json'
      });
      if (this.requireAuth || this.noStore)
        responseHeaders.set('Cache-Control', 'private, no-store');
      if (isMetrics) {
        responseHeaders.set(
          'Cache-Control',
          response.headers.get('cache-control') || 'private, no-store'
        );
        const etag = response.headers.get('etag');
        if (etag) responseHeaders.set('ETag', etag);
        if (response.status === 304)
          return new Response(null, { status: 304, headers: responseHeaders });
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        return new Response(
          JSON.stringify({
            error: errorData || 'API request failed',
            status: response.status,
            message: response.statusText
          }),
          {
            status: response.status,
            headers: responseHeaders
          }
        );
      }

      // 日志列表包含嵌套的长字符串，直接转发 JSON 流，保留私有、禁止缓存的响应头。
      if (logList)
        return new Response(response.body, { headers: responseHeaders });
      const data = await response.json();
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: responseHeaders
      });
    } catch (error) {
      return new Response(
        JSON.stringify({
          error: 'Internal Server Error'
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        }
      );
    }
  }

  public get = (req: NextRequest) => this.handleRequest(req, 'GET');
  public post = (req: NextRequest) => this.handleRequest(req, 'POST');
  public put = (req: NextRequest) => this.handleRequest(req, 'PUT');
  public delete = (req: NextRequest) => this.handleRequest(req, 'DELETE');
}
