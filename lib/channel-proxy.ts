// 只做格式检查，代理和上游的地址访问策略由后端执行。
export function isChannelProxy(value: string): boolean {
  const raw = value.trim();
  if (!raw) return true;
  if (
    !/^(?:https?|socks5h?):\/\/[^/?#\s\\]+\/?$/i.test(raw) ||
    /:\/?$/.test(raw)
  )
    return false;

  try {
    const url = new URL(raw);
    const authority = raw.slice(raw.indexOf('//') + 2);
    if (!url.hostname || url.port === '0') return false;
    if (authority.includes('@') && !url.username) return false;
    const user = decodeURIComponent(url.username);
    const pass = decodeURIComponent(url.password);
    if (/[\r\n\0]/.test(user + pass)) return false;
    if (url.protocol.startsWith('socks')) {
      const encoder = new TextEncoder();
      return (
        encoder.encode(user).length <= 255 && encoder.encode(pass).length <= 255
      );
    }
    return true;
  } catch {
    return false;
  }
}
