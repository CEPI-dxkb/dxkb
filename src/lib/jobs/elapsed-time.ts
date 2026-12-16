/** The clock form ("H:MM:SS", hours unbounded) in which the job service may write a task's `elapsed_time`. */
export const elapsedClockPattern = /^\d+:[0-5]\d:[0-5]\d$/;

/**
 * A task's `elapsed_time` as seconds: the job service answers a number of seconds or the clock form,
 * and anything else (an empty string, a negative or non-finite number) is `undefined`. The Jobs list
 * and the job page (`AppService.queryTask`) both convert through here.
 */
export function elapsedTimeSeconds(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }
  if (typeof value !== "string" || !elapsedClockPattern.test(value)) {
    return undefined;
  }
  const [hours, minutes, seconds] = value.split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}
