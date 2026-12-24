import {
  entryIdPage,
  entryIdPageSize,
  isEntryIdPrefix,
  normalizeEntryIdPrefix,
  parseRcsbEntryIds,
} from "@/lib/rcsb/entry-ids";

describe("parseRcsbEntryIds", () => {
  it("upper-cases the IDs", () => {
    expect(parseRcsbEntryIds(["1abc", "6VXX"])).toEqual(["1ABC", "6VXX"]);
  });

  it.each([null, {}, "1ABC", [1, 2], ["1ABC", 2]])(
    "rejects %j, which is not a list of strings",
    (body) => {
      expect(() => parseRcsbEntryIds(body)).toThrow(
        "RCSB returned its entry list in an unexpected format.",
      );
    },
  );

  it("rejects an empty list, which would report every ID as absent", () => {
    expect(() => parseRcsbEntryIds([])).toThrow(
      "RCSB returned its entry list in an unexpected format.",
    );
  });
});

describe("normalizeEntryIdPrefix", () => {
  it("trims and upper-cases what is typed", () => {
    expect(normalizeEntryIdPrefix(" 1ab ")).toBe("1AB");
  });
});

describe("isEntryIdPrefix", () => {
  it.each(["", "1", "1A", "1AB4"])("accepts %j", (prefix) => {
    expect(isEntryIdPrefix(prefix)).toBe(true);
  });

  it.each(["1A-", "6V X", "1ABCD", "1a"])("refuses %j", (prefix) => {
    expect(isEntryIdPrefix(prefix)).toBe(false);
  });
});

describe("entryIdPage", () => {
  const many = Array.from({ length: 45 }, (_, index) => `ID${String(index)}`);

  it("shows twenty at a time", () => {
    expect(entryIdPageSize).toBe(20);
    const first = entryIdPage(many, 0);
    expect(first).toMatchObject({
      start: 0,
      total: 45,
      pageCount: 3,
      page: 0,
      hasPrevious: false,
      hasNext: true,
    });
    expect(first.items).toHaveLength(20);
  });

  it("ends on a short last page", () => {
    const last = entryIdPage(many, 2);
    expect(last.items).toEqual(many.slice(40));
    expect(last).toMatchObject({ start: 40, hasPrevious: true, hasNext: false });
  });

  it("clamps a page outside the range", () => {
    expect(entryIdPage(many, 9).page).toBe(2);
    expect(entryIdPage(many, -3).page).toBe(0);
  });

  it("is one empty page for no matches", () => {
    expect(entryIdPage([], 0)).toMatchObject({
      items: [],
      total: 0,
      pageCount: 1,
      hasPrevious: false,
      hasNext: false,
    });
  });
});
