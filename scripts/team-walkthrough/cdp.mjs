// 驱动无头 Chrome 的最小工具：通过 DevTools 协议开页面、执行脚本、发真实的鼠标和键盘事件。
// 只依赖 node 自带的 fetch 和 WebSocket。
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** launch.py 写下的状态：运行目录、端口、会话密钥、前端目录。 */
export function readState() {
  const file =
    process.env.TEAM_WALK_STATE ||
    path.join(os.tmpdir(), 'team-walkthrough-current.json');
  if (!existsSync(file)) {
    console.error(
      '环境没有启动：先运行 launch.py（用法见它的开头）。找不到 ' + file
    );
    process.exit(2);
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

// 每个页面加载前注入的查找函数。只找看得见的元素。
const PAGE_HELPERS = `
window.__q = {
  vis(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  },
  all(sel, root) { return Array.from((root || document).querySelectorAll(sel)).filter((el) => this.vis(el)); },
  text(el) { return el ? (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim() : ''; },
  byText(sel, text, root) { return this.all(sel, root).find((el) => this.text(el) === text) || null; },
  hasText(sel, text, root) { return this.all(sel, root).find((el) => this.text(el).includes(text)) || null; },
  dialog() { const list = this.all('[role=dialog]'); return list[list.length - 1] || null; },
  row(text) { return this.all('tbody tr').find((tr) => this.text(tr).includes(text)) || null; },
  cells(text) { const tr = this.row(text); return tr ? Array.from(tr.querySelectorAll('td')).map((td) => this.text(td)) : null; },
  rows() { return this.all('tbody tr').map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => this.text(td))); },
  headers() { return this.all('thead th').map((th) => this.text(th)); },
  menuItem(text) { return this.byText('[role=menuitem]', text); },
  menuItems() { return this.all('[role=menuitem]').map((el) => this.text(el)); },
  option(text) { return this.all('[cmdk-item]').find((el) => this.text(el) === text) || null; },
  toasts() { return this.all('[data-sonner-toast]').map((el) => this.text(el)); },
  nav() { return this.all('aside nav a, aside nav button').map((el) => this.text(el)); },
  body() { return this.text(document.body); },
};
`;

export class Browser {
  static async connect(port) {
    const info = await (
      await fetch(`http://127.0.0.1:${port}/json/version`)
    ).json();
    const ws = new WebSocket(info.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    return new Browser(ws);
  }

  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id === undefined) {
        for (const listener of this.listeners) listener(message);
        return;
      }
      const waiting = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (!waiting) return;
      if (message.error)
        waiting.reject(
          new Error(`${waiting.method}: ${message.error.message}`)
        );
      else waiting.resolve(message.result);
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(
        JSON.stringify({
          id,
          method,
          params,
          ...(sessionId ? { sessionId } : {})
        })
      );
    });
  }

  /** 一个独立的浏览器上下文：有自己的 cookie 和本地存储，相当于另一个人的浏览器。 */
  async newContext() {
    const { browserContextId } = await this.send('Target.createBrowserContext');
    return browserContextId;
  }

  async newPage(contextId, { width = 1440, height = 900 } = {}) {
    const { targetId } = await this.send('Target.createTarget', {
      url: 'about:blank',
      browserContextId: contextId
    });
    const { sessionId } = await this.send('Target.attachToTarget', {
      targetId,
      flatten: true
    });
    const page = new Page(this, sessionId, targetId);
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Network.enable');
    await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: PAGE_HELPERS
    });
    await page.setViewport(width, height);
    return page;
  }

  close() {
    this.ws.close();
  }
}

export class Page {
  constructor(browser, sessionId, targetId) {
    this.browser = browser;
    this.sessionId = sessionId;
    this.targetId = targetId;
    /** 页面里抛出的异常和 console.error。 */
    this.errors = [];
    /** 状态码 >= 400 的响应：[status, method, url]。 */
    this.failures = [];
    /** 发出的请求：[method, url, 请求体]。 */
    this.requests = [];
    /** 其他 DevTools 事件的处理函数，按事件名。 */
    this.eventHandlers = new Map();
    const methods = new Map();
    browser.listeners.add((message) => {
      if (message.sessionId !== sessionId) return;
      const { method, params } = message;
      const handler = this.eventHandlers.get(method);
      if (handler) handler(params);
      if (method === 'Runtime.exceptionThrown')
        this.errors.push(
          'exception: ' +
            (params.exceptionDetails.exception?.description ||
              params.exceptionDetails.text)
        );
      else if (method === 'Runtime.consoleAPICalled' && params.type === 'error')
        this.errors.push(
          'console.error: ' +
            params.args
              .map((arg) => arg.value ?? arg.description ?? '')
              .join(' ')
              .slice(0, 500)
        );
      else if (method === 'Network.requestWillBeSent') {
        methods.set(params.requestId, params.request.method);
        this.requests.push([
          params.request.method,
          params.request.url,
          params.request.postData
        ]);
      } else if (
        method === 'Network.responseReceived' &&
        params.response.status >= 400
      )
        this.failures.push([
          params.response.status,
          methods.get(params.requestId) || '?',
          params.response.url
        ]);
    });
  }

  send(method, params = {}) {
    return this.browser.send(method, params, this.sessionId);
  }

  /**
   * 让匹配的请求失败，模拟网络出错。返回一个函数，调用它恢复正常。
   *
   * stage 是 'Request'（请求没有发出去，服务端没有收到）或 'Response'
   * （服务端已经处理完，响应没有回到页面）。urlPattern 是 DevTools 的通配写法，
   * 只有 method 相同的请求才失败，其余的照常放行。
   */
  async failRequests(urlPattern, method, stage) {
    let failed = 0;
    this.eventHandlers.set('Fetch.requestPaused', (params) => {
      const matches = params.request.method === method;
      if (matches) failed++;
      // 停在响应阶段的请求带着响应的状态码（或者出错的原因），放行时用的命令不一样
      const atResponse =
        params.responseStatusCode !== undefined ||
        params.responseErrorReason !== undefined;
      // 这里的错误只可能是页面已经跳走、请求不在了，不影响结果
      const done = matches
        ? this.send('Fetch.failRequest', {
            requestId: params.requestId,
            errorReason: 'ConnectionReset'
          })
        : this.send(
            atResponse ? 'Fetch.continueResponse' : 'Fetch.continueRequest',
            { requestId: params.requestId }
          );
      done.catch(() => {});
    });
    await this.send('Fetch.enable', {
      patterns: [{ urlPattern, requestStage: stage }]
    });
    return async () => {
      await this.send('Fetch.disable');
      this.eventHandlers.delete('Fetch.requestPaused');
      return failed;
    };
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile
    });
  }

  /** 在页面里执行一个表达式，返回它的值（可以是 Promise）。 */
  async js(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (result.exceptionDetails)
      throw new Error(
        'page script failed: ' +
          (result.exceptionDetails.exception?.description ||
            result.exceptionDetails.text) +
          '\n  in: ' +
          expression.slice(0, 200)
      );
    return result.result.value;
  }

  /** 等表达式变成真值并返回它。超时时带上当前地址和页面文字，方便看卡在哪。 */
  async wait(expression, what = expression, timeout = 15000) {
    const deadline = Date.now() + timeout;
    let last;
    while (Date.now() < deadline) {
      try {
        last = await this.js(expression);
        if (last) return last;
      } catch (error) {
        // 页面正在跳转时执行环境会被销毁，重试
        last = error.message;
      }
      await sleep(100);
    }
    let state = '';
    try {
      state = `\n  url: ${await this.js('location.href')}\n  page: ${(
        await this.js('__q.body()')
      ).slice(0, 700)}`;
    } catch {
      /* ignore */
    }
    throw new Error(
      `timed out waiting for: ${what} (last: ${String(last).slice(
        0,
        200
      )})${state}`
    );
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await this.wait(
      `document.readyState === 'complete' && !!window.__q`,
      'page load ' + url,
      30000
    );
  }

  async mouse(x, y) {
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      buttons: 1,
      clickCount: 1
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      buttons: 0,
      clickCount: 1
    });
  }

  /**
   * 用真实的鼠标事件点一个元素（表达式的值是要点的元素）。
   * 元素不存在、被禁用、被别的东西盖住时等待，超时报错。
   */
  async click(locator, what = locator) {
    const point = await this.wait(
      `(() => {
        const el = ${locator};
        if (!el || !__q.vis(el) || el.disabled) return null;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        if (!top || !(el.contains(top) || top.contains(el))) return null;
        return { x, y };
      })()`,
      'clickable: ' + what
    );
    await this.mouse(point.x, point.y);
  }

  async press(key) {
    const codes = { Enter: 13, Escape: 27, Backspace: 8, Tab: 9 };
    const base = {
      key,
      code: key,
      windowsVirtualKeyCode: codes[key],
      nativeVirtualKeyCode: codes[key]
    };
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      ...base,
      ...(key === 'Enter' ? { text: '\r' } : {})
    });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  }

  /** 点进输入框，选中原有内容，再像键盘输入一样写入新的内容（空字符串表示清空）。 */
  async fill(locator, value, what = locator) {
    await this.click(locator, what);
    await this.js(
      `(() => { const el = document.activeElement; if (el && el.select) el.select(); })()`
    );
    if (value === '') await this.press('Backspace');
    else await this.send('Input.insertText', { text: value });
  }

  async screenshot(path) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png'
    });
    const { writeFileSync } = await import('node:fs');
    writeFileSync(path, Buffer.from(data, 'base64'));
  }

  async close() {
    await this.browser.send('Target.closeTarget', { targetId: this.targetId });
  }
}
