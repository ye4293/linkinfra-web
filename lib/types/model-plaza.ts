export interface GroupPrice {
  group_key: string;
  display_name: string;
  group_discount: number;
  combined_discount: number;
  final_input_price: number;
  final_output_price: number;
  final_fixed_price: number;
  final_duration_price_per_minute?: number;
}

export interface ModelPlazaItem {
  source_key?: string;
  channel_id?: number;
  model_discount?: number;
  model_name: string;
  provider: string;
  price_type: 'ratio' | 'fixed' | 'duration';
  base_duration_price_per_minute?: number;
  context_pricing?: {
    tiers: { after: number; input: number; output: number }[] | null;
    read: number;
    write?: number;
    write_1h?: number;
    write_12h?: number;
  };
  base_input_price: number;
  base_output_price: number;
  base_fixed_price: number;
  channel_discount: number;
  group_prices: GroupPrice[];
}

export interface GroupConfigItem {
  id: number;
  group_key: string;
  display_name: string;
  discount: number;
  sort_order: number;
  description: string;
  /** Referral commission multiplier (0-1). */
  commission_rate: number;
  /** Cumulative real top-up quota required to reach this group. */
  upgrade_threshold: number;
  /**
   * How many team member accounts a user in this group can create (0 = none).
   * Absent when the backend does not support team seats yet: an older version,
   * or a new one whose database migration has not run.
   */
  sub_user_seats?: number;
}

export interface ProviderInfo {
  name: string;
  count: number;
}

export interface ModelPlazaResponse {
  models: ModelPlazaItem[];
  groups: GroupConfigItem[];
  providers: ProviderInfo[];
  total: number;
  page: number;
  page_size: number;
}
