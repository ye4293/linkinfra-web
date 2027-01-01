// 只显示已识别的网关停止原因。旧记录和未知原因继续展示原有尝试明细。
export function retryStopLabel(
  reason: string | undefined,
  zh: boolean
): string | null {
  switch (reason) {
    case 'retry_limit_reached':
      return zh ? '已达到重试次数上限' : 'Retry limit reached';
    case 'no_available_channel':
      return zh
        ? '没有符合当前请求的可用渠道'
        : 'No eligible channel available';
    case 'channel_lookup_failed':
      return zh ? '渠道查询失败' : 'Channel lookup failed';
    case 'retry_preparation_failed':
      return zh
        ? '重试准备失败，未向下一渠道发出请求'
        : 'Retry preparation failed before the next upstream request';
    default:
      return null;
  }
}
