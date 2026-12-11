vi.mock("server-only", () => ({}));

import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { http, HttpResponse } from "msw";
import { NextRequest } from "next/server";

import { resetDatasetInventoryForTests } from "@/lib/phylogeny/dataset-store";
import { server } from "@/test-helpers/msw-server";

import { GET } from "../route";

const main = '{"version":"v2","meta":{"title":"H3N2"},"tree":{}}';
const remoteDatasetUrl = "https://www.bv-brc.org/charon/getDataset";
let root: string;
let datasetDir: string;
/** Each request the remote store received, as "<method> <prefix>". */
let remoteRequests: string[];

function recordRemote(request: Request) {
  const prefix = new URL(request.url).searchParams.get("prefix") ?? "";
  remoteRequests.push(`${request.method} ${prefix}`);
}

function request(
  prefix: string,
  type?: string,
  headers?: Record<string, string>,
) {
  const url = new URL("http://localhost/api/charon/getDataset");
  url.searchParams.set("prefix", prefix);
  if (type !== undefined) url.searchParams.set("type", type);
  return new NextRequest(url, headers ? { headers } : undefined);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "charon-route-"));
  datasetDir = join(root, "datasets");
  await mkdir(datasetDir);
  process.env.NEXTSTRAIN_DATASET_DIR = datasetDir;
  resetDatasetInventoryForTests();
  remoteRequests = [];
  // The remote store has no dataset unless a test says otherwise.
  server.use(
    http.head(remoteDatasetUrl, ({ request }) => {
      recordRemote(request);
      return new HttpResponse(null, { status: 404 });
    }),
  );
});

afterEach(async () => {
  delete process.env.NEXTSTRAIN_DATASET_DIR;
  resetDatasetInventoryForTests();
  await rm(root, { recursive: true, force: true });
});

describe("GET /api/charon/getDataset with the real store", () => {
  it.each([undefined, "tree"])(
    "returns exact unmodified local fallback content for type %j",
    async (type) => {
      await writeFile(join(datasetDir, "Influenza-A-Virus_H3N2_HA.json"), main);

      const response = await GET(
        request("nextstrain-viewer/Influenza-A-Virus/H3N2/HA", type),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("content-type")).toContain(
        "application/json",
      );
      expect(response.headers.get("cache-control")).toBe(
        "public, max-age=300, stale-while-revalidate=3600",
      );
      await expect(response.text()).resolves.toBe(main);
    },
  );

  it("prefers an exact remote dataset over the configured local fallback", async () => {
    const remote = '{"version":"v2","meta":{"title":"Remote"},"tree":{}}';
    await writeFile(join(datasetDir, "Influenza-A-Virus_H3N2_HA.json"), main);
    server.use(
      http.head(remoteDatasetUrl, ({ request }) => {
        recordRemote(request);
        return new HttpResponse(null, { status: 200 });
      }),
      http.get(remoteDatasetUrl, ({ request }) => {
        recordRemote(request);
        return new HttpResponse(remote, {
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const response = await GET(
      request("nextstrain-viewer/Influenza-A-Virus/H3N2/HA"),
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe(remote);
    expect(remoteRequests).toEqual([
      "HEAD nextstrain-viewer/Influenza-A-Virus/H3N2/HA",
      "GET nextstrain-viewer/Influenza-A-Virus/H3N2/HA",
    ]);
  });

  it.each(["tip-frequencies", "root-sequence", "measurements"])(
    "returns an exact local fallback %s sidecar and 404 when absent",
    async (type) => {
      const body = JSON.stringify({ type });
      await writeFile(
        join(datasetDir, `Influenza-A-Virus_H3N2_HA_${type}.json`),
        body,
      );

      const hit = await GET(
        request("/nextstrain-viewer/Influenza-A-Virus/H3N2/HA/", type),
      );
      expect(hit.status).toBe(200);
      await expect(hit.text()).resolves.toBe(body);

      const miss = await GET(
        request("nextstrain-viewer/Influenza-A-Virus/H3N2/NA", type),
      );
      expect(miss.status).toBe(404);
      expect(miss.headers.get("location")).toBeNull();
    },
  );

  it("never substitutes H3N2 for the H5N1 near miss", async () => {
    await writeFile(join(datasetDir, "Influenza-A-Virus_H3N2_HA.json"), main);

    const response = await GET(
      request("nextstrain-viewer/Influenza-A-Virus/H5N1/HA"),
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).not.toContain("H3N2");
  });

  it("returns 404 when the remote dataset is absent and no local store is configured", async () => {
    delete process.env.NEXTSTRAIN_DATASET_DIR;

    const response = await GET(
      request("nextstrain-viewer/Influenza-A-Virus/H3N2/HA"),
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: "dataset not found",
    });
    expect(remoteRequests).toEqual([
      "HEAD nextstrain-viewer/Influenza-A-Virus/H3N2/HA",
    ]);
  });

  it.each(["missing", "not-a-directory"])(
    "returns 500 when the configured local fallback is %s",
    async (state) => {
      if (state === "missing")
        process.env.NEXTSTRAIN_DATASET_DIR = join(root, "missing");
      if (state === "not-a-directory") {
        const file = join(root, "file");
        await writeFile(file, "not a directory");
        process.env.NEXTSTRAIN_DATASET_DIR = file;
      }

      const response = await GET(
        request("nextstrain-viewer/Influenza-A-Virus/H3N2/HA"),
      );
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({
        error: "dataset sources unavailable",
      });
    },
  );

  it("emits a weak ETag and answers 304 Not Modified when If-None-Match matches", async () => {
    await writeFile(join(datasetDir, "Influenza-A-Virus_H3N2_HA.json"), main);

    const first = await GET(
      request("nextstrain-viewer/Influenza-A-Virus/H3N2/HA"),
    );
    const etag = first.headers.get("etag");

    expect(first.status).toBe(200);
    expect(etag).toMatch(/^W\/"[0-9a-f]{16}"$/);

    const cached = await GET(
      request("nextstrain-viewer/Influenza-A-Virus/H3N2/HA", undefined, {
        "If-None-Match": etag ?? "",
      }),
    );
    expect(cached.status).toBe(304);
    expect(cached.body).toBeNull();
    await expect(cached.text()).resolves.toBe("");
    expect(cached.headers.get("etag")).toBe(etag);
    expect(cached.headers.get("cache-control")).toBe(
      "public, max-age=300, stale-while-revalidate=3600",
    );

    const mismatch = await GET(
      request("nextstrain-viewer/Influenza-A-Virus/H3N2/HA", undefined, {
        "If-None-Match": 'W/"0000000000000000"',
      }),
    );
    expect(mismatch.status).toBe(200);
    await expect(mismatch.text()).resolves.toBe(main);
  });
});
