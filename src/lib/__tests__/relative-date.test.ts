import { formatRelativeDate } from "@/lib/relative-date";

const now = Date.UTC(2026, 11, 10, 12, 0);
const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

describe("formatRelativeDate", () => {
  it.each([
    [30_000, "Just now"],
    [45 * minute, "45 minutes ago"],
    [3 * hour, "3 hours ago"],
    [day, "Yesterday"],
    [3 * day, "3 days ago"],
    [14 * day, "2 weeks ago"],
    [40 * day, "Last month"],
    [400 * day, "Last year"],
    [-5 * minute, "Just now"],
  ])("%d ms before now reads %s", (ago, text) => {
    expect(formatRelativeDate(now - ago, now)).toBe(text);
  });

  // A count that rounds up to a whole next unit is said in that unit, never "60 minutes ago".
  it.each([
    [59.4 * minute, "59 minutes ago"],
    [59.6 * minute, "1 hour ago"],
    [23.4 * hour, "23 hours ago"],
    [23.6 * hour, "Yesterday"],
    [6.4 * day, "6 days ago"],
    [6.6 * day, "Last week"],
    [29 * day, "4 weeks ago"],
    [340 * day, "11 months ago"],
    [350 * day, "Last year"],
  ])("promotes at the unit boundary: %d ms reads %s", (ago, text) => {
    expect(formatRelativeDate(now - ago, now)).toBe(text);
  });
});
