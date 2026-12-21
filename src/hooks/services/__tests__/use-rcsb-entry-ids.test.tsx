import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import {
  usePdbIdUnknown,
  useRcsbEntryIdPage,
} from "@/hooks/services/use-rcsb-entry-ids";
import type { PdbSource } from "@/lib/forms/pdb-structure-source";
import { server } from "@/test-helpers/msw-server";
import { rcsbEntryIdHandlers } from "@/test-helpers/rcsb-entry-ids";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { neverRespond } from "@/test-helpers/upstream-failures";

const ids = ["1ABC", "1ABD", "6VXX"];

function rcsbDown() {
  return new HttpResponse("down", { status: 503 });
}

describe("usePdbIdUnknown", () => {
  it("flags a well-formed ID that RCSB does not list", async () => {
    server.use(...rcsbEntryIdHandlers(ids));

    const { result } = renderHook(() => usePdbIdUnknown("pdb_id", "9zzz"), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(result.current).toBe(true);
    });
  });

  it("does not flag an ID that RCSB lists, and asks for it in upper case", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(ids, reads));

    const { result } = renderHook(() => usePdbIdUnknown("pdb_id", " 1abc "), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(reads).toEqual(["?id=1ABC"]);
    });
    await settleBackgroundWork();
    expect(result.current).toBe(false);
  });

  it("flags nothing while the check is unanswered", async () => {
    const reads: string[] = [];
    server.use(
      http.get("*/api/rcsb/entry-ids", ({ request }) => {
        reads.push(new URL(request.url).search);
        return neverRespond();
      }),
    );

    const { result } = renderHook(() => usePdbIdUnknown("pdb_id", "9ZZZ"), {
      wrapper: createQueryClientWrapper(),
    });
    await waitFor(() => {
      expect(reads).toEqual(["?id=9ZZZ"]);
    });
    await settleBackgroundWork();

    expect(result.current).toBe(false);
  });

  it("flags nothing when RCSB's list cannot be loaded, so a real ID is never called unknown", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(rcsbDown, reads));

    const { result } = renderHook(() => usePdbIdUnknown("pdb_id", "9ZZZ"), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(reads).toEqual(["?id=9ZZZ"]);
    });
    await settleBackgroundWork();
    expect(result.current).toBe(false);
  });

  it.each<[PdbSource, string]>([
    ["pdb_file", "9ZZZ"],
    ["pdb_id", "9ZZ"],
    ["pdb_id", "ABCD"],
    ["pdb_id", ""],
  ])("checks nothing for source %s and ID %j", async (source, pdbId) => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(ids, reads));

    const { result } = renderHook(() => usePdbIdUnknown(source, pdbId), {
      wrapper: createQueryClientWrapper(),
    });
    await settleBackgroundWork();

    expect(result.current).toBe(false);
    expect(reads).toEqual([]);
  });
});

describe("useRcsbEntryIdPage", () => {
  it("reads one page of the prefix's IDs from the route", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(ids, reads));

    const { result } = renderHook(() => useRcsbEntryIdPage("1A", 0), {
      wrapper: createQueryClientWrapper(),
    });

    await waitFor(() => {
      expect(result.current.page).toMatchObject({
        prefix: "1A",
        items: ["1ABC", "1ABD"],
        total: 2,
      });
    });
    expect(reads).toEqual(["?prefix=1A&page=0"]);
  });

  it("names the failure, and a retry asks the route to reload RCSB's list", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(rcsbDown, reads));

    const { result } = renderHook(() => useRcsbEntryIdPage("1A", 0), {
      wrapper: createQueryClientWrapper(),
    });
    await waitFor(() => {
      expect(result.current.error).toMatch(
        /^RCSB entry list unavailable: The RCSB PDB data service is unavailable \(HTTP 503/,
      );
    });

    server.use(...rcsbEntryIdHandlers(ids, reads));
    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });
    expect(result.current.page?.items).toEqual(["1ABC", "1ABD"]);
    expect(reads.at(-1)).toBe("?prefix=1A&page=0&retry=1");
  });

  it("asks a failed ID check again when a retry reloads RCSB's list", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(rcsbDown, reads));

    const { result } = renderHook(
      () => ({
        unknown: usePdbIdUnknown("pdb_id", "9ZZZ"),
        list: useRcsbEntryIdPage("1A", 0),
      }),
      { wrapper: createQueryClientWrapper() },
    );
    await waitFor(() => {
      expect(result.current.list.error).not.toBeNull();
    });
    await waitFor(() => {
      expect(reads).toContain("?id=9ZZZ");
    });
    expect(result.current.unknown).toBe(false);

    server.use(...rcsbEntryIdHandlers(ids, reads));
    act(() => {
      result.current.list.retry();
    });

    await waitFor(() => {
      expect(result.current.unknown).toBe(true);
    });
    expect(reads.filter((read) => read === "?id=9ZZZ")).toHaveLength(2);
  });

  it("does not read a prefix the route would refuse", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(ids, reads));

    const { result } = renderHook(() => useRcsbEntryIdPage("1A-", 0), {
      wrapper: createQueryClientWrapper(),
    });
    await settleBackgroundWork();

    expect(reads).toEqual([]);
    expect(result.current.page).toBeUndefined();
    expect(result.current.error).toBeNull();
  });
});
