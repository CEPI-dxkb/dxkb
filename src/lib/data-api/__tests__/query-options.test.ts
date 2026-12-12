import { QueryClient, useQuery } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { noop } from "@/lib/utils";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { DataRepository } from "../client";
import {
  collectionQueryOptions,
  collectionStaleTimeMs,
  facetCountQueryOptions,
  memberQueryOptions,
} from "../query-options";

describe("memberQueryOptions", () => {
  it("issues a fresh HTTP request and returns the newly requested fields when the projection changes for the same ID", async () => {
    let requestCount = 0;
    server.use(
      http.get("/api/data/genome", ({ request }) => {
        requestCount += 1;
        const url = new URL(request.url);
        const fields = url.searchParams.getAll("field");
        return HttpResponse.json({
          row: fields.includes("host_name")
            ? { genome_id: "100.1", genome_name: "Projected", host_name: "Human" }
            : { genome_id: "100.1", genome_name: "Projected" },
        });
      }),
    );

    const repository = new DataRepository();
    const { result, rerender } = renderHook(
      ({ fields }: { fields: string[] }) =>
        useQuery(
          memberQueryOptions(repository, "genome", {
            id: "100.1",
            idField: "genome_id",
            fields,
          }),
        ),
      {
        wrapper: createQueryClientWrapper(),
        initialProps: { fields: ["genome_id", "genome_name"] },
      },
    );

    await waitFor(() => {
      expect(result.current.data?.row).toMatchObject({
        genome_name: "Projected",
      });
    });
    expect(result.current.data?.row).not.toHaveProperty("host_name");
    expect(requestCount).toBe(1);

    rerender({ fields: ["genome_id", "genome_name", "host_name"] });

    await waitFor(() => {
      expect(result.current.data?.row).toMatchObject({ host_name: "Human" });
    });
    expect(requestCount).toBe(2);
  });
});

describe("facetCountQueryOptions", () => {
  const scope = { keyword: "coli", pageSize: 1, fields: ["genome_id"] };

  function pendingRepository() {
    const repository = new DataRepository();
    const collection = vi
      .spyOn(repository, "collection")
      .mockImplementation(
        (_resource, _request, signal) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener("abort", () => {
              reject(signal.reason as Error);
            });
          }),
      );
    return { repository, collection };
  }

  it("aborts a shared read only once every facet waiting on it is cancelled", async () => {
    const { repository, collection } = pendingRepository();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const [status, host] = ["genome_status", "host_name"].map((field) =>
      facetCountQueryOptions(repository, "genome", scope, field),
    );
    void client.query(status).catch(noop);
    void client.query(host).catch(noop);
    await vi.waitFor(() => {
      expect(collection).toHaveBeenCalledOnce();
    });
    const [, request, signal] = collection.mock.calls[0];
    expect(request.facets).toEqual(["genome_status", "host_name"]);

    await client.cancelQueries({ queryKey: status.queryKey });
    expect(signal?.aborted).toBe(false);
    await client.cancelQueries({ queryKey: host.queryKey });
    expect(signal?.aborted).toBe(true);
  });

  it("sends nothing when every facet is cancelled before the read goes out", async () => {
    const { repository, collection } = pendingRepository();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const status = facetCountQueryOptions(
      repository,
      "genome",
      scope,
      "genome_status",
    );
    void client.query(status).catch(noop);
    await client.cancelQueries({ queryKey: status.queryKey });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(collection).not.toHaveBeenCalled();

    void client.query(status).catch(noop);
    await vi.waitFor(() => {
      expect(collection).toHaveBeenCalledOnce();
    });
    expect(collection.mock.calls[0][2]?.aborted).toBe(false);
  });

  it("gives each facet of a shared read only its own counts", async () => {
    const repository = new DataRepository();
    const collection = vi.spyOn(repository, "collection").mockResolvedValue({
      rows: [],
      total: 7,
      page: 1,
      pageSize: 1,
      facets: {
        genome_status: [{ value: "WGS", count: 3 }],
        host_name: [{ value: "Human", count: 4 }],
      },
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    const [status, host] = await Promise.all(
      ["genome_status", "host_name"].map((field) =>
        client.query(facetCountQueryOptions(repository, "genome", scope, field)),
      ),
    );

    expect(collection).toHaveBeenCalledOnce();
    expect(status.facets).toEqual({
      genome_status: [{ value: "WGS", count: 3 }],
    });
    expect(host.facets).toEqual({ host_name: [{ value: "Human", count: 4 }] });
    expect(status.total).toBe(7);
  });

  it("marks facet counts fresh for 60 seconds", () => {
    const options = facetCountQueryOptions(
      new DataRepository(),
      "genome",
      scope,
      "genome_status",
    );
    expect(options.staleTime).toBe(60_000);
    expect(options.staleTime).toBe(collectionStaleTimeMs);
  });

  it("marks collection reads fresh for 60 seconds", () => {
    const options = collectionQueryOptions(new DataRepository(), "genome", {
      fields: ["genome_id"],
    });
    expect(options.staleTime).toBe(60_000);
    expect(options.staleTime).toBe(collectionStaleTimeMs);
  });
});
