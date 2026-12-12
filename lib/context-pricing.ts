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
