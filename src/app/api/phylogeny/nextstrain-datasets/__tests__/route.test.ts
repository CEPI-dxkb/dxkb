const { availableDatasetIds, remoteDatasetExists } = vi.hoisted(() => ({
  availableDatasetIds: vi.fn(),
  remoteDatasetExists: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/phylogeny/dataset-store", () => ({
  availableDatasetIds,
  remoteDatasetExists,
}));

import { NextRequest } from "next/server";

import {
  describeUpstreamFailure,
  describeUpstreamResponse,
  UpstreamError,
  upstreamServices,
} from "@/lib/api/upstream-failure";
import {
  connectTimeout,
  maintenancePageHtml,
  maintenanceSummary,
} from "@/test-helpers/upstream-failures";

import { GET } from "../route";

function request(ids: string[] = []) {
  const url = new URL("http://localhost/api/phylogeny/nextstrain-datasets");
  for (const id of ids) url.searchParams.append("id", id);
  return new NextRequest(url);
}

/** The route logs every failure it answers; keep the run quiet. */
function silenceConsoleError() {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
}

/** The rejection the real store gives for a connect timeout: `fetchUpstream` wraps it. */
function connectTimeoutError(): UpstreamError {
  const error = connectTimeout();
  const failure = describeUpstreamFailure(error, upstreamServices.nextstrain);
  if (!failure) throw new Error("connectTimeout() is not an upstream failure");
  return new UpstreamError(failure, { cause: error });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/phylogeny/nextstrain-datasets", () => {
  it("returns sorted dataset identifiers only", async () => {
    availableDatasetIds.mockResolvedValue(
      new Set(["Orthoebolavirus/500", "Influenza-A-Virus/H3N2/HA"]),
    );

    const response = await GET(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      ids: ["Influenza-A-Virus/H3N2/HA", "Orthoebolavirus/500"],
    });
  });

  it("adds exact advertised datasets available from the legacy service", async () => {
    availableDatasetIds.mockResolvedValue(
      new Set(["Influenza-A-Virus/H3N2/HA"]),
    );
    remoteDatasetExists.mockImplementation((id: string) =>
      Promise.resolve(id === "Orthoebolavirus/100"),
    );

    const response = await GET(
      request([
        "Orthoebolavirus/100",
        "Orthoebolavirus/500",
        "//example.org/tree",
      ]),
    );

    await expect(response.json()).resolves.toEqual({
      ids: ["Influenza-A-Virus/H3N2/HA", "Orthoebolavirus/100"],
    });
    expect(remoteDatasetExists).toHaveBeenCalledTimes(2);
  });

  it("dedupes and caps probes with bounded concurrency", async () => {
    availableDatasetIds.mockResolvedValue(new Set());
    let activeProbes = 0;
    let maxActiveProbes = 0;
    const pendingProbes: (() => void)[] = [];
    remoteDatasetExists.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          activeProbes += 1;
          maxActiveProbes = Math.max(maxActiveProbes, activeProbes);
          pendingProbes.push(() => {
            activeProbes -= 1;
            resolve(false);
          });
        }),
    );

    const repeated = Array.from({ length: 10 }, () => "Orthoebolavirus/100");
    const distinct = Array.from({ length: 30 }, (_, i) => `Strain/${String(i)}`);
    const response = GET(request([...repeated, ...distinct]));

    while (pendingProbes.length > 0 || remoteDatasetExists.mock.calls.length < 20) {
      pendingProbes.splice(0).forEach((resolve) => {
        resolve();
      });
      await Promise.resolve();
    }
    await response;

    expect(remoteDatasetExists).toHaveBeenCalledTimes(20);
    expect(maxActiveProbes).toBe(5);
  });

  it("answers a local store failure without the store's path", async () => {
    silenceConsoleError();
    availableDatasetIds.mockRejectedValue(new Error("missing mount /secret/path"));

    const response = await GET(request());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "dataset store unavailable",
      code: "unknown",
    });
  });

  it("answers a local store timeout as a store failure, not a remote one", async () => {
    silenceConsoleError();
    // A network mount's read timeout carries the same errno as a remote one.
    availableDatasetIds.mockRejectedValue(
      Object.assign(new Error("read timed out"), { code: "ETIMEDOUT" }),
    );

    const response = await GET(request(["Orthoebolavirus/100"]));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "dataset store unavailable",
      code: "unknown",
    });
  });

  it("answers an upstream outage with its status and cause", async () => {
    silenceConsoleError();
    availableDatasetIds.mockResolvedValue(new Set());
    remoteDatasetExists.mockRejectedValue(
      new UpstreamError(
        describeUpstreamResponse(
          { status: 503, statusText: "Service Unavailable" },
          maintenancePageHtml,
          upstreamServices.nextstrain,
        ),
      ),
    );

    const response = await GET(request(["Orthoebolavirus/100"]));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: `The BV-BRC Nextstrain dataset service is unavailable (HTTP 503 Service Unavailable: ${maintenanceSummary}).`,
      code: "upstream",
    });
  });

  it("stops probing after the first failure", async () => {
    silenceConsoleError();
    availableDatasetIds.mockResolvedValue(new Set());
    // Only the first probe fails; the store would answer every later one.
    remoteDatasetExists
      .mockRejectedValueOnce(connectTimeoutError())
      .mockResolvedValue(false);

    const response = await GET(
      request(Array.from({ length: 20 }, (_, i) => `Strain/${String(i)}`)),
    );
    // The route answers at the first failure; let the other workers run out.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(response.status).toBe(504);
    // The five workers each started one probe; none took a second id.
    expect(remoteDatasetExists).toHaveBeenCalledTimes(5);
  });
});
