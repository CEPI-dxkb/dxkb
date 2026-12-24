import { http, HttpResponse } from "msw";

import { bvbrcServerUserAgent } from "@/lib/api/server-user-agent";
import { UpstreamError } from "@/lib/api/upstream-failure";
import {
  getRcsbEntryIdPage,
  getRcsbEntryIdVerdict,
  rcsbEntryIdsUrl,
} from "@/lib/rcsb/entry-ids-server";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { maintenancePage } from "@/test-helpers/upstream-failures";

interface UpstreamRead {
  authorization: string | null;
  cookie: string | null;
  userAgent: string | null;
}

function upstreamList(ids: string[], url = rcsbEntryIdsUrl): UpstreamRead[] {
  const reads: UpstreamRead[] = [];
  server.use(
    http.get(url, ({ request }) => {
      reads.push({
        authorization: request.headers.get("Authorization"),
        cookie: request.headers.get("Cookie"),
        userAgent: request.headers.get("User-Agent"),
      });
      return HttpResponse.json(ids);
    }),
  );
  return reads;
}

const manyIds = [
  ...Array.from({ length: 45 }, (_, index) => `1A${String(index).padStart(2, "0")}`),
  "2AAA",
];

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("getRcsbEntryIdPage", () => {
  it("pages the list in ID order and upper case, whatever order RCSB sends", async () => {
    upstreamList(["6vxx", "1abd", "2ABC", "1ABC", "1XYZ"]);

    await expect(getRcsbEntryIdPage("", 0)).resolves.toEqual({
      prefix: "",
      items: ["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"],
      start: 0,
      total: 5,
      pageCount: 1,
      page: 0,
      hasPrevious: false,
      hasNext: false,
    });
  });

  it("answers only the IDs that start with the prefix", async () => {
    upstreamList(["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"]);

    await expect(getRcsbEntryIdPage("1A", 0)).resolves.toMatchObject({
      prefix: "1A",
      items: ["1ABC", "1ABD"],
      total: 2,
    });
    await expect(getRcsbEntryIdPage("9", 0)).resolves.toMatchObject({
      items: [],
      total: 0,
      pageCount: 1,
    });
  });

  it("pages a long match list twenty at a time, and clamps a page past the end", async () => {
    upstreamList(manyIds);

    await expect(getRcsbEntryIdPage("1A", 1)).resolves.toMatchObject({
      items: manyIds.slice(20, 40),
      start: 20,
      total: 45,
      pageCount: 3,
      page: 1,
      hasNext: true,
    });
    await expect(getRcsbEntryIdPage("1A", 9)).resolves.toMatchObject({
      items: manyIds.slice(40, 45),
      page: 2,
      hasNext: false,
    });
  });
});

describe("getRcsbEntryIdVerdict", () => {
  it.each([
    ["1ABC", true],
    ["6VXX", true],
    ["1ABE", false],
    ["0AAA", false],
    ["9ZZZ", false],
  ])("answers whether RCSB lists %s", async (id, exists) => {
    upstreamList(["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"]);

    await expect(getRcsbEntryIdVerdict(id)).resolves.toEqual({ id, exists });
  });

  it("fails during an outage instead of answering that an ID is absent", async () => {
    server.use(http.get(rcsbEntryIdsUrl, () => maintenancePage()));

    const verdict = getRcsbEntryIdVerdict("1ABC");

    await expect(verdict).rejects.toBeInstanceOf(UpstreamError);
    await expect(verdict).rejects.toMatchObject({
      status: 503,
      message: expect.stringContaining(
        "The RCSB PDB data service is unavailable (HTTP 503",
      ) as unknown,
    });
  });

  it("fails on an empty list instead of answering that an ID is absent", async () => {
    upstreamList([]);

    const verdict = getRcsbEntryIdVerdict("1ABC");

    await expect(verdict).rejects.toBeInstanceOf(UpstreamError);
    await expect(verdict).rejects.toMatchObject({ status: 502 });
  });
});

describe("the shared list", () => {
  it("reads RCSB once for every page and verdict while the list is fresh, anonymously", async () => {
    const reads = upstreamList(["1ABC", "6VXX"]);

    await Promise.all([
      getRcsbEntryIdPage("", 0),
      getRcsbEntryIdVerdict("1ABC"),
      getRcsbEntryIdPage("6", 0),
    ]);
    await getRcsbEntryIdVerdict("6VXX");

    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({ authorization: null, cookie: null });
    expect(reads[0]?.userAgent).not.toBe(bvbrcServerUserAgent);
  });

  it("reads the list from RCSB_ENTRY_IDS_URL when it is set", async () => {
    vi.stubEnv("RCSB_ENTRY_IDS_URL", "http://rcsb.test/entry_ids");
    const reads = upstreamList(["7BV2"], "http://rcsb.test/entry_ids");

    await expect(getRcsbEntryIdVerdict("7BV2")).resolves.toEqual({
      id: "7BV2",
      exists: true,
    });
    expect(reads).toHaveLength(1);
  });

  it("keeps serving the list it holds when a refresh fails", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    upstreamList(["1ABC"]);
    await expect(getRcsbEntryIdVerdict("1ABC")).resolves.toMatchObject({ exists: true });

    server.use(http.get(rcsbEntryIdsUrl, () => maintenancePage()));
    vi.setSystemTime(Date.now() + 6 * 60 * 60 * 1000 + 1);

    await expect(getRcsbEntryIdVerdict("1ABC")).resolves.toMatchObject({ exists: true });
    await settleBackgroundWork();
    await expect(getRcsbEntryIdVerdict("1ABC")).resolves.toMatchObject({ exists: true });
  });

  it("keeps serving the list it holds when a refresh comes back empty", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    upstreamList(["1ABC"]);
    await expect(getRcsbEntryIdVerdict("1ABC")).resolves.toMatchObject({ exists: true });

    const reads = upstreamList([]);
    vi.setSystemTime(Date.now() + 6 * 60 * 60 * 1000 + 1);

    await expect(getRcsbEntryIdVerdict("1ABC")).resolves.toMatchObject({ exists: true });
    await settleBackgroundWork();
    expect(reads).toHaveLength(1);
    await expect(getRcsbEntryIdVerdict("1ABC")).resolves.toMatchObject({ exists: true });
  });

  it("reloads a failed list only when asked to retry", async () => {
    server.use(http.get(rcsbEntryIdsUrl, () => maintenancePage()));
    await expect(getRcsbEntryIdPage("", 0)).rejects.toBeInstanceOf(UpstreamError);

    const reads = upstreamList(["1ABC"]);
    await expect(getRcsbEntryIdPage("", 0)).rejects.toBeInstanceOf(UpstreamError);
    expect(reads).toHaveLength(0);

    await expect(getRcsbEntryIdPage("", 0, { retry: true })).resolves.toMatchObject({
      items: ["1ABC"],
    });
    expect(reads).toHaveLength(1);
  });
});
