import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { fixtureName, readFixture } from "@/lib/vaxpipe/results/__tests__/fixtures";
import type {
  BranchFiles,
  ResultFile,
  ResultsManifest,
  VaxpipeBranch,
} from "@/lib/vaxpipe/results/types";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { server } from "@/test-helpers/msw-server";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { useVaxpipeResults } from "../use-vaxpipe-results";

const folder = "/u@bvbrc/home/Vaxpipe/3ft7";

type Kind = "frequency" | "summary" | "samples";
const kinds: readonly Kind[] = ["frequency", "summary", "samples"];

function resultFile(
  branch: VaxpipeBranch,
  kind: Kind,
  sizeBytes: number | null = Buffer.byteLength(readFixture(fixtureName(branch, kind))),
): ResultFile {
  const basename = fixtureName(branch, kind);
  return { path: `${folder}/${basename}`, basename, sizeBytes };
}

function branchFiles(branch: VaxpipeBranch) {
  return {
    branch,
    frequency: resultFile(branch, "frequency"),
    energySummary: resultFile(branch, "summary"),
    energySamples: resultFile(branch, "samples"),
  };
}

function manifestOf(
  branches: ResultsManifest["branches"],
  problems: string[] = [],
): ResultsManifest {
  return {
    submissionId: "sub_root",
    sample: "3ft7",
    chain: "A",
    variants: branches.map((branch) => branch.branch),
    folderPath: folder,
    branches,
    structure: null,
    problems,
    parameters: [],
  };
}

/** Both branches' files as listed, with some of either one's replaced. */
const bothBranches = (
  esm: Partial<BranchFiles> = {},
  pmpnn: Partial<BranchFiles> = {},
) =>
  manifestOf([
    { ...branchFiles("esm"), ...esm },
    { ...branchFiles("pmpnn"), ...pmpnn },
  ]);

const esmFrequency = fixtureName("esm", "frequency");
const esmSamples = fixtureName("esm", "samples");

interface ServeOptions {
  /** Answers a request itself, by file name and how many times it has been asked; `null` serves the fixture. */
  override?: (
    basename: string,
    count: number,
  ) => Response | null | Promise<Response | null>;
  /** Holds every answer until this many requests have arrived. */
  barrier?: number;
}

/** Serves the 3ft7 fixtures from the preview route and counts each file's requests. */
function serveWorkspaceFiles({ override, barrier }: ServeOptions = {}) {
  const counts = new Map<string, number>();
  let arrived = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get("/api/workspace/preview/*", async ({ request }) => {
      const basename = decodeURIComponent(
        new URL(request.url).pathname.split("/").pop() ?? "",
      );
      const count = (counts.get(basename) ?? 0) + 1;
      counts.set(basename, count);
      if (barrier !== undefined) {
        arrived += 1;
        if (arrived >= barrier) release();
        await gate;
      }
      return (
        (await override?.(basename, count)) ??
        new HttpResponse(readFixture(basename))
      );
    }),
  );
  return counts;
}

function render(manifest: ResultsManifest | undefined) {
  return renderHook(() => useVaxpipeResults(manifest), {
    wrapper: createQueryClientWrapper(),
  });
}

function branchOf(
  result: { current: ReturnType<typeof useVaxpipeResults> },
  branch: VaxpipeBranch,
) {
  const found = result.current.branches.find((item) => item.branch === branch);
  if (!found) throw new Error(`no ${branch} branch`);
  return found;
}

describe("useVaxpipeResults", () => {
  it("reads every file of every branch at once and joins each branch", async () => {
    const counts = serveWorkspaceFiles({ barrier: 6 });

    const { result } = render(bothBranches());

    expect(result.current.isLoading).toBe(true);
    expect(result.current.branches.map((branch) => branch.status)).toEqual([
      "loading",
      "loading",
    ]);
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.branches.map((branch) => branch.branch)).toEqual([
      "esm",
      "pmpnn",
    ]);
    for (const branch of result.current.branches) {
      expect(branch).toMatchObject({
        status: "ready",
        quartilesRecomputed: true,
        error: null,
      });
      expect(branch.rows).toHaveLength(20);
      expect(branch.rows[0]?.energy).not.toBeNull();
    }
    expect(counts.size).toBe(6);
    expect([...counts.values()]).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("fails only the branch whose file could not be read, with the server's message", async () => {
    serveWorkspaceFiles({
      override: (basename) =>
        basename === esmSamples
          ? HttpResponse.json({ error: "samples store is down" }, { status: 500 })
          : null,
    });

    const { result } = render(bothBranches());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(branchOf(result, "esm")).toMatchObject({
      status: "fetch-error",
      rows: [],
      error: `${esmSamples}: samples store is down`,
    });
    expect(branchOf(result, "pmpnn")).toMatchObject({
      status: "ready",
      error: null,
    });
    expect(branchOf(result, "pmpnn").rows).toHaveLength(20);
  });

  it("marks a malformed file invalid, with the parser's message, and keeps the other branch", async () => {
    const bad = "Position,WildType\n2,N\n";
    serveWorkspaceFiles({
      override: (basename) =>
        basename === esmFrequency ? new HttpResponse(bad) : null,
    });
    const manifest = bothBranches({
      frequency: resultFile("esm", "frequency", Buffer.byteLength(bad)),
    });

    const { result } = render(manifest);

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    const esm = branchOf(result, "esm");
    expect(esm.status).toBe("invalid");
    expect(esm.error).toContain(`${esmFrequency} is missing required column`);
    expect(esm.rows).toEqual([]);
    expect(branchOf(result, "pmpnn").status).toBe("ready");
  });

  it("retries only the files that failed", async () => {
    let healthy = false;
    const counts = serveWorkspaceFiles({
      override: (basename) =>
        basename === esmSamples && !healthy
          ? HttpResponse.json({ error: "samples store is down" }, { status: 500 })
          : null,
    });

    const { result } = render(bothBranches());
    await waitFor(() => {
      expect(branchOf(result, "esm").status).toBe("fetch-error");
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(counts.get(esmSamples)).toBe(1);

    healthy = true;
    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(branchOf(result, "esm").status).toBe("ready");
    });
    expect(branchOf(result, "esm").rows).toHaveLength(20);
    expect(counts.get(esmSamples)).toBe(2);
    for (const [basename, count] of counts) {
      if (basename !== esmSamples) expect(count).toBe(1);
    }
  });

  it("shows the branch as loading, not failed, while a failed read is retried", async () => {
    let phase: "down" | "held" = "down";
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serveWorkspaceFiles({
      override: async (basename) => {
        if (basename !== esmSamples) return null;
        if (phase === "down") {
          return HttpResponse.json({ error: "samples store is down" }, { status: 500 });
        }
        await gate;
        return null;
      },
    });

    const { result } = render(bothBranches());
    await waitFor(() => {
      expect(branchOf(result, "esm").status).toBe("fetch-error");
    });

    phase = "held";
    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(branchOf(result, "esm").status).toBe("loading");
    });
    expect(branchOf(result, "esm").error).toBeNull();
    expect(result.current.isLoading).toBe(true);

    release();
    await waitFor(() => {
      expect(branchOf(result, "esm").status).toBe("ready");
    });
  });

  it("returns to a fetch error with the new message when the retried read fails again", async () => {
    serveWorkspaceFiles({
      override: (basename, count) =>
        basename === esmSamples
          ? HttpResponse.json(
              { error: count === 1 ? "first failure" : "second failure" },
              { status: 500 },
            )
          : null,
    });

    const { result } = render(bothBranches());
    await waitFor(() => {
      expect(branchOf(result, "esm").error).toBe(`${esmSamples}: first failure`);
    });

    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(branchOf(result, "esm")).toMatchObject({
        status: "fetch-error",
        error: `${esmSamples}: second failure`,
      });
    });
  });

  it("does not request anything when nothing failed and retry is called", async () => {
    const counts = serveWorkspaceFiles();
    const { result } = render(bothBranches());
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      result.current.retry();
    });
    await settleBackgroundWork();

    expect([...counts.values()]).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("marks a branch with a missing file as not produced, and reads none of its files", async () => {
    const counts = serveWorkspaceFiles();
    const manifest = bothBranches({}, { energySamples: null });

    const { result } = render(manifest);

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(branchOf(result, "pmpnn")).toMatchObject({
      status: "not-produced",
      rows: [],
      error: "ProteinMPNN did not deliver its energy samples file.",
    });
    expect(branchOf(result, "esm").status).toBe("ready");
    expect([...counts.keys()].sort()).toEqual(
      kinds.map((kind) => fixtureName("esm", kind)).sort(),
    );
  });

  it("fails a file the preview route cut short, whatever its content", async () => {
    serveWorkspaceFiles({
      override: (basename) =>
        basename === esmFrequency
          ? new HttpResponse(readFixture(basename), {
              headers: { "X-Truncated": "true" },
            })
          : null,
    });

    const { result } = render(bothBranches());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(branchOf(result, "esm")).toMatchObject({
      status: "fetch-error",
      error: `${esmFrequency} is larger than 10.0 MB and was not loaded in full`,
    });
  });

  describe("comparing what was read with the size GoWe listed", () => {
    it("fails a file whose text is shorter than listed, even when it parses, with both sizes", async () => {
      // A read cut at a line end is still a valid CSV: only the size shows it.
      const whole = readFixture(esmFrequency);
      const cut = whole.slice(0, whole.indexOf("\n", 60) + 1);
      serveWorkspaceFiles({
        override: (basename) =>
          basename === esmFrequency ? new HttpResponse(cut) : null,
      });

      const { result } = render(bothBranches());

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(branchOf(result, "esm")).toMatchObject({
        status: "fetch-error",
        rows: [],
        error:
          `${esmFrequency} was not loaded in full ` +
          `(read ${String(Buffer.byteLength(cut))} of ${String(Buffer.byteLength(whole))} bytes)`,
      });
      expect(branchOf(result, "pmpnn").status).toBe("ready");
    });

    it("reads a file that starts with a byte-order mark as whole, though decoding drops the mark", async () => {
      const withMark = `\uFEFF${readFixture(esmFrequency)}`;
      serveWorkspaceFiles({
        override: (basename) =>
          basename === esmFrequency ? new HttpResponse(withMark) : null,
      });
      const manifest = bothBranches({
        frequency: resultFile("esm", "frequency", Buffer.byteLength(withMark)),
      });

      const { result } = render(manifest);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(branchOf(result, "esm").status).toBe("ready");
    });

    it("fails a file 3 bytes short without a byte-order mark, though what was read still parses", async () => {
      // "Count 500" cut to "5": the size is the only sign, and a BOM's
      // allowance must not excuse it.
      const whole = "Position,WildType,Mutation,Count\n2,K,R,500\n";
      const cut = whole.slice(0, -3);
      serveWorkspaceFiles({
        override: (basename) =>
          basename === esmFrequency ? new HttpResponse(cut) : null,
      });
      const manifest = bothBranches({
        frequency: resultFile("esm", "frequency", Buffer.byteLength(whole)),
      });

      const { result } = render(manifest);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(branchOf(result, "esm")).toMatchObject({
        status: "fetch-error",
        error:
          `${esmFrequency} was not loaded in full ` +
          `(read ${String(Buffer.byteLength(cut))} of ${String(Buffer.byteLength(whole))} bytes)`,
      });
    });

    it("reads a whole file with a byte that is not UTF-8 as whole", async () => {
      // A Latin-1 "é" (0xE9) decodes to U+FFFD, three bytes when encoded
      // again: the raw byte count, not the decoded text, is compared.
      const bytes = new Uint8Array([
        ...Buffer.from("Position,WildType,Mutation,Count\n2,"),
        0xe9,
        ...Buffer.from(",K,50\n"),
      ]);
      serveWorkspaceFiles({
        override: (basename) =>
          basename === esmFrequency ? new HttpResponse(bytes) : null,
      });
      const manifest = bothBranches({
        frequency: resultFile("esm", "frequency", bytes.byteLength),
      });

      const { result } = render(manifest);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(branchOf(result, "esm").status).toBe("ready");
    });

    it("fails a file that is longer than listed", async () => {
      serveWorkspaceFiles();
      const listed = Buffer.byteLength(readFixture(esmFrequency)) - 5;
      const manifest = bothBranches({
        frequency: resultFile("esm", "frequency", listed),
      });

      const { result } = render(manifest);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(branchOf(result, "esm").error).toBe(
        `${esmFrequency} was not loaded in full ` +
          `(read ${String(listed + 5)} of ${String(listed)} bytes)`,
      );
    });

    it.each([null, 0])("does not compare when the manifest lists the size as %s", async (size) => {
      serveWorkspaceFiles();
      const manifest = bothBranches({
        frequency: resultFile("esm", "frequency", size),
      });

      const { result } = render(manifest);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(branchOf(result, "esm").status).toBe("ready");
    });

    it("counts UTF-8 bytes, not characters", async () => {
      const text = "Position,WildType,Mutation,Count\n2,É,K,50\n";
      expect(Buffer.byteLength(text)).toBe(text.length + 1);
      serveWorkspaceFiles({
        override: (basename) =>
          basename === esmFrequency ? new HttpResponse(text) : null,
      });
      const manifest = bothBranches({
        frequency: resultFile("esm", "frequency", Buffer.byteLength(text)),
      });

      const { result } = render(manifest);

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });
      expect(branchOf(result, "esm").status).toBe("ready");
      expect(branchOf(result, "esm").rows).toHaveLength(1);
    });
  });

  it("reads nothing, and has no branches, without a manifest", async () => {
    const counts = serveWorkspaceFiles();

    const { result } = render(undefined);
    await settleBackgroundWork();

    expect(result.current).toMatchObject({ branches: [], isLoading: false });
    expect(counts.size).toBe(0);
  });

  it("reads nothing for a manifest the gate rejected", async () => {
    const counts = serveWorkspaceFiles();

    const { result } = render(
      manifestOf(
        [branchFiles("esm")],
        ["Submission state is RUNNING, not COMPLETED."],
      ),
    );
    await settleBackgroundWork();

    expect(result.current).toMatchObject({ branches: [], isLoading: false });
    expect(counts.size).toBe(0);
  });

  it("keeps the same branch objects across renders while nothing changes", async () => {
    serveWorkspaceFiles();
    const manifest = bothBranches();
    const { result, rerender } = renderHook(() => useVaxpipeResults(manifest), {
      wrapper: createQueryClientWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    const before = result.current.branches;

    rerender();

    expect(result.current.branches).toBe(before);
  });
});
