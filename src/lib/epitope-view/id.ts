export function isEpitopeId(value: string): boolean {
  return value.length > 0 && value.length <= 1_000;
}
