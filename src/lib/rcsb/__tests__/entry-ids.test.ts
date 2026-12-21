import { http, HttpResponse } from "msw";

import {
  entryIdPage,
  entryIdPageSize,
  entryIdSet,
  fetchRcsbEntryIds,
  filterEntryIds,
  normalizeEntryIdPrefix,
  parseRcsbEntryIds,
  rcsbEntryIdsUrl,
} from "@/lib/rcsb/entry-ids";
import { server } from "@/test-helpers/msw-server";

const ids = ["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"];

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
});

describe("fetchRcsbEntryIds", () => {
  it("reads RCSB's current entry list", async () => {
    server.use(http.get(rcsbEntryIdsUrl, () => HttpResponse.json(ids)));

    await expect(fetchRcsbEntryIds()).resolves.toEqual(ids);
  });

  it("names the HTTP status when RCSB refuses", async () => {
    server.use(
      http.get(rcsbEntryIdsUrl, () => new HttpResponse("down", { status: 503 })),
    );

    await expect(fetchRcsbEntryIds()).rejects.toThrow(
      "RCSB did not return its entry list (HTTP 503).",
    );
  });
});

describe("filterEntryIds", () => {
  it("keeps the IDs that start with the query, ignoring case and spaces", () => {
    expect(filterEntryIds(ids, " 1ab ")).toEqual(["1ABC", "1ABD"]);
  });

  it("matches only at the start", () => {
    expect(filterEntryIds(ids, "ABC")).toEqual([]);
  });

  it("returns the whole list for an empty query", () => {
    expect(filterEntryIds(ids, "  ")).toBe(ids);
  });
});

describe("entryIdSet", () => {
  it("looks IDs up, and builds the set once per list", () => {
    expect(entryIdSet(ids).has("6VXX")).toBe(true);
    expect(entryIdSet(ids).has("9ZZZ")).toBe(false);
    expect(entryIdSet(ids)).toBe(entryIdSet(ids));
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

describe("normalizeEntryIdPrefix", () => {
  it("trims and upper-cases what is typed", () => {
    expect(normalizeEntryIdPrefix(" 1ab ")).toBe("1AB");
  });
});
