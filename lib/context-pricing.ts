export type Tier = { after: number; input: number; output: number };
export type ModelContext = { tiers: Tier[] | null; write_12h_ratio?: number };
export type ContextModel = {
  model_name: string;
  input_price: number;
  output_price: number;
  cache_ratio: number;
  create_cache_ratio: number;
  effective_cache_write_ratio?: number;
  context_pricing?: ModelContext;
};

export function contextPayload(
  model: ContextModel,
  tiers: Tier[],
  longPrice: string
) {
  if (
    tiers.some(
      (tier, i) =>
        !Number.isInteger(tier.after) ||
        tier.after <= (tiers[i - 1]?.after ?? 0) ||
        tier.after > 2147483647 ||
        ![tier.input, tier.output].every((v) => v > 0 && v <= 1000)
    )
  )
    return null;
  const ratio =
    longPrice.trim() === '' ? undefined : Number(longPrice) / model.input_price;
  if (
    ratio !== undefined &&
    (!Number.isFinite(ratio) || ratio < 0 || ratio > 1000)
  )
    return null;
  const base = {
    model_name: model.model_name,
    previous: model.context_pricing ?? null
  };
  if (!tiers.length && ratio === undefined) return { ...base, remove: true };
  return { ...base, pricing: { tiers, write_12h_ratio: ratio } };
}

// Use exact IDs so aliases and unrelated models do not inherit provider rates.
export function nextTier(name: string, tiers: Tier[]): Tier {
  const last = tiers[tiers.length - 1]?.after ?? 0;
  const defaults: Record<string, Tier[]> = {
    'claude-haiku-5-5': [{ after: 100000, input: 5, output: 5 }],
    'qwen3.7-flash': [
      { after: 32000, input: 10 / 3, output: 40 / 13 },
      { after: 256000, input: 20 / 3, output: 80 / 13 }
    ],
    'qwen3.7-plus': [{ after: 256000, input: 3, output: 3 }],
    'qwen3.7-plus-2026-05-26': [{ after: 256000, input: 3, output: 3 }]
  };
  const official = Object.hasOwn(defaults, name)
    ? defaults[name].find((t) => t.after > last)
    : undefined;
  if (official) return official;
  if (/^(claude-|qwen)/i.test(name))
    return { after: last * 2 || 100000, input: 1, output: 1 };
  return {
    after: last * 2 || (name.startsWith('gemini') ? 200000 : 272000),
    input: 2,
    output: 1.5
  };
}
