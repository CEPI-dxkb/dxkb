import { gridLiveMessage, type GridLiveInput } from "../live-message";

const ready: GridLiveInput = {
  status: "ready",
  retrying: false,
  refreshing: false,
  total: 3,
  searchMatches: undefined,
};

describe("gridLiveMessage", () => {
  it("says a first read is loading, not that it found nothing", () => {
    expect(gridLiveMessage({ ...ready, status: "loading", total: 0 })).toBe(
      "Loading results…",
    );
  });

  it("says a read is refreshing while another read's rows stand in", () => {
    expect(gridLiveMessage({ ...ready, refreshing: true })).toBe(
      "Refreshing results…",
    );
  });

  it("says Retrying… while a failed read's Retry runs", () => {
    expect(
      gridLiveMessage({ ...ready, status: "error", retrying: true }),
    ).toBe("Retrying…");
  });

  it("says nothing after a failure, leaving the Alert to say what failed", () => {
    expect(gridLiveMessage({ ...ready, status: "error" })).toBe("");
  });

  it("counts one result in the singular", () => {
    expect(gridLiveMessage({ ...ready, total: 1 })).toBe("1 result");
  });

  it("formats the count", () => {
    expect(gridLiveMessage({ ...ready, total: 1234 })).toBe("1,234 results");
  });

  it("counts a search's matches on the loaded page", () => {
    expect(gridLiveMessage({ ...ready, total: 40, searchMatches: 3 })).toBe(
      "3 results on this page",
    );
  });
});
