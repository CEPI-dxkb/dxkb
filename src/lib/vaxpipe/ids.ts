/**
 * GoWe submission and task ids (`sub_<uuid>`, `task_<hex>`) as the routes take
 * them from the URL. They are put into a backend path, so anything outside
 * this set is refused before a call is made; a segment of only dots is refused
 * too, because `/submissions/../x` is resolved by the URL parser into a path
 * the route never meant to call.
 */
const idPattern = /^[A-Za-z0-9_.-]{1,128}$/;
const onlyDots = /^\.+$/;

export function isValidSubmissionId(value: unknown): value is string {
  return typeof value === "string" && idPattern.test(value) && !onlyDots.test(value);
}

export const isValidTaskId = isValidSubmissionId;
