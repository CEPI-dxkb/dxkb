export interface UserSearchHit {
  id: string;
  realm: string;
  firstName: string;
  lastName: string;
}

export interface UserSearchResponse {
  users: UserSearchHit[];
}

export const userSearchMinLength = 2;
export const userSearchMaxLength = 100;

const userSearchLimit = 25;
const regexMeta = /[.*+?^${}()|[\]\\]/g;

// A backend request URL, so the readable-URL encoders do not apply: the service answers 500 to an RQL value that still holds a bare `(` or `[`.
function strictEncode(text: string): string {
  return encodeURIComponent(text).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/** The RQL query string (no leading `?`) matching users whose id, first name or last name starts with `text`, or `null` when the trimmed text is too short to search. */
export function buildUserSearchQuery(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length < userSearchMinLength) return null;
  const value = strictEncode(`^${trimmed.replace(regexMeta, "\\$&")}`);
  return `or(eq(id,re:${value}),eq(first_name,re:${value}),eq(last_name,re:${value}))&select(id,first_name,last_name,source)&limit(${String(userSearchLimit)})`;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function nameOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** `null` when the body is not a list of rows that each carry an `id` and a `realm`: a hit without them would name the wrong `id@realm` to share with. */
export function parseUserSearchRows(rows: unknown): UserSearchHit[] | null {
  if (!Array.isArray(rows)) return null;
  const hits: UserSearchHit[] = [];
  for (const row of rows as unknown[]) {
    if (typeof row !== "object" || row === null) return null;
    const record = row as Record<string, unknown>;
    const id = nonEmptyString(record.id);
    const realm = nonEmptyString(record.realm);
    if (id === null || realm === null) return null;
    hits.push({
      id,
      realm,
      firstName: nameOf(record.first_name),
      lastName: nameOf(record.last_name),
    });
  }
  return hits;
}
