import type { TokenProviderRouting, TokenSource } from '@/lib/types/token';

// Provider routing of an API key: which upstream providers it uses, in what
// order, and which ones it never uses. The backend validates on save; these
// helpers keep the form state in a shape it accepts.

export const EMPTY_PROVIDER_ROUTING: TokenProviderRouting = {
  order: [],
  only: false,
  ignore: []
};

function selectorName(item: unknown): string {
  if (typeof item === 'string') return item.trim().toLowerCase();
  if (!item || typeof item !== 'object') return '';
  const value = item as Record<string, unknown>;
  if (typeof value.provider_group !== 'string' || !value.provider_group)
    return '';
  if (value.source === undefined) return 'G:' + value.provider_group;
  if (typeof value.source !== 'string' || !value.source) return '';
  return 'S:' + value.provider_group + '/' + value.source;
}

export function writeProviderRouting(value: TokenProviderRouting) {
  const encode = (name: string) => {
    if (name.startsWith('G:')) return { provider_group: name.slice(2) };
    if (name.startsWith('S:')) {
      const [provider_group, source] = name.slice(2).split('/');
      return { provider_group, source };
    }
    return name;
  };
  return {
    order: value.order.map(encode),
    only: value.only,
    ignore: value.ignore.map(encode)
  };
}

function names(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  value.forEach((item) => {
    const name = selectorName(item);
    if (!name || seen.has(name)) return;
    seen.add(name);
    result.push(name);
  });
  return result;
}

/** Reads the routing from an API response. Missing or malformed fields become empty. */
export function readProviderRouting(value: unknown): TokenProviderRouting {
  if (!value || typeof value !== 'object') return EMPTY_PROVIDER_ROUTING;
  const raw = value as Record<string, unknown>;
  const order = names(raw.order);
  const ignore = names(raw.ignore).filter((name) => order.indexOf(name) < 0);
  return { order, only: raw.only === true && order.length > 0, ignore };
}

export function isProviderRoutingEmpty(routing: TokenProviderRouting): boolean {
  return (
    routing.order.length === 0 && !routing.only && routing.ignore.length === 0
  );
}

/** Whether requests with this key may use the provider. Ignore wins over everything else. */
export function providerAllowed(
  routing: TokenProviderRouting,
  name: string
): boolean {
  if (routing.ignore.indexOf(name) >= 0) return false;
  return !routing.only || routing.order.indexOf(name) >= 0;
}

/** Appends a provider to the selection. A provider cannot be selected and ignored at once. */
export function selectProvider(
  routing: TokenProviderRouting,
  name: string
): TokenProviderRouting {
  if (routing.order.indexOf(name) >= 0) return routing;
  // Choosing a child narrows a whole-provider selection. Choosing the parent
  // includes its children, so remove their redundant entries.
  const order = routing.order.filter((selected) => {
    if (name.startsWith('S:'))
      return selected !== 'G:' + name.slice(2).split('/')[0];
    if (name.startsWith('G:'))
      return !selected.startsWith('S:' + name.slice(2) + '/');
    return true;
  });
  return {
    order: order.concat(name),
    only:
      routing.only ||
      (routing.order.length === 0 &&
        (name.startsWith('S:') || name.startsWith('G:'))),
    ignore: routing.ignore.filter((item) => item !== name)
  };
}

/** Removes a provider from the selection. "Only selected" needs a selection, so it turns off with the last one. */
export function deselectProvider(
  routing: TokenProviderRouting,
  name: string
): TokenProviderRouting {
  const order = routing.order.filter((item) => item !== name);
  return {
    order,
    only: routing.only && order.length > 0,
    ignore: routing.ignore
  };
}

/** Replaces the selection order, e.g. after a drag. */
export function reorderProviders(
  routing: TokenProviderRouting,
  order: string[]
): TokenProviderRouting {
  return { order, only: routing.only, ignore: routing.ignore };
}

/** Turns "only selected providers" on or off. It stays off while nothing is selected. */
export function setOnlySelected(
  routing: TokenProviderRouting,
  only: boolean
): TokenProviderRouting {
  return {
    order: routing.order,
    only: only && routing.order.length > 0,
    ignore: routing.ignore
  };
}

/** Adds a provider to the ignore list, or removes it if it is already there. */
export function toggleIgnoredProvider(
  routing: TokenProviderRouting,
  name: string
): TokenProviderRouting {
  if (routing.ignore.indexOf(name) >= 0) {
    return {
      order: routing.order,
      only: routing.only,
      ignore: routing.ignore.filter((item) => item !== name)
    };
  }
  const withoutSelection = deselectProvider(routing, name);
  return {
    order: withoutSelection.order,
    only: withoutSelection.only,
    ignore: routing.ignore.concat(name).sort()
  };
}

function selectorsFor(source: TokenSource) {
  const names = [source.name];
  if (source.provider_group) names.push('G:' + source.provider_group);
  if (source.provider_group && source.source)
    names.push('S:' + source.provider_group + '/' + source.source);
  return names;
}

const providerBrands = new Map([
  ['openai', 'OpenAI'],
  ['azure', 'Azure'],
  ['aws', 'AWS'],
  ['anthropic', 'Anthropic'],
  ['claude', 'Claude'],
  ['google', 'Google'],
  ['xai', 'xAI']
]);

function providerLabel(row: TokenSource, group?: string) {
  const provider = group || row.name;
  return (
    providerBrands.get(provider) ??
    (provider === row.name ? row.display_name : provider)
  );
}

/** Group and child choices, with the account's models aggregated at each level. */
export function providerChoices(
  rows: TokenSource[],
  routing: TokenProviderRouting
): TokenSource[] {
  const choices = new Map<string, TokenSource>();
  const models = new Map<string, Set<string>>();
  const saved = new Set([...routing.order, ...routing.ignore]);
  for (const row of rows) {
    const group = row.provider_group;
    const groupLabel = providerLabel(row, group);
    for (const name of selectorsFor(row)) {
      if (group && name === row.name && !saved.has(name)) continue;
      if (!choices.has(name)) {
        const label = name.startsWith('S:')
          ? groupLabel + ' / ' + row.source
          : name.startsWith('G:')
          ? groupLabel
          : providerLabel(row);
        choices.set(name, {
          name,
          display_name: label,
          provider_group: group,
          models: []
        });
        models.set(name, new Set());
      }
      for (const model of row.models) models.get(name)!.add(model);
    }
  }
  return Array.from(choices.values(), (choice) => ({
    ...choice,
    models: Array.from(models.get(choice.name)!).sort()
  }));
}

/** Providers named in the routing that the account cannot use right now. */
export function unknownProviders(
  sources: TokenSource[],
  routing: TokenProviderRouting
): string[] {
  const known = new Set(sources.flatMap(selectorsFor));
  return routing.order
    .concat(routing.ignore)
    .filter((name) => !known.has(name))
    .sort();
}

/** Providers that can still serve requests under this routing. */
export function usableSources(
  sources: TokenSource[],
  routing: TokenProviderRouting
): TokenSource[] {
  return sources.filter((source) => {
    const selectors = selectorsFor(source);
    return (
      !routing.ignore.some((name) => selectors.includes(name)) &&
      (!routing.only || routing.order.some((name) => selectors.includes(name)))
    );
  });
}

/** Models that no allowed provider serves. Shown as a warning before saving. */
export function unavailableModels(
  sources: TokenSource[],
  routing: TokenProviderRouting
): string[] {
  const available: Record<string, boolean> = {};
  usableSources(sources, routing).forEach((source) => {
    source.models.forEach((model) => {
      available[model] = true;
    });
  });
  const missing: Record<string, boolean> = {};
  sources.forEach((source) => {
    source.models.forEach((model) => {
      if (!available[model]) missing[model] = true;
    });
  });
  return Object.keys(missing).sort();
}

export interface SourceGroup {
  key: string;
  label: string;
  children: TokenSource[];
  effective_discount?: TokenSource['effective_discount'];
}

function mergeDiscount(
  a: TokenSource['effective_discount'],
  b: TokenSource['effective_discount']
) {
  if (
    !b ||
    !Number.isFinite(b.min) ||
    !Number.isFinite(b.max) ||
    b.min < 0 ||
    b.max < b.min
  )
    return a;
  return a ? { min: Math.min(a.min, b.min), max: Math.max(a.max, b.max) } : b;
}

export function groupSources(rows: TokenSource[]): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  const children = new Map<string, TokenSource>();
  for (const row of rows) {
    const group = row.provider_group;
    const key = group ? 'G:' + group : row.name;
    let item = groups.get(key);
    if (!item) {
      item = { key, label: providerLabel(row, group), children: [] };
      groups.set(key, item);
    }
    item.effective_discount = mergeDiscount(
      item.effective_discount,
      row.effective_discount
    );
    if (!group || !row.source) continue;
    const name = 'S:' + group + '/' + row.source;
    let child = children.get(name);
    if (!child) {
      child = { ...row, name, display_name: row.source };
      item.children.push(child);
      children.set(name, child);
    }
    child.effective_discount = mergeDiscount(
      child.effective_discount,
      row.effective_discount
    );
  }
  return Array.from(groups.values());
}

/** Replace a whole-group rule in place when the user unchecks one child. */
function editNames(
  names: string[],
  group: SourceGroup,
  keys: string[],
  on: boolean
) {
  const children = group.children.map((item) => item.name);
  const whole = keys.includes(group.key);
  if (!whole && on && names.includes(group.key)) return names;
  let next = names;
  if (whole) {
    if (on && names.includes(group.key)) return names;
    const first = names.findIndex(
      (name) => name === group.key || children.includes(name)
    );
    next = names.filter(
      (name) => name !== group.key && !children.includes(name)
    );
    if (on) next.splice(first < 0 ? next.length : first, 0, group.key);
    return next;
  }
  if (!on && names.includes(group.key)) {
    next = names.flatMap((name) => (name === group.key ? children : [name]));
  }
  return on
    ? next.concat(keys.filter((key) => !next.includes(key)))
    : next.filter((key) => !keys.includes(key));
}

export function editSourceSelection(
  value: TokenProviderRouting,
  mode: 'order' | 'ignore',
  group: SourceGroup,
  keys: string[],
  on: boolean
): TokenProviderRouting {
  const other = mode === 'order' ? 'ignore' : 'order';
  const next = { ...value, [mode]: editNames(value[mode], group, keys, on) };
  if (on) {
    // An exclusion overrides a selected parent without removing its future sources.
    next[other] =
      mode === 'ignore' && !keys.includes(group.key)
        ? next[other].filter((key) => !keys.includes(key))
        : editNames(next[other], group, keys, false);
  }
  next.only =
    next.order.length > 0 &&
    (value.only || (mode === 'order' && value.order.length === 0));
  return next;
}

export function sourceChecked(
  value: TokenProviderRouting,
  mode: 'order' | 'ignore',
  group: SourceGroup,
  key: string
) {
  const matches = (names: string[]) =>
    names.includes(group.key) || names.includes(key);
  return matches(value[mode]) && (mode === 'ignore' || !matches(value.ignore));
}
