export function isFeatureId(value: string): boolean {
  return value.length > 0 && value.length <= 1_000;
}

export function isPatricFeatureId(value: string): boolean {
  return /^fig\|.+/.test(value);
}
