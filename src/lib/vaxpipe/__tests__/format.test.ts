import { capLogTail, formatRunDuration, runElapsedSeconds } from "../format";

describe("formatRunDuration", () => {
  it.each([
    [0, "0s"],
    [5, "5s"],
    [59.9, "1m"],
    [65, "1m 5s"],
    [120, "2m"],
    [3600, "1h"],
    [3700, "1h 1m"],
    [90000, "1d 1h"],
  ])("formats %s seconds as %s, as the Jobs page does", (seconds, expected) => {
    expect(formatRunDuration(seconds)).toBe(expected);
  });

  it.each([null, undefined, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "shows a dash for %s",
    (seconds) => {
      expect(formatRunDuration(seconds)).toBe("—");
    },
  );
});

describe("runElapsedSeconds", () => {
  const createdAt = "2026-12-01T10:00:00Z";
  const createdMs = Date.parse(createdAt);

  it("counts an active run from its creation time to now", () => {
    expect(
      runElapsedSeconds(
        { state: "RUNNING", createdAt, completedAt: null, wallSeconds: 5 },
        createdMs + 90_000,
      ),
    ).toBe(90);
  });

  it("falls back to wall time for an active run without a creation time", () => {
    expect(
      runElapsedSeconds(
        { state: "PENDING", createdAt: null, completedAt: null, wallSeconds: 12 },
        createdMs,
      ),
    ).toBe(12);
  });

  it("clamps a creation time in the future to zero", () => {
    expect(
      runElapsedSeconds(
        { state: "RUNNING", createdAt, completedAt: null, wallSeconds: null },
        createdMs - 5_000,
      ),
    ).toBe(0);
  });

  it("prefers wall time for a finished run", () => {
    expect(
      runElapsedSeconds(
        {
          state: "COMPLETED",
          createdAt,
          completedAt: "2026-12-01T11:00:00Z",
          wallSeconds: 3000,
        },
        createdMs + 10_000_000,
      ),
    ).toBe(3000);
  });

  it("derives a finished run's time from its timestamps without wall time", () => {
    expect(
      runElapsedSeconds(
        {
          state: "failed",
          createdAt,
          completedAt: "2026-12-01T11:00:00Z",
          wallSeconds: null,
        },
        createdMs + 10_000_000,
      ),
    ).toBe(3600);
  });

  it("returns null when nothing is known", () => {
    expect(
      runElapsedSeconds(
        { state: "CANCELLED", createdAt, completedAt: null, wallSeconds: null },
        createdMs,
      ),
    ).toBeNull();
    expect(
      runElapsedSeconds(
        { state: "RUNNING", createdAt: "garbage", completedAt: null, wallSeconds: null },
        createdMs,
      ),
    ).toBeNull();
  });

  it("treats an unknown state as active", () => {
    expect(
      runElapsedSeconds(
        { state: "UNKNOWN", createdAt, completedAt: null, wallSeconds: null },
        createdMs + 2_000,
      ),
    ).toBe(2);
  });
});

describe("capLogTail", () => {
  it("keeps short text whole", () => {
    expect(capLogTail("abc", 3)).toEqual({ text: "abc", truncated: false });
  });

  it("keeps the tail of long text", () => {
    expect(capLogTail("line1\nline2\nline3", 5)).toEqual({
      text: "line3",
      truncated: true,
    });
  });

  it("keeps nothing for a zero cap", () => {
    expect(capLogTail("abc", 0)).toEqual({ text: "", truncated: true });
    expect(capLogTail("", 0)).toEqual({ text: "", truncated: false });
  });

  it("treats a NaN or negative cap as zero and an infinite cap as none", () => {
    expect(capLogTail("abc", Number.NaN)).toEqual({ text: "", truncated: true });
    expect(capLogTail("abc", -2)).toEqual({ text: "", truncated: true });
    expect(capLogTail("abc", Number.POSITIVE_INFINITY)).toEqual({
      text: "abc",
      truncated: false,
    });
  });
});
