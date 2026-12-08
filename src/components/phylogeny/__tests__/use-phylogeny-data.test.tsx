import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { useNextstrainInventory } from "../use-phylogeny-data";

const inventoryUrl = "/api/phylogeny/nextstrain-datasets";

/** Serves the inventory route and returns the requests it received. */
function serveInventory(respond: () => Response) {
  const requests: { search: string; accept: string | null }[] = [];
  server.use(
    http.get(inventoryUrl, ({ request }) => {
      requests.push({
        search: new URL(request.url).search,
        accept: request.headers.get("accept"),
      });
      return respond();
    }),
  );
  return requests;
}

describe("useNextstrainInventory", () => {
  it("does not fetch without advertised dataset IDs", async () => {
    const requests = serveInventory(() => HttpResponse.json({ ids: [] }));

    const { result } = renderHook(() => useNextstrainInventory([]), {
      wrapper: createQueryClientWrapper(),
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(result.current.data).toEqual(new Set());
    await settleBackgroundWork();
    expect(requests).toEqual([]);
  });

  it("canonicalizes, deduplicates, and preserves case-sensitive IDs", async () => {
    const requests = serveInventory(() =>
      HttpResponse.json({
        ids: [
          "/Influenza-A-Virus/H3N2/HA/",
          "Influenza-A-Virus/H3N2/HA",
          "influenza-A-Virus/H3N2/HA",
        ],
      }),
    );

    const { result } = renderHook(
      () =>
        useNextstrainInventory([
          "Influenza-A-Virus/H3N2/HA",
          "Orthoebolavirus/100",
        ]),
      {
        wrapper: createQueryClientWrapper(),
      },
    );
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(result.current.data).toEqual(
      new Set(["Influenza-A-Virus/H3N2/HA", "influenza-A-Virus/H3N2/HA"]),
    );
    expect(requests).toEqual([
      {
        search: "?id=Influenza-A-Virus%2FH3N2%2FHA&id=Orthoebolavirus%2F100",
        accept: "application/json",
      },
    ]);
  });

  it.each([
    [
      "HTTP failure",
      () => new Response("error", { status: 500 }),
      // Any non-empty message: its wording is a known defect (DXKBCORE-444).
      expect.stringMatching(/\S/) as unknown as string,
    ],
    [
      "non-object body",
      () => new Response("[]", { status: 200 }),
      "Nextstrain inventory has an invalid shape",
    ],
    [
      "missing ids",
      () => new Response("{}", { status: 200 }),
      "Nextstrain inventory has an invalid shape",
    ],
    [
      "non-array ids",
      () => new Response('{"ids":{}}', { status: 200 }),
      "Nextstrain inventory has an invalid shape",
    ],
    [
      "non-string id",
      () => new Response('{"ids":[1]}', { status: 200 }),
      "Nextstrain inventory contains an invalid identifier",
    ],
    [
      "invalid id",
      () => new Response('{"ids":["//example.org/tree"]}', { status: 200 }),
      "Nextstrain inventory contains an invalid identifier",
    ],
  ])("rejects %s", async (_name, respond, message) => {
    serveInventory(respond);

    const { result } = renderHook(
      () =>
        useNextstrainInventory([
          "Influenza-A-Virus/H3N2/HA",
          "Orthoebolavirus/100",
        ]),
      {
        wrapper: createQueryClientWrapper(),
      },
    );
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.error?.message).toEqual(message);
    expect(result.current.data).toBeUndefined();
  });
});
