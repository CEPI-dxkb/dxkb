import {
  activeJobStatuses,
  jobStatusGroups,
  jobStatuses,
  mergeSortedLists,
  rawStatusesFor,
  readCapFor,
  readCapRefusal,
  terminalJobStatuses,
} from "../status-groups";

const byNumber = (a: number, b: number) => a - b;

describe("terminalJobStatuses", () => {
  it("is every known status that is not queued or running", () => {
    expect(terminalJobStatuses).toEqual([
      "completed",
      "failed",
      "cancelled",
      "error",
      "deleted",
    ]);
  });

  it("splits the known statuses with the active ones, none twice", () => {
    expect([...activeJobStatuses, ...terminalJobStatuses].toSorted()).toEqual(
      [...jobStatuses].toSorted(),
    );
  });
});

describe("rawStatusesFor", () => {
  it("expands each group to the backend statuses it stands for, in the groups' canonical order", () => {
    expect(rawStatusesFor(["failed", "queued"])).toEqual([
      "queued",
      "pending",
      "init",
      "failed",
      "error",
    ]);
    expect(rawStatusesFor(["running"])).toEqual(["running", "in-progress"]);
    expect(rawStatusesFor(["completed"])).toEqual(["completed"]);
  });

  it("is empty for no group and lists a repeated group once", () => {
    expect(rawStatusesFor([])).toEqual([]);
    expect(rawStatusesFor(["failed", "failed"])).toEqual(["failed", "error"]);
  });

  it("covers every group", () => {
    expect(rawStatusesFor(jobStatusGroups)).toEqual([
      "queued",
      "pending",
      "init",
      "running",
      "in-progress",
      "completed",
      "failed",
      "error",
    ]);
  });
});

describe("mergeSortedLists", () => {
  it("merges sorted lists into one sorted list", () => {
    expect(
      mergeSortedLists(
        [
          [1, 4, 9],
          [2, 3, 10],
          [5],
        ],
        byNumber,
      ),
    ).toEqual([1, 2, 3, 4, 5, 9, 10]);
  });

  it("handles empty lists and no lists", () => {
    expect(mergeSortedLists([[], [2], []], byNumber)).toEqual([2]);
    expect(mergeSortedLists([], byNumber)).toEqual([]);
  });

  it("gives a tie to the earlier list and keeps each list's own order", () => {
    const row = (list: string, key: number, id: string) => ({ list, key, id });
    const first = [row("a", 1, "a1"), row("a", 2, "a2"), row("a", 2, "a3")];
    const second = [row("b", 1, "b1"), row("b", 2, "b2")];

    const merged = mergeSortedLists(
      [first, second],
      (x, y) => x.key - y.key,
    );

    expect(merged.map((item) => item.id)).toEqual([
      "a1",
      "b1",
      "a2",
      "a3",
      "b2",
    ]);
  });

  it("takes a list's rows in its own order even where they are out of order", () => {
    // Only the heads are compared, so a list the comparator disagrees with is never reordered.
    expect(mergeSortedLists([[3, 1], [2]], byNumber)).toEqual([2, 3, 1]);
  });
});

describe("readCapFor", () => {
  const oneGroupRefusal =
    "A filter on one status group can page through its first 5,000 jobs. Narrow the dates to see older jobs.";
  const severalGroupsRefusal =
    "A filter with more than one status can page through its first 5,000 jobs. Choose a single status, or narrow the dates, to see older jobs.";

  it("has no cap when one backend call serves the filter", () => {
    expect(readCapFor(rawStatusesFor([]))).toBeUndefined();
    expect(readCapFor(rawStatusesFor(["completed"]))).toBeUndefined();
  });

  it.each([["queued"], ["running"], ["failed"]] as const)(
    "caps the one group %s, which is several backend statuses, and advises only the dates",
    (group) => {
      expect(readCapFor(rawStatusesFor([group]))).toEqual({
        rows: 5000,
        refusal: oneGroupRefusal,
        footerAdvice: "Narrow the dates to page further.",
      });
    },
  );

  it.each([
    [["failed", "running"]],
    [["completed", "failed"]],
  ] as const)("caps the groups %j and advises a single status", (groups) => {
    expect(readCapFor(rawStatusesFor(groups))).toEqual({
      rows: 5000,
      refusal: severalGroupsRefusal,
      footerAdvice:
        "Choose a single status, or narrow the dates, to page further.",
    });
  });

  it("refuses only a read past the cap, worded by the pick", () => {
    const failed = rawStatusesFor(["failed"]);
    const several = rawStatusesFor(["failed", "running"]);

    expect(readCapRefusal(failed, 4800, 200)).toBeUndefined();
    expect(readCapRefusal(failed, 4900, 200)).toBe(oneGroupRefusal);
    expect(readCapRefusal(several, 4900, 200)).toBe(severalGroupsRefusal);
    expect(readCapRefusal(rawStatusesFor(["completed"]), 9000, 200)).toBeUndefined();
  });
});
