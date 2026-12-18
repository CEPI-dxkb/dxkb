import {
  canonicalizeMemberTabQuery,
  firstSearchParam,
  parseTabParam,
} from "../search-params";

describe("firstSearchParam", () => {
  it("returns a scalar value as-is", () => {
    expect(firstSearchParam({ tab: "overview" }, "tab")).toBe("overview");
  });
  it("returns the first element of an array value", () => {
    expect(firstSearchParam({ tab: ["a", "b"] }, "tab")).toBe("a");
  });
  it("returns undefined when params is undefined", () => {
    expect(firstSearchParam(undefined, "tab")).toBeUndefined();
  });
});

describe("canonicalizeMemberTabQuery", () => {
  it("removes the default tab and preserves repeated unrelated params", () => {
    expect(
      canonicalizeMemberTabQuery(
        { tab: "overview", source: ["search", "history"] },
        "overview",
      ),
    ).toBe("source=search&source=history");
  });

  it("normalizes repeated tab values to one non-default tab", () => {
    expect(
      canonicalizeMemberTabQuery(
        { tab: ["biosets", "overview"], source: "search" },
        "biosets",
      ),
    ).toBe("source=search&tab=biosets");
  });

  it("does not redirect an already canonical non-default tab", () => {
    expect(
      canonicalizeMemberTabQuery(
        { tab: "biosets", source: "search" },
        "biosets",
      ),
    ).toBeNull();
  });
});

describe("parseTabParam", () => {
  const keys = ["overview", "assays", "genome-browser"] as const;

  it("returns a listed key and reads the first of a repeated value", () => {
    expect(parseTabParam("assays", keys, "overview")).toBe("assays");
    expect(parseTabParam(["assays", "overview"], keys, "overview")).toBe(
      "assays",
    );
  });

  it("falls back for a missing, empty or unknown value", () => {
    expect(parseTabParam(undefined, keys, "overview")).toBe("overview");
    expect(parseTabParam([], keys, "overview")).toBe("overview");
    expect(parseTabParam("missing", keys, "overview")).toBe("overview");
    expect(parseTabParam("constructor", keys, "overview")).toBe("overview");
  });

  it("maps a legacy alias to its key, and only when one is given", () => {
    const legacy = { browser: "genome-browser" } as const;

    expect(parseTabParam("browser", keys, "overview", legacy)).toBe(
      "genome-browser",
    );
    expect(parseTabParam("browser", keys, "overview")).toBe("overview");
  });
});
