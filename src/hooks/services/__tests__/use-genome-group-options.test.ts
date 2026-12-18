import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { useGenomeGroupOptions } from "../use-genome-group-options";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";
import {
  getGenomeIdsFromGroup,
  type GenomeSummary,
} from "@/lib/services/genome";

vi.mock("@/lib/services/genome", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/services/genome")>();
  return {
    ...actual,
    getGenomeIdsFromGroup: vi.fn(actual.getGenomeIdsFromGroup),
  };
});

const workspaceUrl = "/api/services/workspace";
const byIdsUrl = "/api/services/genome/by-ids";

const sampleGenomes: GenomeSummary[] = [
  { genome_id: "1.1", genome_name: "Genome A" },
  { genome_id: "2.2", genome_name: "Genome B" },
];

/** A `Workspace.get` answer holding a genome group with these ids. */
function groupAnswer(ids: string[]) {
  return HttpResponse.json({
    result: [
      [["metadata", JSON.stringify({ id_list: { genome_id: ids } })]],
    ],
  });
}

/** Serves the workspace and by-ids routes; returns what each received. */
function serveGroup(
  workspace: () => Response,
  byIds: () => Response = () => HttpResponse.json({ results: sampleGenomes }),
) {
  const workspaceBodies: unknown[] = [];
  const byIdsBodies: unknown[] = [];
  server.use(
    http.post(workspaceUrl, async ({ request }) => {
      workspaceBodies.push(await request.json());
      return workspace();
    }),
    http.post(byIdsUrl, async ({ request }) => {
      byIdsBodies.push(await request.json());
      return byIds();
    }),
  );
  return { workspaceBodies, byIdsBodies };
}

describe("useGenomeGroupOptions", () => {
  it("fetches genomes when enabled and path is provided", async () => {
    const { workspaceBodies, byIdsBodies } = serveGroup(() =>
      groupAnswer(["1.1", "2.2"]),
    );

    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    expect(result.current.options).toEqual(sampleGenomes);
    expect(result.current.error).toBeNull();
    expect(workspaceBodies).toEqual([
      {
        id: 1,
        jsonrpc: "2.0",
        method: "Workspace.get",
        params: [{ objects: ["/user/home/group1"], metadata_only: false }],
      },
    ]);
    expect(byIdsBodies).toEqual([{ genome_ids: ["1.1", "2.2"] }]);
  });

  // The by-ids route answers with at most 100 rows per call, so a larger group
  // must be read in several requests to list every member.
  it("lists every genome of a group larger than one by-ids request", async () => {
    const genomeIds = Array.from({ length: 250 }, (_, index) => `${String(index + 1)}.1`);
    server.use(
      http.post(workspaceUrl, () => groupAnswer(genomeIds)),
      http.post(byIdsUrl, async ({ request }) => {
        const body = (await request.json()) as { genome_ids: string[] };
        return HttpResponse.json({
          results: body.genome_ids.slice(0, 100).map((genomeId) => ({
            genome_id: genomeId,
            genome_name: `Genome ${genomeId}`,
          })),
        });
      }),
    );

    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/big-group"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    expect(result.current.error).toBeNull();
    expect(result.current.options.map((genome) => genome.genome_id)).toEqual(
      genomeIds,
    );
  });

  it("returns empty array and skips fetchGenomesByIds when group has no genome IDs", async () => {
    const { byIdsBodies } = serveGroup(() => groupAnswer([]));

    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.isLoading).toBe(false); });
    expect(result.current.options).toEqual([]);
    expect(result.current.error).toBeNull();
    await settleBackgroundWork();
    expect(byIdsBodies).toEqual([]);
  });

  it("returns empty array and does not fetch when disabled", async () => {
    const { workspaceBodies } = serveGroup(() => groupAnswer(["1.1"]));
    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/group1", false),
      { wrapper: createQueryClientWrapper() },
    );

    expect(result.current.options).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    await settleBackgroundWork();
    expect(workspaceBodies).toEqual([]);
  });

  it("returns empty array and does not fetch when path is undefined", async () => {
    const { workspaceBodies } = serveGroup(() => groupAnswer(["1.1"]));
    const { result } = renderHook(
      () => useGenomeGroupOptions(undefined),
      { wrapper: createQueryClientWrapper() },
    );

    expect(result.current.options).toEqual([]);
    await settleBackgroundWork();
    expect(workspaceBodies).toEqual([]);
  });

  it("returns error string and empty options when getGenomeIdsFromGroup fails", async () => {
    serveGroup(() =>
      HttpResponse.json(
        { error: "Workspace is down", apiResponse: { message: "_ERROR_Group fetch failed_ERROR_" } },
        { status: 500 },
      ),
    );

    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.error).not.toBeNull(); });
    expect(result.current.error).toBe("Group fetch failed");
    expect(result.current.options).toEqual([]);
  });

  it("returns error string and empty options when fetchGenomesByIds fails", async () => {
    serveGroup(
      () => groupAnswer(["1.1"]),
      () => HttpResponse.json({ error: "Genome fetch failed" }, { status: 502 }),
    );

    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.error).not.toBeNull(); });
    expect(result.current.error).toBe("Genome fetch failed");
    expect(result.current.options).toEqual([]);
  });

  it("names a failure that carries no message", async () => {
    vi.mocked(getGenomeIdsFromGroup).mockRejectedValueOnce(new Error(""));

    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.error).not.toBeNull(); });
    expect(result.current.error).toBe("Genome group could not be loaded");
  });

  it("condenses a very long failure message", async () => {
    serveGroup(
      () => groupAnswer(["1.1"]),
      () => HttpResponse.json({ error: "x".repeat(500) }, { status: 502 }),
    );

    const { result } = renderHook(
      () => useGenomeGroupOptions("/user/home/group1"),
      { wrapper: createQueryClientWrapper() },
    );

    await waitFor(() => { expect(result.current.error).not.toBeNull(); });
    expect(result.current.error).toBe(`${"x".repeat(300)}…`);
  });

  describe("when the hook unmounts mid-request", () => {
    /** Holds the request at `url` open until it aborts; flags the abort. */
    function holdUntilAborted(url: string) {
      const state = { aborted: false };
      let started!: () => void;
      const requestStarted = new Promise<void>((resolve) => {
        started = resolve;
      });
      return {
        state,
        requestStarted,
        handler: http.post(url, async ({ request }) => {
          started();
          await new Promise<void>((resolve) => {
            request.signal.addEventListener("abort", () => {
              state.aborted = true;
              resolve();
            });
          });
          return HttpResponse.json({ results: sampleGenomes });
        }),
      };
    }

    it("aborts the group read", async () => {
      const held = holdUntilAborted(workspaceUrl);
      server.use(held.handler);

      const { unmount } = renderHook(
        () => useGenomeGroupOptions("/user/home/group1"),
        { wrapper: createQueryClientWrapper() },
      );
      await held.requestStarted;
      unmount();

      await waitFor(() => { expect(held.state.aborted).toBe(true); });
    });

    it("aborts the genome lookup", async () => {
      const held = holdUntilAborted(byIdsUrl);
      server.use(
        http.post(workspaceUrl, () => groupAnswer(["1.1"])),
        held.handler,
      );

      const { unmount } = renderHook(
        () => useGenomeGroupOptions("/user/home/group1"),
        { wrapper: createQueryClientWrapper() },
      );
      await held.requestStarted;
      unmount();

      await waitFor(() => { expect(held.state.aborted).toBe(true); });
    });
  });
});
