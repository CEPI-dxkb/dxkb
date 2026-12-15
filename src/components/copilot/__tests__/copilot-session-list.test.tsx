import { formatRelativeTime } from "../copilot-session-list";

describe("formatRelativeTime", () => {
  const now = new Date("2026-09-15T12:00:00.000Z").getTime();

  it.each([
    [10_000, "just now"],
    [60_000, "1 minute ago"],
    [5 * 60_000, "5 minutes ago"],
    [2 * 3_600_000, "2 hours ago"],
    [24 * 3_600_000, "yesterday"],
    [4 * 86_400_000, "4 days ago"],
    [60 * 86_400_000, "2 months ago"],
    [730 * 86_400_000, "2 years ago"],
  ])("formats %d ms ago as %s", (deltaMs, expected) => {
    expect(formatRelativeTime(new Date(now - deltaMs), now)).toBe(expected);
  });

  it("handles future timestamps", () => {
    expect(formatRelativeTime(new Date(now + 10_000), now)).toBe("in a moment");
    expect(formatRelativeTime(new Date(now + 10 * 60_000), now)).toBe(
      "in 10 minutes",
    );
  });
});
