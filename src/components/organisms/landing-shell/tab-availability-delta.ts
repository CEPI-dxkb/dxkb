export interface TabAvailabilityDelta {
  enabled: boolean;
  disabledReason?: string;
}

export type TabAvailabilityMap<Key extends string = string> = Partial<
  Record<Key, TabAvailabilityDelta>
>;

export interface TabAvailabilityItem<Key extends string = string> {
  key: Key;
  enabled?: boolean;
  disabledReason?: string;
}

/**
 * Computes the minimal availability delta between an initial tab rail and its
 * resolved state so only changed `enabled` / `disabledReason` entries cross the
 * RSC boundary (never re-serializing tab labels or Lucide `<svg>` icons).
 */
export function diffTabAvailability<Key extends string>(
  initial: readonly TabAvailabilityItem<Key>[],
  updated: readonly TabAvailabilityItem<Key>[],
): TabAvailabilityMap<Key> {
  const initialByKey = new Map(initial.map((item) => [item.key, item]));
  const delta: TabAvailabilityMap<Key> = {};
  for (const next of updated) {
    const prev = initialByKey.get(next.key);
    if (
      !prev ||
      prev.enabled !== next.enabled ||
      prev.disabledReason !== next.disabledReason
    ) {
      delta[next.key] = {
        enabled: next.enabled !== false,
        ...(next.disabledReason !== undefined
          ? { disabledReason: next.disabledReason }
          : {}),
      };
    }
  }
  return delta;
}

/**
 * Applies a streamed availability delta map onto the initial tab rail items on
 * the client, preserving each item's label, icon, and guide URL.
 */
export function applyTabAvailabilityDelta<T extends TabAvailabilityItem>(
  items: readonly T[],
  delta: TabAvailabilityMap,
): readonly T[] {
  if (Object.keys(delta).length === 0) return items;
  return items.map((item) => {
    const patch = delta[item.key];
    if (!patch) return item;
    return {
      ...item,
      enabled: patch.enabled,
      disabledReason: patch.disabledReason,
    };
  });
}
