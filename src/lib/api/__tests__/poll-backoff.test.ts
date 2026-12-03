import type { QueryState } from "@tanstack/react-query";

import {
  errorBackoffPollInterval,
  failedPollsInARow,
  firstErrorPollIntervalMs,
  maxErrorPollIntervalMs,
} from "@/lib/api/poll-backoff";

function makeQuery(status: QueryState["status"], errorUpdateCount = 0) {
  return { state: { status, errorUpdateCount } };
}

describe("errorBackoffPollInterval", () => {
  it("defers to the normal interval while the query is pending or succeeding", () => {
    expect(errorBackoffPollInterval(makeQuery("pending"))).toBeUndefined();
    expect(errorBackoffPollInterval(makeQuery("success"))).toBeUndefined();
  });

  it("starts at 30 s and doubles with each failed poll in a row, capped at 5 min", () => {
    const query = makeQuery("error");
    const intervals = [1, 2, 3, 4, 5, 6, 50].map((failedPolls) => {
      query.state.errorUpdateCount = failedPolls;
      return errorBackoffPollInterval(query);
    });

    expect(intervals).toEqual([
      firstErrorPollIntervalMs,
      60_000,
      120_000,
      240_000,
      maxErrorPollIntervalMs,
      maxErrorPollIntervalMs,
      maxErrorPollIntervalMs,
    ]);
  });

  it("restarts the back-off after a successful poll", () => {
    const query = makeQuery("error", 4);
    expect(errorBackoffPollInterval(query)).toBe(240_000);

    query.state = { status: "success", errorUpdateCount: 4 };
    expect(errorBackoffPollInterval(query)).toBeUndefined();

    query.state = { status: "error", errorUpdateCount: 5 };
    expect(errorBackoffPollInterval(query)).toBe(firstErrorPollIntervalMs);
  });

  it("tracks each query separately", () => {
    const recovered = makeQuery("success", 3);
    errorBackoffPollInterval(recovered);
    recovered.state = { status: "error", errorUpdateCount: 4 };

    expect(errorBackoffPollInterval(recovered)).toBe(firstErrorPollIntervalMs);
    expect(errorBackoffPollInterval(makeQuery("error", 4))).toBe(240_000);
  });
});

describe("failedPollsInARow", () => {
  it("is 0 while the query is pending or succeeding", () => {
    expect(failedPollsInARow(makeQuery("pending"))).toBe(0);
    expect(failedPollsInARow(makeQuery("success", 3))).toBe(0);
  });

  it("counts failed polls since the last success, not since the query began", () => {
    const query = makeQuery("success", 3);
    failedPollsInARow(query);

    query.state = { status: "error", errorUpdateCount: 4 };
    expect(failedPollsInARow(query)).toBe(1);
    query.state = { status: "error", errorUpdateCount: 6 };
    expect(failedPollsInARow(query)).toBe(3);
  });

  it("counts from the first error of a query that never succeeded", () => {
    expect(failedPollsInARow(makeQuery("error", 2))).toBe(2);
  });

  it("restarts after a success and tracks each query separately", () => {
    const query = makeQuery("error", 5);
    expect(failedPollsInARow(query)).toBe(5);

    query.state = { status: "success", errorUpdateCount: 5 };
    expect(failedPollsInARow(query)).toBe(0);
    query.state = { status: "error", errorUpdateCount: 6 };
    expect(failedPollsInARow(query)).toBe(1);

    expect(failedPollsInARow(makeQuery("error", 6))).toBe(6);
  });
});
