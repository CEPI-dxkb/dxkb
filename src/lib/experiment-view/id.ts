export const maxExperimentIdLength = 1_000;
export const experimentIdPattern = /^(?=.*[1-9])\d+$/;

export function isExperimentId(value: string): boolean {
  return (
    value.length <= maxExperimentIdLength && experimentIdPattern.test(value)
  );
}
