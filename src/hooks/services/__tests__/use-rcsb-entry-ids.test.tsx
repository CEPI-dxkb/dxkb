import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import {
  usePdbIdUnknown,
  useRcsbEntryIdPage,
} from "@/hooks/services/use-rcsb-entry-ids";
import type { PdbSource } from "@/lib/forms/pdb-structure-source";
import { rcsbEntryIdsUrl } from "@/lib/rcsb/entry-ids-server";
import { noop } from "@/lib/utils";
import { server } from "@/test-helpers/msw-server";
import { rcsbEntryIdHandlers } from "@/test-helpers/rcsb-entry-ids";
import {
  createQueryClientHarness,
  createQueryClientWrapper,
} from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { neverRespond } from "@/test-helpers/upstream-failures";

const ids = ["1ABC", "1ABD", "6VXX"];

const outage =
  /^RCSB entry list unavailable: The RCSB PDB data service is unavailable \(HTTP 503/;

function rcsbDown() {
  return new HttpResponse("down", { status: 503 });
}

/** The route's own answer while RCSB's list cannot be read, for a test that fails a read without running the route. */
function routeUnavailable() {
  return HttpResponse.json(
    {
      error: "The RCSB PDB data service is unavailable (HTTP 503).",
      code: "upstream_unavailable",
    },
    { status: 503 },
  );
}

/** RCSB's list answers with `listed` only once `release` is called. */
function heldList(listed: readonly string[]) {
  let release = noop;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    release: () => {
      release();
    },
    handler: http.get(rcsbEntryIdsUrl, async () => {
      await held;
      return HttpResponse.json([...listed]);
    }),
  };
}

/** Reads of the route without `retry=1` wait for `release`; every read is noted in `arrived` and falls through to the next handler. */
function normalReadsHeld(arrived: string[]) {
  let release = noop;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    release: () => {
      release();
    },
    handler: http.get("*/api/rcsb/entry-ids", async ({ request }) => {
      const { search, searchParams } = new URL(request.url);
      arrived.push(search);
      if (!searchParams.has("retry")) await held;
    }),
  };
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
      expect(result.current.error).toMatch(outage);
    });

    server.use(...rcsbEntryIdHandlers(ids, reads));
    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current).toMatchObject({
        page: { items: ["1ABC", "1ABD"] },
        error: null,
        retrying: false,
      });
    });
    expect(reads).toEqual(["?prefix=1A&page=0", "?prefix=1A&page=0&retry=1"]);
  });

  it("keeps the failure, retrying, while the retry's read is unanswered", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(rcsbDown, reads));
    const { result } = renderHook(() => useRcsbEntryIdPage("1A", 0), {
      wrapper: createQueryClientWrapper(),
    });
    await waitFor(() => {
      expect(result.current.error).toMatch(outage);
    });

    const list = heldList(ids);
    server.use(list.handler, ...rcsbEntryIdHandlers(ids, reads));
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(reads.at(-1)).toBe("?prefix=1A&page=0&retry=1");
    });
    await settleBackgroundWork();

    expect(result.current).toMatchObject({ retrying: true, page: undefined });
    expect(result.current.error).toMatch(outage);

    list.release();
    await waitFor(() => {
      expect(result.current).toMatchObject({ error: null, retrying: false });
    });
    expect(result.current.page?.items).toEqual(["1ABC", "1ABD"]);
  });

  it("keeps the failure, no longer retrying, when the retry fails too", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(rcsbDown, reads));
    const { result } = renderHook(() => useRcsbEntryIdPage("1A", 0), {
      wrapper: createQueryClientWrapper(),
    });
    await waitFor(() => {
      expect(result.current.error).toMatch(outage);
    });

    act(() => {
      result.current.retry();
    });
    expect(result.current.retrying).toBe(true);
    await waitFor(() => {
      expect(result.current.retrying).toBe(false);
    });

    expect(reads).toEqual(["?prefix=1A&page=0", "?prefix=1A&page=0&retry=1"]);
    expect(result.current.error).toMatch(outage);
  });

  it("keeps the failure up while the next prefix loads, until a page arrives", async () => {
    server.use(http.get("*/api/rcsb/entry-ids", routeUnavailable));
    const { result, rerender } = renderHook(
      ({ prefix }) => useRcsbEntryIdPage(prefix, 0),
      { initialProps: { prefix: "1A" }, wrapper: createQueryClientWrapper() },
    );
    await waitFor(() => {
      expect(result.current.error).toMatch(outage);
    });

    const reads: string[] = [];
    const list = heldList(ids);
    server.use(list.handler, ...rcsbEntryIdHandlers(ids, reads));
    rerender({ prefix: "1AB" });
    await waitFor(() => {
      expect(reads).toEqual(["?prefix=1AB&page=0"]);
    });
    await settleBackgroundWork();
    expect(result.current.page).toBeUndefined();
    expect(result.current.error).toMatch(outage);

    list.release();
    await waitFor(() => {
      expect(result.current).toMatchObject({
        page: { prefix: "1AB", items: ["1ABC", "1ABD"] },
        error: null,
      });
    });
  });

  it("sends the retry with retry=1 while the next prefix's read is unanswered, then lists its IDs", async () => {
    server.use(...rcsbEntryIdHandlers(rcsbDown));
    const { queryClient, wrapper } = createQueryClientHarness();
    const { result, rerender } = renderHook(
      ({ prefix }) => useRcsbEntryIdPage(prefix, 0),
      { initialProps: { prefix: "1A" }, wrapper },
    );
    await waitFor(() => {
      expect(result.current.error).toMatch(outage);
    });

    const arrived: string[] = [];
    const gate = normalReadsHeld(arrived);
    server.use(gate.handler, ...rcsbEntryIdHandlers(ids));
    rerender({ prefix: "1AB" });
    await waitFor(() => {
      expect(arrived).toEqual(["?prefix=1AB&page=0"]);
    });
    expect(result.current.error).toMatch(outage);

    const failedAfterRetry: unknown[] = [];
    const unsubscribe = queryClient.getQueryCache().subscribe(({ query }) => {
      if (query.state.status === "error") failedAfterRetry.push(query.state.error);
    });
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(arrived.at(-1)).toBe("?prefix=1AB&page=0&retry=1");
    });
    await waitFor(() => {
      expect(result.current).toMatchObject({
        page: { prefix: "1AB", items: ["1ABC", "1ABD"] },
        error: null,
        retrying: false,
      });
    });

    gate.release();
    await settleBackgroundWork();
    expect(result.current).toMatchObject({
      page: { prefix: "1AB" },
      error: null,
      retrying: false,
    });

    rerender({ prefix: "1ABC" });
    await waitFor(() => {
      expect(result.current.page).toMatchObject({
        prefix: "1ABC",
        items: ["1ABC"],
      });
    });
    expect(result.current.error).toBeNull();
    unsubscribe();
    expect(failedAfterRetry).toEqual([]);
  });

  it("sends the retry with retry=1 while a refresh of the failed read is unanswered", async () => {
    server.use(...rcsbEntryIdHandlers(rcsbDown));
    const { queryClient, wrapper } = createQueryClientHarness();
    const { result } = renderHook(() => useRcsbEntryIdPage("1A", 0), {
      wrapper,
    });
    await waitFor(() => {
      expect(result.current.error).toMatch(outage);
    });

    const arrived: string[] = [];
    const gate = normalReadsHeld(arrived);
    server.use(gate.handler, ...rcsbEntryIdHandlers(ids));
    try {
      act(() => {
        void queryClient.refetchQueries({
          queryKey: ["rcsb", "entryIds", "page"],
        });
      });
      await waitFor(() => {
        expect(arrived).toEqual(["?prefix=1A&page=0"]);
      });
      expect(result.current.error).toMatch(outage);

      act(() => {
        result.current.retry();
      });
      await waitFor(() => {
        expect(arrived.at(-1)).toBe("?prefix=1A&page=0&retry=1");
      });
      await waitFor(() => {
        expect(result.current).toMatchObject({
          page: { items: ["1ABC", "1ABD"] },
          error: null,
          retrying: false,
        });
      });
    } finally {
      gate.release();
    }
  });

  it("drops the failure once the prefix is one the route would refuse", async () => {
    server.use(http.get("*/api/rcsb/entry-ids", routeUnavailable));
    const { result, rerender } = renderHook(
      ({ prefix }) => useRcsbEntryIdPage(prefix, 0),
      { initialProps: { prefix: "1A" }, wrapper: createQueryClientWrapper() },
    );
    await waitFor(() => {
      expect(result.current.error).toMatch(outage);
    });

    rerender({ prefix: "1A-" });

    expect(result.current.error).toBeNull();
    expect(result.current.page).toBeUndefined();
  });

  it("keeps a loaded page and reports the failure when its refresh fails", async () => {
    server.use(...rcsbEntryIdHandlers(ids));
    const { queryClient, wrapper } = createQueryClientHarness();
    let renders = 0;
    const { result } = renderHook(
      () => {
        renders += 1;
        return useRcsbEntryIdPage("1A", 0);
      },
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.page?.items).toEqual(["1ABC", "1ABD"]);
    });

    server.use(http.get("*/api/rcsb/entry-ids", routeUnavailable));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ["rcsb", "entryIds", "page"] });
    });

    await waitFor(() => {
      expect(result.current.error).toMatch(outage);
    });
    expect(result.current.page?.items).toEqual(["1ABC", "1ABD"]);
    expect(result.current.retrying).toBe(false);
    expect(renders).toBeLessThan(20);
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
