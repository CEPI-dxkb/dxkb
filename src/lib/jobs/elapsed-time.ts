/** The clock form ("H:MM:SS", hours unbounded) in which the job service may write a task's `elapsed_time`. */
export const elapsedClockPattern = /^\d+:[0-5]\d:[0-5]\d$/;

/**
 * A task's `elapsed_time` as seconds. The job service answers either a number of seconds or the clock form; an
 * empty string, a negative or non-finite number, or any other value is no elapsed time (`undefined`). The Jobs
 * list (`parseJobsResponse`) and the job page (`AppService.queryTask`) both convert through here.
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
