export function isSerologySampleId(value: string): boolean {
  return value.length > 0 && value.length <= 1_000;
}

export function formatSerologyDate(
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value);
  if (!match) return value;
  const [, year, month, day] = match;
  if (!month) return year;
  if (!day) return `${year}-${month}`;
  return `${year}-${month}-${day}`;
}
