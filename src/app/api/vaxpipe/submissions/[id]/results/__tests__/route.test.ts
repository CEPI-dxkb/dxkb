import { http, HttpResponse } from "msw";

import {
  clearTestCookies,
  makeRouteContext,
  mockNextRequest,
  setTestSession,
} from "@/test-helpers/api-route-helpers";
import { describeGoweFailures } from "@/test-helpers/gowe-route-failures";
import { server } from "@/test-helpers/msw-server";
import type { ResultsManifest } from "@/lib/vaxpipe/results/types";

import { GET } from "../route";

const goweUrl = "https://gowe.test/api/v1";
const token = "un=u@bvbrc|sig";
const submissionUrl = `${goweUrl}/submissions/sub_root`;
const timingUrl = `${submissionUrl}/timing`;

const ok = (data: unknown) => HttpResponse.json({ status: "ok", data });

const folder = "ws:///u@bvbrc/home/Vaxpipe/3ft7";
const hostFolder = "file:///Users/gowe/work/sub_root/outputs";

/** A CWL File as GoWe lists it, with the host-side fields the browser must never see. */
function resultFile(basename: string, location: string) {
  return {
    class: "File",
    basename,
    location,
    path: `/Users/gowe/work/sub_root/${basename}`,
    size: 1200,
    checksum: "sha1$abc",
  };
}

function outputs(base: string) {
  const files = (suffix: string) =>
    ["esm", "pmpnn"].map((branch) =>
      resultFile(`3ft7_${branch}_${suffix}.csv`, `${base}/3ft7_${branch}_${suffix}.csv`),
    );
  return {
    frequency_csvs: files("frequency"),
    energy_summary_csvs: files("energy_delta_by_mutation"),
    energy_samples_csvs: files("energy_delta_samples"),
    relaxed_structure: resultFile("3ft7_relaxed.pdb", `${base}/3ft7_relaxed.pdb`),
  };
}

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub_root",
    state: "COMPLETED",
    workflow_name: "vaxpipe",
    labels: { sample: "3ft7" },
    submitted_inputs: {
      sample: "3ft7",
      chain: "B",
      variants: ["esm", "pmpnn"],
      structure: { class: "File", location: "ws:///u@bvbrc/home/3ft7.pdb" },
      model_count: 50,
    },
    output_destination: folder,
    outputs: outputs(folder),
    ...overrides,
  };
}

function invoke(id = "sub_root") {
  return GET(
    mockNextRequest({
      url: `http://localhost:3019/api/vaxpipe/submissions/${id}/results`,
    }),
    makeRouteContext({ id }),
  );
}

async function manifestOf(response: Response) {
  return (await response.json()) as ResultsManifest;
}

describe("GET /api/vaxpipe/submissions/[id]/results", () => {
  beforeEach(() => {
    setTestSession({ token, userId: "u@bvbrc" });
    vi.stubEnv("GOWE_API_URL", goweUrl);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("answers the manifest of a delivered run, read once with the user's token", async () => {
    const seen: { url: string; authorization: string | null }[] = [];
    server.use(
      http.get(submissionUrl, ({ request }) => {
        seen.push({
          url: request.url,
          authorization: request.headers.get("authorization"),
        });
        return ok(submission());
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const manifest = await manifestOf(response);
    expect(manifest).toMatchObject({
      submissionId: "sub_root",
      sample: "3ft7",
      chain: "B",
      variants: ["esm", "pmpnn"],
      folderPath: "/u@bvbrc/home/Vaxpipe/3ft7",
      problems: [],
      structure: { path: "/u@bvbrc/home/3ft7.pdb", source: "input" },
    });
    expect(manifest.branches.map((branch) => branch.branch)).toEqual([
      "esm",
      "pmpnn",
    ]);
    expect(manifest.branches[0]).toEqual({
      branch: "esm",
      frequency: {
        path: "/u@bvbrc/home/Vaxpipe/3ft7/3ft7_esm_frequency.csv",
        basename: "3ft7_esm_frequency.csv",
        sizeBytes: 1200,
      },
      energySummary: {
        path: "/u@bvbrc/home/Vaxpipe/3ft7/3ft7_esm_energy_delta_by_mutation.csv",
        basename: "3ft7_esm_energy_delta_by_mutation.csv",
        sizeBytes: 1200,
      },
      energySamples: {
        path: "/u@bvbrc/home/Vaxpipe/3ft7/3ft7_esm_energy_delta_samples.csv",
        basename: "3ft7_esm_energy_delta_samples.csv",
        sizeBytes: 1200,
      },
    });
    expect(seen).toEqual([{ url: submissionUrl, authorization: token }]);
  });

  it("never sends the raw outputs, their host paths or a file:// location to the browser", async () => {
    server.use(http.get(submissionUrl, () => ok(submission())));

    const text = await (await invoke()).text();

    expect(JSON.parse(text)).not.toHaveProperty("outputs");
    expect(text).not.toContain("outputs");
    expect(text).not.toContain("file://");
    expect(text).not.toContain("/Users/gowe");
    expect(text).not.toContain("sha1$");
    expect(text).not.toContain("ws://");
  });

  it("explains a run whose files have not been delivered, without showing where they are", async () => {
    server.use(
      http.get(submissionUrl, () =>
        ok(submission({ outputs: outputs(hostFolder) })),
      ),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    const text = await response.text();
    const manifest = JSON.parse(text) as ResultsManifest;
    expect(manifest.problems.length).toBeGreaterThan(0);
    expect(manifest.problems.join(" ")).toMatch(/delivered to the workspace/);
    expect(manifest.branches.every((branch) => branch.frequency === null)).toBe(true);
    expect(text).not.toContain("file://");
    expect(text).not.toContain("/Users/gowe");
  });

  it("explains a COMPLETED run whose outputs are null", async () => {
    server.use(
      http.get(submissionUrl, () => ok(submission({ outputs: null }))),
    );

    const response = await invoke();

    expect(response.status).toBe(200);
    const manifest = await manifestOf(response);
    expect(manifest.problems).toEqual([
      expect.stringContaining("reports no `outputs` at all"),
    ]);
    expect(manifest.branches.every((branch) => branch.frequency === null)).toBe(true);
  });

  it("answers 502, not a manifest without a submission, when GoWe's data is not an object", async () => {
    server.use(http.get(submissionUrl, () => ok("gone")));

    const response = await invoke();

    expect(response.status).toBe(502);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.error).toContain("The GoWe workflow service");
    expect(body).not.toHaveProperty("problems");
  });

  it("asks an anonymous caller to sign in, without calling GoWe", async () => {
    clearTestCookies();
    const calls = vi.fn();
    server.use(
      http.get(`${goweUrl}/*`, () => {
        calls();
        return ok(submission());
      }),
    );

    const response = await invoke();

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Authentication required",
      code: "session_expired",
    });
    expect(calls).not.toHaveBeenCalled();
  });

  it.each(["..", ".", "a/b", "a b", "a".repeat(129)])(
    "rejects the id %j before calling GoWe",
    async (id) => {
      const calls = vi.fn();
      server.use(
        http.get(`${goweUrl}/*`, () => {
          calls();
          return ok(submission());
        }),
      );

      const response = await invoke(id);

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: "Invalid submission id",
        code: "validation",
      });
      expect(calls).not.toHaveBeenCalled();
    },
  );

  it("does not read the timing report, which the results page has no use for", async () => {
    const timingCalls = vi.fn();
    server.use(
      http.get(submissionUrl, () => ok(submission())),
      http.get(`${timingUrl}*`, () => {
        timingCalls();
        return ok({});
      }),
    );

    await invoke();

    expect(timingCalls).not.toHaveBeenCalled();
  });

  describeGoweFailures({
    method: "get",
    urls: [submissionUrl],
    invoke: () => invoke(),
  });
});
