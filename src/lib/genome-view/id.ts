export const genomeIdPattern = /^\d+\.\d+$/;

export function isGenomeId(value: string): boolean {
  return genomeIdPattern.test(value);
}
