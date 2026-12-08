import { http, HttpResponse } from "msw";
import { NextRequest } from "next/server";

import { resetDatasetInventoryForTests } from "@/lib/phylogeny/dataset-store";
import { server } from "@/test-helpers/msw-server";
import {
  connectTimeout,
  maintenancePage,
} from "@/test-helpers/upstream-failures";

import { GET } from "../route";

const remoteDatasetUrl = "https://www.bv-brc.org/charon/getDataset";

function request(ids: string[] = []) {
  const url = new URL("http://localhost/api/phylogeny/nextstrain-datasets");
  for (const id of ids) url.searchParams.append("id", id);
  return new NextRequest(url);
}

beforeEach(() => {
  // No local store: every requested id is probed remotely.
  delete process.env.NEXTSTRAIN_DATASET_DIR;
  resetDatasetInventoryForTests();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  delete process.env.NEXTSTRAIN_DATASET_DIR;
  resetDatasetInventoryForTests();
  vi.restoreAllMocks();
});

describe("GET /api/phylogeny/nextstrain-datasets with the real store", () => {
  it("answers a maintenance page from the remote store as a 503 naming the service", async () => {
    server.use(http.head(remoteDatasetUrl, () => maintenancePage()));

    const response = await GET(request(["Orthoebolavirus/100"]));

    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(
      /^The BV-BRC Nextstrain dataset service is unavailable \(HTTP 503/,
    );
    expect(body.error).not.toContain("<");
  });

  it("answers a connect timeout as a 504", async () => {
    server.use(
      http.head(remoteDatasetUrl, () => {
        throw connectTimeout();
      }),
    );

    const response = await GET(request(["Orthoebolavirus/100"]));

    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toMatchObject({
      error:
        "The BV-BRC Nextstrain dataset service did not respond (connection timed out after 10 s).",
    });
  });

  it("still answers 200 when the remote store says the dataset is missing", async () => {
    server.use(
      http.head(
        remoteDatasetUrl,
        () => new HttpResponse(null, { status: 404 }),
      ),
    );

    const response = await GET(request(["Orthoebolavirus/100"]));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ids: [] });
  });
});
