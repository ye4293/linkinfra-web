// Token counts for one log row, with cache usage read from wherever the backend put it.
//
// Each relay path records cache usage differently:
//   Claude native     usageDetails.cache_read_input_tokens, cache_creation_input_tokens,
//                     claude_cache_creation_5_m_tokens, claude_cache_creation_1_h_tokens
//   OpenAI Responses  usageDetails.cache_tokens, cache_write_tokens
//   Gemini native     usageDetails.cached_tokens
//   Chat completions  billingDetails.cached_tokens, cache_write_tokens, and logs.cached_tokens
//
// prompt_tokens differs too. Claude native records input_tokens, which leaves cache reads
// and writes out. Every other path records a prompt count that already contains them.
// uncachedInput and totalInput mean the same thing on every path.

export interface LogTokenCounts {
  prompt_tokens?: number;
  completion_tokens?: number;
  cached_tokens?: number;
}

export interface LogTokenBreakdown {
  /** prompt_tokens as recorded */
  prompt: number;
  /** completion_tokens as recorded */
  completion: number;
  cacheRead: number;
  cacheWrite: number;
  /** Input billed at the normal input price */
  uncachedInput: number;
  /** uncachedInput + cacheRead + cacheWrite */
  totalInput: number;
  /** Reasoning tokens, already counted in completion */
  reasoning: number;
}

type Counts = { [key: string]: unknown } | null | undefined;

const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

export function getLogTokenBreakdown(
  log: LogTokenCounts,
  usageDetails?: Counts,
  billingDetails?: {
    cached_tokens?: unknown;
    cache_write_tokens?: unknown;
  } | null
): LogTokenBreakdown {
  const usage = usageDetails || {};
  const billing = billingDetails || {};
  const prompt = count(log.prompt_tokens);
  const completion = count(log.completion_tokens);

  const claudeRead = count(usage.cache_read_input_tokens);
  // Billing uses the 5m/1h split when the upstream reports it, and the plain total otherwise.
  const claudeWrite =
    count(usage.claude_cache_creation_5_m_tokens) +
      count(usage.claude_cache_creation_1_h_tokens) ||
    count(usage.cache_creation_input_tokens);
  const cacheOutsidePrompt = claudeRead > 0 || claudeWrite > 0;

  const cacheRead =
    claudeRead ||
    count(usage.cache_tokens) ||
    count(usage.cached_tokens) ||
    count(billing.cached_tokens) ||
    count(log.cached_tokens);
  const cacheWrite =
    claudeWrite ||
    count(usage.cache_write_tokens) ||
    count(billing.cache_write_tokens);

  // The backend clamps at zero when an upstream reports more cached tokens than prompt tokens.
  const uncachedInput = cacheOutsidePrompt
    ? prompt
    : Math.max(0, prompt - cacheRead - cacheWrite);

  return {
    prompt,
    completion,
    cacheRead,
    cacheWrite,
    uncachedInput,
    totalInput: uncachedInput + cacheRead + cacheWrite,
    reasoning: count(usage.output_reasoning) || count(usage.reasoning_tokens)
  };
}

/**
 * Share of the input that was read from cache, as a percentage rounded down to one
 * decimal, so 100 only appears when the whole input came from cache.
 */
export function getCacheReadPercent(tokens: LogTokenBreakdown): number | null {
  if (tokens.cacheRead <= 0 || tokens.totalInput <= 0) return null;
  return Math.floor((tokens.cacheRead * 1000) / tokens.totalInput) / 10;
}
