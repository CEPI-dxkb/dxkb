import { http, HttpResponse } from "msw";

import {
  fetchGenomeSuggestions,
  fetchGenomesByIds,
  getGenomeIdsFromGroup,
  maxViralValidationIdsPerRequest,
  validateViralGenomes,
  fetchGenomeGroupMembers,
  formatInvalidGenomeGroupMessage,
} from "@/lib/services/genome";
import { server } from "@/test-helpers/msw-server";

/**
 * Aborts as a browser page does, with the page's own `DOMException`: under
 * jsdom, Node's fetch would otherwise reject with a `DOMException` from
 * another realm, which no browser produces.
 */
function abortFromPage(controller: AbortController): void {
  controller.abort(new DOMException("The operation was aborted.", "AbortError"));
}

describe("genome service", () => {
  describe("fetchGenomeSuggestions", () => {
    it("returns results on successful fetch", async () => {
      const mockResults = [
        { genome_id: "g1", genome_name: "Genome 1" },
        { genome_id: "g2", genome_name: "Genome 2" },
      ];
      let capturedUrl = "";
      server.use(
        http.get("/api/services/genome/search", ({ request }) => {
          capturedUrl = request.url;
          return HttpResponse.json({ results: mockResults });
        }),
      );

      const result = await fetchGenomeSuggestions("test query");

      expect(result).toEqual(mockResults);
      const params = new URL(capturedUrl).searchParams;
      expect(params.get("q")).toBe("test query");
      expect(params.get("limit")).toBe("25");
    });

    it("throws on HTTP error", async () => {
      server.use(
        http.get("/api/services/genome/search", () =>
          HttpResponse.json({ error: "Server error" }, { status: 500 }),
        ),
      );

      await expect(fetchGenomeSuggestions("fail")).rejects.toThrow(
        "Server error",
      );
    });

    it("returns empty array on AbortError", async () => {
      const controller = new AbortController();
      server.use(
        http.get("/api/services/genome/search", ({ request }) => {
          abortFromPage(controller);
          // Answer only once the abort reaches the request: a dropped signal leaves the call hanging.
          return new Promise<Response>((resolve) => {
            const answer = () => {
              resolve(HttpResponse.json({ results: [{ genome_id: "g1" }] }));
            };
            if (request.signal.aborted) answer();
            request.signal.addEventListener("abort", answer);
          });
        }),
      );

      const result = await fetchGenomeSuggestions("aborted", {
        signal: controller.signal,
      });

      expect(result).toEqual([]);
    });
  });

  describe("fetchGenomesByIds", () => {
    it("returns empty array when given empty ids", async () => {
      let handlerCalled = false;
      server.use(
        http.post("/api/services/genome/by-ids", () => {
          handlerCalled = true;
          return HttpResponse.json({ results: [] });
        }),
      );

      const result = await fetchGenomesByIds([]);

      expect(result).toEqual([]);
      expect(handlerCalled).toBe(false);
    });

    it("deduplicates ids before sending", async () => {
      let capturedBody: { genome_ids?: string[] } = {};
      const mockResults = [{ genome_id: "g1", genome_name: "Genome 1" }];
      server.use(
        http.post("/api/services/genome/by-ids", async ({ request }) => {
          capturedBody = (await request.json()) as typeof capturedBody;
          return HttpResponse.json({ results: mockResults });
        }),
      );

      await fetchGenomesByIds(["g1", "g1", "g2", "g2"]);

      expect(capturedBody.genome_ids).toEqual(["g1", "g2"]);
    });

    it("returns results on success", async () => {
      const mockResults = [
        { genome_id: "g1", genome_name: "Genome 1" },
        { genome_id: "g2", genome_name: "Genome 2" },
      ];
      server.use(
        http.post("/api/services/genome/by-ids", () => {
          return HttpResponse.json({ results: mockResults });
        }),
      );

      const result = await fetchGenomesByIds(["g1", "g2"]);

      expect(result).toEqual(mockResults);
    });

    it("throws on HTTP error", async () => {
      server.use(
        http.post("/api/services/genome/by-ids", () =>
          HttpResponse.json({ error: "Not found" }, { status: 404 }),
        ),
      );

      await expect(fetchGenomesByIds(["g1"])).rejects.toThrow("Not found");
    });

    describe("with more ids than one request can return", () => {
      const genomeIdsOf = (count: number): string[] =>
        Array.from({ length: count }, (_, index) => String(1000 + index));

      /**
       * Answers as the real route does: one row per id, but never more than
       * 100 rows per call (its `limit(Math.min(ids.length, 100))`).
       */
      function answerLikeTheRoute(): { requests: string[][] } {
        const requests: string[][] = [];
        server.use(
          http.post("/api/services/genome/by-ids", async ({ request }) => {
            const body = (await request.json()) as { genome_ids?: string[] };
            const ids = body.genome_ids ?? [];
            requests.push(ids);
            return HttpResponse.json({
              results: ids.slice(0, 100).map((genomeId) => ({
                genome_id: genomeId,
                genome_name: `Genome ${genomeId}`,
              })),
            });
          }),
        );
        return { requests };
      }

      it("returns every genome of a 250-id lookup, in input order, over three requests", async () => {
        const genomeIds = genomeIdsOf(250);
        const { requests } = answerLikeTheRoute();

        const result = await fetchGenomesByIds(genomeIds);

        expect(result.map((genome) => genome.genome_id)).toEqual(genomeIds);
        expect(requests.map((ids) => ids.length)).toEqual([100, 100, 50]);
        expect(requests.flat()).toEqual(genomeIds);
      });

      it("keeps a lookup of 100 ids or fewer to one request", async () => {
        const genomeIds = genomeIdsOf(100);
        const { requests } = answerLikeTheRoute();

        const result = await fetchGenomesByIds(genomeIds);

        expect(requests).toEqual([genomeIds]);
        expect(result).toHaveLength(100);
      });

      it("starts a second request at the 101st id", async () => {
        const genomeIds = genomeIdsOf(101);
        const { requests } = answerLikeTheRoute();

        const result = await fetchGenomesByIds(genomeIds);

        expect(requests).toEqual([genomeIds.slice(0, 100), genomeIds.slice(100)]);
        expect(result.map((genome) => genome.genome_id)).toEqual(genomeIds);
      });

      it("sends a duplicated id once, even when its copies fall in different requests", async () => {
        const genomeIds = genomeIdsOf(120);
        const { requests } = answerLikeTheRoute();

        const result = await fetchGenomesByIds([
          ...genomeIds,
          ...genomeIds.slice(0, 30),
        ]);

        expect(requests.map((ids) => ids.length)).toEqual([100, 20]);
        expect(requests.flat()).toEqual(genomeIds);
        expect(result.map((genome) => genome.genome_id)).toEqual(genomeIds);
      });

      it("sends the requested fields with every request", async () => {
        const bodies: { fields?: string[] }[] = [];
        server.use(
          http.post("/api/services/genome/by-ids", async ({ request }) => {
            bodies.push((await request.json()) as { fields?: string[] });
            return HttpResponse.json({ results: [] });
          }),
        );

        await fetchGenomesByIds(genomeIdsOf(150), { fields: ["taxon_id"] });

        expect(bodies).toHaveLength(2);
        expect(bodies.map((body) => body.fields)).toEqual([
          ["taxon_id"],
          ["taxon_id"],
        ]);
      });

      it("rejects with the failing request's message when one request fails, never a partial list", async () => {
        const genomeIds = genomeIdsOf(250);
        server.use(
          http.post("/api/services/genome/by-ids", async ({ request }) => {
            const body = (await request.json()) as { genome_ids?: string[] };
            const ids = body.genome_ids ?? [];
            if (ids.includes(genomeIds[150])) {
              return HttpResponse.json(
                { error: "BV-BRC genome lookup failed: 503 Service Unavailable" },
                { status: 503 },
              );
            }
            return HttpResponse.json({
              results: ids.map((genomeId) => ({
                genome_id: genomeId,
                genome_name: `Genome ${genomeId}`,
              })),
            });
          }),
        );

        await expect(fetchGenomesByIds(genomeIds)).rejects.toThrow(
          "BV-BRC genome lookup failed: 503 Service Unavailable",
        );
      });

      it("keeps at most four requests in flight for a long lookup", async () => {
        const genomeIds = genomeIdsOf(1000);
        let inFlight = 0;
        let peak = 0;
        server.use(
          http.post("/api/services/genome/by-ids", async ({ request }) => {
            const body = (await request.json()) as { genome_ids?: string[] };
            inFlight += 1;
            peak = Math.max(peak, inFlight);
            await new Promise((resolve) => setTimeout(resolve, 5));
            inFlight -= 1;
            return HttpResponse.json({
              results: (body.genome_ids ?? []).map((genomeId) => ({ genome_id: genomeId })),
            });
          }),
        );

        const result = await fetchGenomesByIds(genomeIds);

        expect(result.map((genome) => genome.genome_id)).toEqual(genomeIds);
        expect(peak).toBe(4);
      });

      it("starts no further request once one has failed", async () => {
        let requests = 0;
        server.use(
          http.post("/api/services/genome/by-ids", () => {
            requests += 1;
            return HttpResponse.json(
              { error: "BV-BRC genome lookup failed: 503 Service Unavailable" },
              { status: 503 },
            );
          }),
        );

        await expect(fetchGenomesByIds(genomeIdsOf(1000))).rejects.toThrow(
          "BV-BRC genome lookup failed: 503 Service Unavailable",
        );
        expect(requests).toBe(4);
      });

      it("returns an empty array when the caller aborts", async () => {
        const controller = new AbortController();
        server.use(
          http.post("/api/services/genome/by-ids", ({ request }) => {
            abortFromPage(controller);
            // Answer only once the abort reaches the request: a dropped signal leaves the call hanging.
            return new Promise<Response>((resolve) => {
              const answer = () => {
                resolve(HttpResponse.json({ results: [{ genome_id: "1000" }] }));
              };
              if (request.signal.aborted) answer();
              request.signal.addEventListener("abort", answer);
            });
          }),
        );

        const result = await fetchGenomesByIds(genomeIdsOf(250), {
          signal: controller.signal,
        });

        expect(result).toEqual([]);
      });
    });
  });

  describe("getGenomeIdsFromGroup", () => {
    it("returns empty array for empty path", async () => {
      let handlerCalled = false;
      server.use(
        http.post("/api/services/workspace", () => {
          handlerCalled = true;
          return HttpResponse.json({});
        }),
      );

      const result = await getGenomeIdsFromGroup("");

      expect(result).toEqual([]);
      expect(handlerCalled).toBe(false);
    });

    it("decodes JSON string data and returns genome ids", async () => {
      const groupData = JSON.stringify({
        id_list: { genome_id: ["g1", "g2", "g3"] },
      });
      let capturedBody: { method?: string; params?: [{ objects?: string[] }] } =
        {};
      server.use(
        http.post("/api/services/workspace", async ({ request }) => {
          capturedBody = (await request.json()) as typeof capturedBody;
          return HttpResponse.json({
            result: [[["metadata-placeholder", groupData]]],
          });
        }),
      );

      const result = await getGenomeIdsFromGroup("/user/mygroup");

      expect(result).toEqual(["g1", "g2", "g3"]);
      expect(capturedBody.method).toBe("Workspace.get");
      expect(capturedBody.params?.[0].objects).toEqual(["/user/mygroup"]);
    });

    it("returns genome ids from base64 encoded data", async () => {
      const groupJson = JSON.stringify({
        id_list: { genome_id: ["b64-g1", "b64-g2"] },
      });
      const base64Data = Buffer.from(groupJson).toString("base64");
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [[["metadata-placeholder", base64Data]]],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup("/user/encoded-group");

      expect(result).toEqual(["b64-g1", "b64-g2"]);
    });

    it("passes object data through as-is", async () => {
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [[["metadata", { id_list: { genome_id: ["obj-g1"] } }]]],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup("/user/obj-group");

      expect(result).toEqual(["obj-g1"]);
    });

    it.each([
      [
        "decoded data has no id_list",
        { some_other_field: "value" },
        "/user/empty-group",
      ],
      [
        "id_list has no genome_id",
        { id_list: { feature_id: ["f1"] } },
        "/user/no-genomes",
      ],
    ])("returns empty array when %s", async (_label, decoded, path) => {
      const groupData = JSON.stringify(decoded);
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [[["metadata", groupData]]],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup(path);

      expect(result).toEqual([]);
    });

    it("filters non-string entries from genome_id array", async () => {
      const groupData = JSON.stringify({
        id_list: { genome_id: ["g1", 123, null, "g2", undefined] },
      });
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [[["metadata", groupData]]],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup("/user/mixed-group");

      expect(result).toEqual(["g1", "g2"]);
    });

    it("splits a genome_id stored as one comma-separated string", async () => {
      const groupData = JSON.stringify({
        name: "Haemophilus_influenzae_ampicillin_resistance",
        id_list: { genome_id: "727.1572,727.1525, 727.1554,," },
      });
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [[["metadata", groupData]]],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup("/user/string-group");

      expect(result).toEqual(["727.1572", "727.1525", "727.1554"]);
    });

    it("returns empty array when genome_id is neither a list nor a string", async () => {
      const groupData = JSON.stringify({ id_list: { genome_id: { a: 1 } } });
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [[["metadata", groupData]]],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup("/user/odd-group");

      expect(result).toEqual([]);
    });

    it("throws on HTTP error", async () => {
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({ error: "Server error" }, { status: 500 }),
        ),
      );

      await expect(getGenomeIdsFromGroup("/user/fail")).rejects.toThrow(
        "Server error",
      );
    });

    it("throws when workspace response entry is null", async () => {
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({ result: [null] }),
        ),
      );

      await expect(getGenomeIdsFromGroup("/user/bad-response")).rejects.toThrow(
        "Invalid workspace response for genome group",
      );
    });

    it("returns empty array on AbortError", async () => {
      const controller = new AbortController();
      server.use(
        http.post("/api/services/workspace", () => {
          return new HttpResponse(
            new ReadableStream({
              start(stream) {
                stream.enqueue(new TextEncoder().encode('{"result":[[["meta",'));
                // Abort once the response has been delivered and its body is being read. MSW does not tie the
                // request signal to a mocked body, so fail the stream with the abort as the browser does.
                setTimeout(() => {
                  abortFromPage(controller);
                  stream.error(controller.signal.reason);
                }, 0);
              },
            }),
            { headers: { "Content-Type": "application/json" } },
          );
        }),
      );

      const result = await getGenomeIdsFromGroup("/user/aborted", {
        signal: controller.signal,
      });

      expect(result).toEqual([]);
    });

    it("sends the caller's signal, so an abort ends a request still waiting for its response", async () => {
      const controller = new AbortController();
      let requestSignal: AbortSignal | undefined;
      let started!: () => void;
      const requestStarted = new Promise<void>((resolve) => {
        started = resolve;
      });
      server.use(
        http.post("/api/services/workspace", async ({ request }) => {
          requestSignal = request.signal;
          started();
          // Answers only if the request is aborted, which only happens when
          // the service passed the caller's signal to fetch.
          await new Promise<void>((resolve) => {
            request.signal.addEventListener("abort", () => { resolve(); });
          });
          return HttpResponse.json({ result: [] });
        }),
      );

      const pending = getGenomeIdsFromGroup("/user/slow", {
        signal: controller.signal,
      });
      await requestStarted;
      abortFromPage(controller);

      await expect(pending).resolves.toEqual([]);
      expect(requestSignal?.aborted).toBe(true);
    });

    it("handles container-as-object with metadata/data format", async () => {
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [
              [
                {
                  metadata: "meta-info",
                  data: JSON.stringify({ id_list: { genome_id: ["md-g1"] } }),
                },
              ],
            ],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup("/user/md-format");

      expect(result).toEqual(["md-g1"]);
    });

    it("handles first-value-in-object format", async () => {
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json({
            result: [
              {
                "/user/group": [
                  [
                    "metadata",
                    JSON.stringify({ id_list: { genome_id: ["fv-g1"] } }),
                  ],
                ],
              },
            ],
          }),
        ),
      );

      const result = await getGenomeIdsFromGroup("/user/fv-format");

      expect(result).toEqual(["fv-g1"]);
    });
  });

  describe("fetchGenomeGroupMembers", () => {
    it("returns empty array for empty path", async () => {
      let handlerCalled = false;
      server.use(
        http.post("/api/services/workspace", () => {
          handlerCalled = true;
          return HttpResponse.json({});
        }),
      );

      const result = await fetchGenomeGroupMembers("");

      expect(result).toEqual([]);
      expect(handlerCalled).toBe(false);
    });

    it("fetches workspace data then genome metadata", async () => {
      const groupData = JSON.stringify({
        id_list: { genome_id: ["g1", "g2"] },
      });
      let fetchCount = 0;
      server.use(
        http.post("/api/services/workspace", () => {
          fetchCount++;
          return HttpResponse.json({
            result: [[["metadata", groupData]]],
          });
        }),
        http.post("/api/services/genome/by-ids", () => {
          fetchCount++;
          return HttpResponse.json({
            results: [
              { genome_id: "g1", genome_name: "Genome 1" },
              { genome_id: "g2", genome_name: "Genome 2" },
            ],
          });
        }),
      );

      const result = await fetchGenomeGroupMembers("/user/group");

      expect(result).toEqual([
        { genome_id: "g1", genome_name: "Genome 1" },
        { genome_id: "g2", genome_name: "Genome 2" },
      ]);
      expect(fetchCount).toBe(2);
    });

    it("throws the upstream message from the workspace proxy's error shape", async () => {
      server.use(
        http.post("/api/services/workspace", () =>
          HttpResponse.json(
            {
              error: "BV-BRC API error: 500 Internal Server Error",
              apiResponse: { code: -32603, message: "_ERROR_User lacks permission_ERROR_" },
            },
            { status: 500 },
          ),
        ),
      );

      await expect(fetchGenomeGroupMembers("/user/group")).rejects.toThrow(
        /^User lacks permission$/,
      );
    });

    it("returns empty array on AbortError", async () => {
      vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
        new DOMException("The operation was aborted.", "AbortError"),
      );

      const result = await fetchGenomeGroupMembers("/user/aborted");

      expect(result).toEqual([]);
    });
  });

  describe("formatInvalidGenomeGroupMessage", () => {
    it("lists each error under alpha's heading", () => {
      expect(
        formatInvalidGenomeGroupMessage({
          kingdom_error:
            "Invalid Superkingdom: only virus genomes are permitted\nFirst occurrence for genome_id: 727.1572",
          contigs_error:
            "Error: only 1 contig is permitted\nFirst occurrence for genome_id: 727.1525",
        }),
      ).toBe(
        [
          "This looks like an invalid genome group. The following errors were found:",
          "- Invalid Superkingdom: only virus genomes are permitted",
          "First occurrence for genome_id: 727.1572",
          "- Error: only 1 contig is permitted",
          "First occurrence for genome_id: 727.1525",
        ].join("\n"),
      );
    });

    it("explains what a valid group needs when no error was named", () => {
      expect(formatInvalidGenomeGroupMessage({})).toBe(
        "Invalid genome group. Please check that all genomes are viruses with single contigs.",
      );
    });
  });

  describe("validateViralGenomes", () => {
    it("returns allValid true for empty ids", async () => {
      let handlerCalled = false;
      server.use(
        http.post("/api/services/genome/validate-viral", () => {
          handlerCalled = true;
          return HttpResponse.json({});
        }),
      );

      const result = await validateViralGenomes([]);

      expect(result).toEqual({ allValid: true, errors: {}, results: [] });
      expect(handlerCalled).toBe(false);
    });

    it("detects kingdom_error for non-Viruses superkingdom", async () => {
      const mockResults = [
        {
          genome_id: "g1",
          superkingdom: "Bacteria",
          contigs: 1,
          genome_length: 1000,
        },
      ];
      server.use(
        http.post("/api/services/genome/validate-viral", () =>
          HttpResponse.json({ results: mockResults }),
        ),
      );

      const result = await validateViralGenomes(["g1"]);

      expect(result.allValid).toBe(false);
      expect(result.errors.kingdom_error).toBe(
        "Invalid Superkingdom: only virus genomes are permitted\nFirst occurrence for genome_id: g1",
      );
    });

    it("detects contigs_error for multi-contig genomes", async () => {
      const mockResults = [
        {
          genome_id: "g1",
          superkingdom: "Viruses",
          contigs: 5,
          genome_length: 1000,
        },
      ];
      server.use(
        http.post("/api/services/genome/validate-viral", () =>
          HttpResponse.json({ results: mockResults }),
        ),
      );

      const result = await validateViralGenomes(["g1"]);

      expect(result.allValid).toBe(false);
      expect(result.errors.contigs_error).toBe(
        "Error: only 1 contig is permitted\nFirst occurrence for genome_id: g1",
      );
    });

    it("detects genomelength_error for genomes exceeding max length", async () => {
      const mockResults = [
        {
          genome_id: "g1",
          superkingdom: "Viruses",
          contigs: 1,
          genome_length: 500000,
        },
      ];
      server.use(
        http.post("/api/services/genome/validate-viral", () =>
          HttpResponse.json({ results: mockResults }),
        ),
      );

      const result = await validateViralGenomes(["g1"]);

      expect(result.allValid).toBe(false);
      expect(result.errors.genomelength_error).toBe(
        "Error: genome exceeds maximum length 250000\nFirst occurrence for genome_id: g1",
      );
    });

    it("rejects incomplete validation results", async () => {
      server.use(
        http.post("/api/services/genome/validate-viral", () =>
          HttpResponse.json({
            results: [
              {
                genome_id: "g1",
                superkingdom: "Viruses",
                contigs: 1,
                genome_length: 1000,
              },
            ],
          }),
        ),
      );

      const result = await validateViralGenomes(["g1", "g2"]);

      expect(result.allValid).toBe(false);
      expect(result.errors.missing_genomes_error).toContain("g2");
    });

    it.each([
      [
        "missing contig or length metadata",
        { genome_id: "g1", superkingdom: "Viruses" },
      ],
      [
        "null contig and length metadata",
        {
          genome_id: "g1",
          superkingdom: "Viruses",
          contigs: null,
          genome_length: null,
        },
      ],
    ])("rejects %s", async (_label, genome) => {
      server.use(
        http.post("/api/services/genome/validate-viral", () =>
          HttpResponse.json({
            results: [genome],
          }),
        ),
      );

      const result = await validateViralGenomes(["g1"]);

      expect(result.allValid).toBe(false);
      expect(result.errors.missing_metadata_error).toContain("g1");
    });

    it("detects missing_superkingdom when superkingdom is absent", async () => {
      const mockResults = [
        { genome_id: "g1", contigs: 1, genome_length: 1000 },
      ];
      server.use(
        http.post("/api/services/genome/validate-viral", () =>
          HttpResponse.json({ results: mockResults }),
        ),
      );

      const result = await validateViralGenomes(["g1"]);

      expect(result.allValid).toBe(false);
      expect(result.errors.missing_superkingdom).toContain(
        "Missing superkingdom",
      );
      expect(result.errors.missing_superkingdom).toContain("g1");
    });

    it("sends a single request when ids fit in one batch", async () => {
      const requestBodies: string[][] = [];
      server.use(
        http.post(
          "/api/services/genome/validate-viral",
          async ({ request }) => {
            const body = (await request.json()) as { genome_ids?: string[] };
            requestBodies.push(body.genome_ids ?? []);
            return HttpResponse.json({ results: [] });
          },
        ),
      );

      await validateViralGenomes(
        Array.from({ length: maxViralValidationIdsPerRequest }, (_, index) =>
          String(index),
        ),
      );

      expect(requestBodies).toHaveLength(1);
      expect(requestBodies[0]).toHaveLength(maxViralValidationIdsPerRequest);
    });

    // An unbatched 5,000-id call built a ~50KB URL the upstream data API
    // rejects.
    it("chunks large id lists and merges the results", async () => {
      const genomeIds = Array.from({ length: 1050 }, (_, index) =>
        String(index),
      );
      const requestBatches: string[][] = [];
      server.use(
        http.post(
          "/api/services/genome/validate-viral",
          async ({ request }) => {
            const body = (await request.json()) as { genome_ids?: string[] };
            const batch = body.genome_ids ?? [];
            requestBatches.push(batch);
            return HttpResponse.json({
              results: batch.map((genomeId) => ({
                genome_id: genomeId,
                superkingdom: "Viruses",
                contigs: 1,
                genome_length: 1000,
              })),
            });
          },
        ),
      );

      const result = await validateViralGenomes(genomeIds);

      expect(requestBatches).toHaveLength(
        Math.ceil(genomeIds.length / maxViralValidationIdsPerRequest),
      );
      expect(
        requestBatches.every(
          (batch) => batch.length <= maxViralValidationIdsPerRequest,
        ),
      ).toBe(true);
      expect(requestBatches.flat()).toEqual(genomeIds);
      expect(result.allValid).toBe(true);
      expect(result.errors).toEqual({});
      expect(result.results.map((genome) => genome.genome_id)).toEqual(
        genomeIds,
      );
    });

    it("reports genomes missing from any batch", async () => {
      const genomeIds = Array.from({ length: 450 }, (_, index) =>
        String(index),
      );
      server.use(
        http.post(
          "/api/services/genome/validate-viral",
          async ({ request }) => {
            const body = (await request.json()) as { genome_ids?: string[] };
            const batch = body.genome_ids ?? [];
            return HttpResponse.json({
              results: batch.slice(0, -1).map((genomeId) => ({
                genome_id: genomeId,
                superkingdom: "Viruses",
                contigs: 1,
                genome_length: 1000,
              })),
            });
          },
        ),
      );

      const result = await validateViralGenomes(genomeIds);

      expect(result.allValid).toBe(false);
      expect(result.errors.missing_genomes_error).toContain("3 genomes");
      expect(result.errors.missing_genomes_error).toContain("199");
    });

    it("flags a bad genome that only appears in a later batch", async () => {
      const genomeIds = Array.from({ length: 300 }, (_, index) =>
        String(index),
      );
      server.use(
        http.post(
          "/api/services/genome/validate-viral",
          async ({ request }) => {
            const body = (await request.json()) as { genome_ids?: string[] };
            return HttpResponse.json({
              results: (body.genome_ids ?? []).map((genomeId) => ({
                genome_id: genomeId,
                superkingdom: genomeId === "299" ? "Bacteria" : "Viruses",
                contigs: 1,
                genome_length: 1000,
              })),
            });
          },
        ),
      );

      const result = await validateViralGenomes(genomeIds);

      expect(result.allValid).toBe(false);
      expect(result.errors.kingdom_error).toContain("299");
    });

    it("propagates a failure from any batch", async () => {
      let callCount = 0;
      server.use(
        http.post("/api/services/genome/validate-viral", () => {
          callCount += 1;
          return callCount === 2
            ? HttpResponse.json(
                { error: "BV-BRC genome validation failed: 502 Bad Gateway" },
                { status: 502 },
              )
            : HttpResponse.json({ results: [] });
        }),
      );

      await expect(
        validateViralGenomes(
          Array.from({ length: 400 }, (_, index) => String(index)),
        ),
      ).rejects.toThrow("BV-BRC genome validation failed: 502 Bad Gateway");
    });
  });
});
