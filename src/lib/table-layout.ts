import * as z from "@/lib/zod-mini";

/** A user's changes to one table's layout; only differences from defaults are kept, so new columns keep default visibility and stale ids are ignored. */
export interface TableLayout {
  visibility?: Record<string, boolean>;
  order?: string[];
  widths?: Record<string, number>;
  facets?: Record<string, boolean>;
}

// Each field validates on its own, so one malformed field cannot cost the user the others.
const tableLayoutSchema = z.object({
  visibility: z.catch(z.optional(z.record(z.string(), z.boolean())), undefined),
  order: z.catch(
    z.optional(z.array(z.string()).check(z.maxLength(500))),
    undefined,
  ),
  widths: z.catch(
    z.optional(
      z.record(z.string(), z.int().check(z.minimum(20), z.maximum(4000))),
    ),
    undefined,
  ),
  facets: z.catch(z.optional(z.record(z.string(), z.boolean())), undefined),
});

const emptyTableLayout: TableLayout = {};

export function tableLayoutStorageKey(tableKey: string): string {
  return `dxkb-table-layout:v1:${tableKey}`;
}

export function parseTableLayout(raw: string | null): TableLayout {
  if (raw === null) return emptyTableLayout;
  try {
    const result = tableLayoutSchema.safeParse(JSON.parse(raw));
    if (!result.success) return emptyTableLayout;
    const { visibility, order, widths, facets } = result.data;
    return {
      ...(visibility && { visibility }),
      ...(order && { order }),
      ...(widths && { widths }),
      ...(facets && { facets }),
    };
  } catch {
    return emptyTableLayout;
  }
}

const knownLayoutKeys: ReadonlySet<string> = new Set(
  Object.keys(tableLayoutSchema.shape),
);

/** Stored top-level fields this build has no schema for, kept verbatim so a write does not erase a later build's fields. */
function unknownLayoutFields(raw: string | null): Record<string, unknown> {
  if (raw === null) return {};
  try {
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== "object" || stored === null || Array.isArray(stored)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(stored).filter(([key]) => !knownLayoutKeys.has(key)),
    );
  } catch {
    return {};
  }
}

/** The string to store after applying `patch` to `raw`, or null when nothing is left; undefined removes a field and unknown fields carry through. */
export function mergeTableLayout(
  raw: string | null,
  patch: Partial<TableLayout>,
): string | null {
  const merged: Record<string, unknown> = {
    ...unknownLayoutFields(raw),
    ...parseTableLayout(raw),
    ...patch,
  };
  const compact = Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined),
  );
  return Object.keys(compact).length > 0 ? JSON.stringify(compact) : null;
}

export function applyBooleanOverrides(
  defaults: Readonly<Record<string, boolean>>,
  overrides: Readonly<Record<string, boolean>> | undefined,
): Record<string, boolean> {
  const result = { ...defaults };
  for (const [id, value] of Object.entries(overrides ?? {})) {
    if (Object.hasOwn(defaults, id)) result[id] = value;
  }
  return result;
}

export function diffBooleanOverrides(
  defaults: Readonly<Record<string, boolean>>,
  next: Readonly<Record<string, boolean>>,
): Record<string, boolean> | undefined {
  const diff = Object.fromEntries(
    Object.entries(next).filter(
      ([id, value]) => Object.hasOwn(defaults, id) && defaults[id] !== value,
    ),
  );
  return Object.keys(diff).length > 0 ? diff : undefined;
}

/**
 * Which facets are favorites, by field. Nothing is a favorite until the user
 * stars it, so `defaults` is all false and `saved` alone decides; `defaults` is
 * what a toggle is diffed against, so only the stars are stored.
 */
export function resolveFavoriteFacets(
  facets: readonly { field: string }[],
  saved: TableLayout["facets"],
): { defaults: Record<string, boolean>; favorites: Record<string, boolean> } {
  const defaults = Object.fromEntries(
    facets.map((facet) => [facet.field, false]),
  );
  return { defaults, favorites: applyBooleanOverrides(defaults, saved) };
}

/** Saved order with stale ids dropped, repeated ids kept at their first place (duplicates would break drag controls), and new columns appended. */
export function applyColumnOrder(
  defaultOrder: readonly string[],
  saved: readonly string[] | undefined,
): string[] {
  if (!saved) return [...defaultOrder];
  const known = new Set(defaultOrder);
  const keptIds = new Set(saved.filter((id) => known.has(id)));
  return [...keptIds, ...defaultOrder.filter((id) => !keptIds.has(id))];
}

export function sameOrder(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length && left.every((id, index) => right[index] === id)
  );
}

/**
 * The `TableLayout` patch a Columns menu change stores: a visibility change, over the visibility
 * shown now, as its differences from the defaults; an order, unless it is the default one. Each is
 * `undefined` (cleared) when back at the defaults, and a key the change leaves alone is left out,
 * so the stored value stays.
 */
export function columnLayoutPatch(
  defaults: {
    visibility: Readonly<Record<string, boolean>>;
    order: readonly string[];
  },
  currentVisibility: Readonly<Record<string, boolean>>,
  change: { visibility?: Record<string, boolean>; order?: string[] },
): Pick<TableLayout, "visibility" | "order"> {
  return {
    ...(change.visibility && {
      visibility: diffBooleanOverrides(defaults.visibility, {
        ...currentVisibility,
        ...change.visibility,
      }),
    }),
    ...(change.order && {
      order: sameOrder(change.order, defaults.order) ? undefined : change.order,
    }),
  };
}
