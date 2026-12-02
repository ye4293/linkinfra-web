// 注册赠送金额：新账号创建时赠送的余额，对应后端的 QuotaForNewUser 选项。
//
// 后端存的是额度单位的整数，页面上按美元显示和输入。换算比例取同一次读取里的
// QuotaPerUnit 选项（后端自己用的那个值），不用 localStorage 里的：这个数直接决定
// 每个新账号拿到多少钱，比例错了存进去的就是另一个金额。

import {
  ApiResult,
  amountErrorMessage,
  dollarsToQuota,
  readApiResult
} from '@/lib/team';

export const REGISTRATION_BONUS_OPTION = 'QuotaForNewUser';
const QUOTA_PER_UNIT_OPTION = 'QuotaPerUnit';

/** 一次请求最多等多久。超过就中止：读取算失败，保存算结果不明。 */
export const REQUEST_TIMEOUT_MS = 15000;

// 后端读这两个选项的规则不一样（model/option.go）：
//   - QuotaForNewUser：strconv.ParseInt，不去两头的空白；解析失败按 0，超出 int64 时取最大值。
//   - QuotaPerUnit：先去两头的空白再 strconv.ParseFloat；解析失败或者不是正数时保留原来的值。
// Number() 比它们宽，带空白的、0x 开头的都读得出数来。所以先按后端认的写法卡一遍，
// 免得页面上显示的是一个后端并没有在用的数。
const INTEGER = /^[+-]?\d+$/;
const DECIMAL = /^\+?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
// trim() 和后端的 strings.TrimSpace 去掉的字符只差两个（把全部码点在 Go 和 Node 上各跑过一遍）：
//   - U+FEFF：trim() 去，后端不去。两头带着它的值后端解析不了，这里也不认。
//   - U+0085：后端去，trim() 不去。带着它的比例这里读不出来（卡片显示加载失败），
//     偏严，不会显示出错的金额。
const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);

export interface RegistrationBonus {
  /**
   * 现在保存的赠送额度（额度单位）。库里的值不是后端认的整数写法、或者大到不能精确表示时
   * 是 null：这时页面不显示金额，只提示重新设置。
   */
  quota: number | null;
  /** 一美元对应多少额度单位。 */
  quotaPerUnit: number;
}

function optionText(options: unknown[], key: string): string | null {
  const item = options.find(
    (option) =>
      option !== null &&
      typeof option === 'object' &&
      (option as { key?: unknown }).key === key
  ) as { value?: unknown } | undefined;
  const value = item?.value;
  // 字符串原样返回，写法由调用方按上面的规则判断
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return null;
}

/**
 * 从 GET /api/option 返回的列表里取出注册赠送额度和换算比例。
 * 缺少其中一项、或者换算比例不是后端认的正数写法时返回 null：没有可靠的比例就不能显示，更不能保存。
 */
export function parseRegistrationBonus(
  options: unknown
): RegistrationBonus | null {
  if (!Array.isArray(options)) return null;
  const rateText = optionText(options, QUOTA_PER_UNIT_OPTION);
  const quotaText = optionText(options, REGISTRATION_BONUS_OPTION);
  if (rateText === null || quotaText === null) return null;
  const rate = rateText.includes(BYTE_ORDER_MARK) ? '' : rateText.trim();
  const quotaPerUnit = DECIMAL.test(rate) ? Number(rate) : NaN;
  if (!Number.isFinite(quotaPerUnit) || quotaPerUnit <= 0) return null;
  const quota =
    INTEGER.test(quotaText) && Number.isSafeInteger(Number(quotaText))
      ? Number(quotaText)
      : null;
  return { quota, quotaPerUnit };
}

export type BonusAmountResult =
  | { ok: true; quota: number }
  /** message 是英文文案，同时是 interface-zh.json 的 key。 */
  | { ok: false; message: string };

/**
 * 把输入框里的美元金额换算成额度单位的整数。0 是合法的，表示不赠送。
 * 写法的规则与划拨金额相同（lib/team.ts 的 dollarsToQuota）：普通的十进制数，最多 6 位小数。
 */
export function parseBonusAmount(
  input: string,
  quotaPerUnit: number
): BonusAmountResult {
  const result = dollarsToQuota(input, quotaPerUnit);
  if (result.ok) return result;
  if (result.reason === 'too-small') {
    // dollarsToQuota 是给划拨用的，那里金额必须大于 0。
    if (Number(input.trim()) === 0) return { ok: true, quota: 0 };
    // 填的是正数，换算之后却不足 1 个额度单位：不能悄悄存成 0。
    return {
      ok: false,
      message:
        'This amount is too small to save. Enter 0 to turn the bonus off.'
    };
  }
  return { ok: false, message: amountErrorMessage(result.reason) };
}

/**
 * 额度单位换成填进输入框的美元数：最多 6 位小数，去掉末尾的 0（250000 → "0.5"，0 → "0"）。
 * 没有可用的值（null 或负数）时给空串，由管理员重新填。
 */
export function bonusAmountInput(
  quota: number | null,
  quotaPerUnit: number
): string {
  if (quota === null || quota < 0) return '';
  return (quota / quotaPerUnit).toFixed(6).replace(/\.?0+$/, '');
}

/**
 * 向 /api/option 发一次请求，把结果归一成成功或失败（见 lib/team.ts 的 readApiResult）。
 * 超过 REQUEST_TIMEOUT_MS、或者调用方的 signal 中止时放弃这次请求，按“请求没有发出去”算：
 * 对保存来说这是结果不明，后端可能已经处理完了。
 */
async function requestOption(
  init: RequestInit,
  signal?: AbortSignal
): Promise<ApiResult<unknown>> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  try {
    const response = await fetch('/api/option', {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal
    });
    // 响应体也算在时限之内：中止之后这里读不出来，按没有响应体处理
    return readApiResult<unknown>(
      response.status,
      await response.json().catch(() => null)
    );
  } catch {
    return readApiResult<unknown>(0, null);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

const LOAD_ERROR = 'Unable to load the registration bonus.';

export async function readRegistrationBonus(
  signal?: AbortSignal
): Promise<ApiResult<RegistrationBonus>> {
  const result = await requestOption({}, signal);
  if (!result.ok) return { ...result, message: LOAD_ERROR };
  const bonus = parseRegistrationBonus(result.data);
  if (!bonus) return { ok: false, message: LOAD_ERROR, status: 200 };
  return { ok: true, data: bonus };
}

/**
 * 保存注册赠送额度（额度单位的非负整数）。写的是一个绝对值，重复提交的结果相同。
 *
 * 失败分两种（见 lib/team.ts 的 readApiResult）：后端明确拒绝时 message 是它给的原因；
 * 结果不明（uncertain）时可能已经存上了，由调用方核对。
 */
export async function saveRegistrationBonus(
  quota: number
): Promise<ApiResult<null>> {
  // 调用方都先经过 parseBonusAmount；这里再拦一次，是因为后端不校验这个选项：
  // 它解析不了的值会被当成 0，超出 int64 的值会被当成 int64 的最大值。
  if (!Number.isSafeInteger(quota) || quota < 0)
    throw new RangeError('registration bonus must be a non-negative integer');
  const result = await requestOption({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: REGISTRATION_BONUS_OPTION,
      value: String(quota)
    })
  });
  return result.ok ? { ok: true, data: null } : result;
}
