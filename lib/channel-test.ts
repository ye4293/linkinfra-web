export type ChannelTestResult = {
  success: boolean;
  model?: string;
  time: number;
  message: string;
};

export async function testChannel(
  id: number,
  model?: string
): Promise<ChannelTestResult> {
  const start = Date.now();
  const elapsed = () => (Date.now() - start) / 1000;
  try {
    const res = await fetch(`/api/channel/test/${id}`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model })
    });
    const data = await res.json().catch(() => null);
    const success = res.ok && data?.success === true;
    // 非 2xx 时控制台代理会把后端 JSON 放在 error 里。
    const detail = res.ok ? data : data?.error;
    const reason = [
      detail?.error?.message,
      detail?.message,
      data?.message,
      data?.error
    ].find((value) => typeof value === 'string' && value.trim());
    const code = detail?.error_code ?? data?.error_code;
    const status = res.ok ? data?.status_code : res.status;
    const message =
      reason || (res.ok ? 'Invalid channel test response' : res.statusText);
    return {
      success,
      model: data?.model || model,
      time: typeof data?.time === 'number' ? data.time : elapsed(),
      message: success
        ? ''
        : [
            status && !message.includes('HTTP ' + status)
              ? 'HTTP ' + status
              : '',
            message,
            code && !message.includes(String(code)) ? '(' + code + ')' : ''
          ]
            .filter(Boolean)
            .join(' ')
    };
  } catch (error) {
    return {
      success: false,
      model,
      time: elapsed(),
      message:
        error instanceof Error ? error.message : 'Channel test request failed'
    };
  }
}
