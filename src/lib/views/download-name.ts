export interface DownloadNameInput {
  /** The collection's label or `exportFileName`: "Genomes", "domains and motifs". */
  label: string;
  /** Free text for what the collection is scoped to: a taxon name, `genome-511145.12`. */
  subject?: string;
  /** Applied facet filters, field → values. Untouched defaults must already be removed by the caller. */
  filters?: Readonly<Record<string, readonly string[]>>;
  keyword?: string;
  /** True when a free-form `rql` is applied. */
  customQuery?: boolean;
}

/** The raw base zod accepts is 200; the tile adds `-selected`. */
const maxBaseLength = 120;
const maxValuesPerField = 2;

/** Field-specific wording; any other value is used as the Data API gives it. */
const valueFormatters: Readonly<
  Partial<Record<string, (value: string) => string>>
> = {
  public: (value) =>
    value === "true" ? "public" : value === "false" ? "private" : value,
  taxon_id: (value) => `taxon-${value}`,
};

/**
 * Lower-case ASCII words joined by `-`: diacritics folded away, everything that
 * is not a letter or digit dropped, and a dot kept only between digits so
 * genome ids (`511145.12`) stay whole.
 */
export function slugPart(text: string): string {
  const folded = text.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
  return (folded.match(/[a-z0-9]+(?:(?<=[0-9])\.[0-9]+)*/g) ?? []).join("-");
}

function filterParts(
  filters: Readonly<Record<string, readonly string[]>>,
): string[] {
  return Object.keys(filters)
    .sort()
    .flatMap((field) => {
      const values = filters[field];
      if (values.length === 0) return [];
      const format = Object.hasOwn(valueFormatters, field)
        ? valueFormatters[field]
        : undefined;
      const shown = values
        .slice(0, maxValuesPerField)
        .map((value) =>
          slugPart(value === "" ? "empty" : format ? format(value) : value),
        )
        .filter((part) => part !== "");
      if (shown.length === 0) return [];
      if (values.length > maxValuesPerField) shown.push("more");
      return [shown.join("-")];
    });
}

/**
 * The name a table download is saved under, without the `-selected` suffix or
 * the extension: `<label>[_<subject>][_<filters>][_<keyword>][_query]`.
 * A part that would carry the base past `maxBaseLength` is skipped whole (never
 * cut in half), so a label of up to `maxBaseLength` characters always survives
 * and later, shorter parts still fit; a longer label is cut at `maxBaseLength`,
 * possibly mid-part.
 */
export function collectionDownloadFileNameBase(input: DownloadNameInput): string {
  const label = slugPart(input.label) || "download";
  const optional = [
    slugPart(input.subject ?? ""),
    ...filterParts(input.filters ?? {}),
    slugPart(input.keyword ?? ""),
    input.customQuery ? "query" : "",
  ].filter((part) => part !== "");
  const parts = [label];
  let length = label.length;
  for (const part of optional) {
    if (length + 1 + part.length > maxBaseLength) continue;
    parts.push(part);
    length += 1 + part.length;
  }
  return parts.join("_").slice(0, maxBaseLength);
}
