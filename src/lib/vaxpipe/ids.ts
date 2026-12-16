/**
 * GoWe submission and task ids (`sub_<uuid>`, `task_<hex>`) as routes take them from the URL. They
 * go into a backend path, so anything outside this set is refused, as is a segment of only dots,
 * which the URL parser resolves (`/submissions/../x`) into a path the route never meant to call.
 */
const idPattern = /^[A-Za-z0-9_.-]{1,128}$/;
const onlyDots = /^\.+$/;

export function isValidSubmissionId(value: unknown): value is string {
  return typeof value === "string" && idPattern.test(value) && !onlyDots.test(value);
}

export const isValidTaskId = isValidSubmissionId;
