import { readFileSync } from "node:fs";
import { join } from "node:path";
import { http, HttpResponse } from "msw";
import {
  makeRouteContext,
  mockNextRequest,
} from "@/test-helpers/api-route-helpers";
import { server } from "@/test-helpers/msw-server";
import { parseCepiNews } from "@/lib/cepi-news";
import { e2eCepiNewsItems } from "@/lib/e2e-fixtures/cepi-news";
import { e2eRcsbEntryIds } from "@/lib/e2e-fixtures/rcsb-entry-ids";
import { genomeDownloadTsv } from "@/lib/e2e-fixtures/downloads";
import {
  brucellaPpiTotal,
  e2eNoExperimentsTaxonId,
  findOrganismSummaryRecord,
  findTaxonGenomeCount,
  noCountyTaxonId,
} from "@/lib/e2e-fixtures/records";
import {
  experimentalStructureRql,
  fetchExperimentalStructureCount,
} from "@/lib/services/organisms/structure-count";
import { tabAvailabilityQueries } from "@/lib/taxon-view/tab-availability";
import { buildUserSearchQuery } from "@/lib/users/user-search";
import { DELETE, GET, POST, PUT } from "../route";

interface RouteContext {
  params: Promise<{ path: string[] }>;
}

function ctx(path: string[]): RouteContext {
  return makeRouteContext({ path });
}

interface SolrPivotEntry {
  field: string;
  value: string | number;
  pivot?: SolrPivotEntry[];
  count?: number;
}

interface SolrFacetBody {
  facet_counts: {
    facet_fields: Record<string, (string | number)[]>;
    facet_pivot: Record<string, SolrPivotEntry[]>;
  };
}

const originalMockEnabled = process.env.E2E_MOCK_ENABLED;
const originalWebsiteApiUrl = process.env.BVBRC_WEBSITE_API_URL;

afterEach(() => {
  if (originalMockEnabled === undefined) {
    delete process.env.E2E_MOCK_ENABLED;
  } else {
    process.env.E2E_MOCK_ENABLED = originalMockEnabled;
  }
  if (originalWebsiteApiUrl === undefined) {
    delete process.env.BVBRC_WEBSITE_API_URL;
  } else {
    process.env.BVBRC_WEBSITE_API_URL = originalWebsiteApiUrl;
  }
});

describe("api/e2e-mock catch-all — guard", () => {
  it.each(["0", "", "true", "false"])(
    "returns 404 when E2E_MOCK_ENABLED is %p (anything other than '1')",
    async (flag) => {
      process.env.E2E_MOCK_ENABLED = flag;

      const getResp = await GET(
        mockNextRequest({ url: "http://localhost:3020/api/e2e-mock/foo" }),
        ctx(["foo"]),
      );
      expect(getResp.status).toBe(404);
      expect((await getResp.json()) as unknown).toEqual({
        error: "Mock endpoint disabled",
      });

      const postResp = await POST(
        mockNextRequest({
          method: "POST",
          body: { method: "x" },
          url: "http://localhost:3020/api/e2e-mock/foo",
        }),
        ctx(["foo"]),
      );
      expect(postResp.status).toBe(404);
    },
  );
});

describe("api/e2e-mock catch-all — enabled", () => {
  beforeEach(() => {
    process.env.E2E_MOCK_ENABLED = "1";
  });

  it("answers the GoWe workflow list and a submit, in GoWe's envelope", async () => {
    const workflows = await GET(
      mockNextRequest({ url: "http://localhost:3020/api/e2e-mock/gowe/workflows?limit=100&offset=0" }),
      ctx(["gowe", "workflows"]),
    );
    const list = (await workflows.json()) as {
      data: { workflows: { id: string; name: string }[] };
      pagination: { has_more: boolean };
    };
    expect(list.data.workflows.map((w) => w.name)).toEqual(["vaxpipe", "vaxpipe"]);
    expect(list.pagination.has_more).toBe(false);

    const submitted = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/gowe/submissions",
        body: { workflow_id: "wf_e2e" },
      }),
      ctx(["gowe", "submissions"]),
    );
    const accepted = (await submitted.json()) as { data: { id: string } };
    expect(accepted.data.id).toBe("sub_e2e0001");
  });

  it("fails closed on any other GoWe path", async () => {
    const response = await GET(
      mockNextRequest({ url: "http://localhost:3020/api/e2e-mock/gowe/workers" }),
      ctx(["gowe", "workers"]),
    );
    expect(response.status).toBe(400);
  });

  it("serves the CEPI news page as HTML that parseCepiNews reads", async () => {
    const response = await GET(
      mockNextRequest({ url: "http://localhost:3020/api/e2e-mock/cepi-news" }),
      ctx(["cepi-news"]),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/html");
    const items = parseCepiNews(await response.text(), 100);
    expect(items.map((item) => item.title)).toEqual(
      e2eCepiNewsItems.map((item) => item.title),
    );
  });

  it("serves RCSB's entry list for the PDB ID box", async () => {
    const response = await GET(
      mockNextRequest({ url: "http://localhost:3020/api/e2e-mock/rcsb-entry-ids" }),
      ctx(["rcsb-entry-ids"]),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(e2eRcsbEntryIds);
  });

  describe("GoWe run fixtures", () => {
    interface GoweBody {
      status: string;
      request_id: string;
      timestamp: string;
      data: unknown;
      pagination?: {
        total: number;
        limit: number;
        offset: number;
        has_more: boolean;
      };
      error?: { code: string; message: string };
    }

    async function goweCall(
      method: "GET" | "PUT",
      pathWithQuery: string,
    ): Promise<{ status: number; body: GoweBody }> {
      const [path = ""] = pathWithQuery.split("?");
      const response = await (method === "GET" ? GET : PUT)(
        mockNextRequest({
          method,
          url: `http://localhost:3020/api/e2e-mock/${pathWithQuery}`,
        }),
        ctx(path.split("/")),
      );
      return { status: response.status, body: (await response.json()) as GoweBody };
    }

    const runs = [
      ["sub_e2e0001", "RUNNING", ""],
      ["sub_e2e_running", "RUNNING", ""],
      ["sub_e2e_failed", "FAILED", ""],
      ["sub_e2e_completed", "COMPLETED", "delivered"],
      ["sub_e2e_delivering", "COMPLETED", "uploading"],
      ["sub_e2e_upload_failed", "FAILED", "upload_failed"],
      ["sub_e2e_nulloutputs", "COMPLETED", "delivered"],
      ["sub_e2e_cancelled", "CANCELLED", ""],
    ] as const;

    it.each(runs)(
      "GET submissions/%s answers the run as %s, in GoWe's envelope",
      async (id, state, outputState) => {
        const { status, body } = await goweCall("GET", `gowe/submissions/${id}`);

        expect(status).toBe(200);
        expect(body).toMatchObject({
          status: "ok",
          request_id: expect.any(String) as unknown,
          timestamp: expect.any(String) as unknown,
          data: {
            id,
            state,
            output_state: outputState,
            workflow_name: "vaxpipe",
            submitted_by: "e2e-test-user@patricbrc.org",
          },
        });
      },
    );

    it.each(runs)(
      "GET submissions/%s/timing answers the timing report of the run",
      async (id, state) => {
        const { status, body } = await goweCall(
          "GET",
          `gowe/submissions/${id}/timing?include_children=true`,
        );

        expect(status).toBe(200);
        expect(body.data).toMatchObject({
          submission: { id, state },
          steps: expect.any(Array) as unknown,
          tasks: expect.any(Array) as unknown,
          children: expect.any(Array) as unknown,
        });
      },
    );

    it("leaves the sub-workflow reports out of a timing read that does not ask for them", async () => {
      const withChildren = await goweCall(
        "GET",
        "gowe/submissions/sub_e2e_running/timing?include_children=true",
      );
      const without = await goweCall(
        "GET",
        "gowe/submissions/sub_e2e_running/timing",
      );

      expect((withChildren.body.data as { children: unknown[] }).children).toHaveLength(1);
      expect((without.body.data as { children: unknown[] }).children).toEqual([]);
    });

    it("rewrites the structure input to a staging path while submitted_inputs keeps the ws:// one", async () => {
      const { body } = await goweCall("GET", "gowe/submissions/sub_e2e_completed");

      expect(body.data).toMatchObject({
        inputs: {
          structure: {
            location: expect.stringMatching(/^file:\/\/\/tmp\/gowe-ws-stage\//) as unknown,
          },
        },
        submitted_inputs: {
          sample: "sample",
          chain: "A",
          variants: ["esm", "pmpnn"],
          structure: { class: "File", location: "ws:///e2e@bvbrc/home/in/3ft7.pdb" },
        },
        output_destination: "ws:///e2e@bvbrc/home/Vaxpipe/sample",
      });
    });

    it("answers a GoWe-shaped 404 for an unknown submission, on every read", async () => {
      for (const path of [
        "gowe/submissions/sub_nope",
        "gowe/submissions/sub_nope/timing?include_children=true",
        "gowe/submissions/sub_nope/tasks/task_x/logs",
      ]) {
        const { status, body } = await goweCall("GET", path);

        expect(status, path).toBe(404);
        expect(body).toMatchObject({
          status: "error",
          error: { code: "NOT_FOUND", message: expect.stringContaining("sub_nope") as unknown },
        });
        expect(body.data).toBeUndefined();
      }
    });

    it("lists the runs newest first, with the other user's and the look-alike runs a search also finds", async () => {
      const { status, body } = await goweCall(
        "GET",
        "gowe/submissions?search=vaxpipe&sort=created_at&dir=desc&limit=100&offset=0",
      );

      expect(status).toBe(200);
      const rows = body.data as { id: string; workflow_name: string; submitted_by: string }[];
      expect(Array.isArray(body.data)).toBe(true);
      expect(rows.map((row) => row.id)).toEqual([
        "sub_e2e0001",
        "sub_e2e_other_user",
        "sub_e2e_running",
        "sub_e2e_delivering",
        "sub_e2e_completed",
        "sub_vaxpipe_lookalike",
        "sub_e2e_nulloutputs",
        "sub_e2e_upload_failed",
        "sub_e2e_failed",
        "sub_e2e_cancelled",
      ]);
      expect(body.pagination).toEqual({ total: 10, limit: 100, offset: 0, has_more: false });
      expect(rows.find((row) => row.id === "sub_e2e_other_user")?.submitted_by).not.toBe(
        "e2e-test-user@patricbrc.org",
      );
      expect(rows.find((row) => row.id === "sub_vaxpipe_lookalike")?.workflow_name).not.toMatch(
        /^vaxpipe/,
      );
    });

    it("pages the list by limit and offset and says whether more follow", async () => {
      const first = await goweCall("GET", "gowe/submissions?search=vaxpipe&limit=4&offset=0");
      const last = await goweCall("GET", "gowe/submissions?search=vaxpipe&limit=4&offset=8");
      const past = await goweCall("GET", "gowe/submissions?search=vaxpipe&limit=4&offset=40");

      expect((first.body.data as unknown[]).length).toBe(4);
      expect(first.body.pagination).toEqual({ total: 10, limit: 4, offset: 0, has_more: true });
      expect((last.body.data as unknown[]).length).toBe(2);
      expect(last.body.pagination).toMatchObject({ offset: 8, has_more: false });
      expect(past.body.data).toEqual([]);
      expect(past.body.pagination).toMatchObject({ has_more: false });
    });

    it("filters the list by a search that matches the workflow name or the id", async () => {
      const byId = await goweCall("GET", "gowe/submissions?search=e2e_run&limit=100");
      const byWorkflow = await goweCall("GET", "gowe/submissions?search=cwl-demo&limit=100");
      const none = await goweCall("GET", "gowe/submissions?search=no-such-run&limit=100");

      expect((byId.body.data as { id: string }[]).map((row) => row.id)).toEqual(["sub_e2e_running"]);
      expect((byWorkflow.body.data as { id: string }[]).map((row) => row.id)).toEqual([
        "sub_vaxpipe_lookalike",
      ]);
      expect(none.body.data).toEqual([]);
      expect(none.body.pagination).toMatchObject({ total: 0, has_more: false });
    });

    it("answers the logs of a task that belongs to the run itself", async () => {
      const { status, body } = await goweCall(
        "GET",
        "gowe/submissions/sub_e2e_running/tasks/task_e2e_running_prepare/logs",
      );

      expect(status).toBe(200);
      expect(body.data).toMatchObject({
        task_id: "task_e2e_running_prepare",
        step_id: "prepare_structure",
        exit_code: 0,
      });
    });

    it.each(["sub_e2e0001", "sub_e2e_running"])(
      "PUT submissions/%s/cancel cancels the run that is still going",
      async (id) => {
        const { status, body } = await goweCall("PUT", `gowe/submissions/${id}/cancel`);

        expect(status).toBe(200);
        expect(body.data).toMatchObject({
          id,
          state: "CANCELLED",
          steps_cancelled: expect.any(Number) as unknown,
          tasks_cancelled: expect.any(Number) as unknown,
        });
      },
    );

    it.each([
      "sub_e2e_completed",
      "sub_e2e_failed",
      "sub_e2e_cancelled",
      "sub_e2e_delivering",
    ])("PUT submissions/%s/cancel answers 409 with GoWe's own words", async (id) => {
      const { status, body } = await goweCall("PUT", `gowe/submissions/${id}/cancel`);

      expect(status).toBe(409);
      expect(body.error).toMatchObject({
        code: "CONFLICT",
        message: expect.stringMatching(/only PENDING or RUNNING/) as unknown,
      });
    });

    it("PUT cancel of an unknown submission is a GoWe-shaped 404", async () => {
      const { status, body } = await goweCall("PUT", "gowe/submissions/sub_nope/cancel");

      expect(status).toBe(404);
      expect(body.error?.code).toBe("NOT_FOUND");
    });

    it("keeps every other GoWe path failing closed, whatever the method", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        for (const [method, path] of [
          ["GET", "gowe/submissions/sub_e2e_running/attempts"],
          ["GET", "gowe/submissions/sub_e2e_running/tasks"],
          ["GET", "gowe/submissions/sub_e2e_running/tasks/task_x/logs/more"],
          ["PUT", "gowe/workers"],
          ["PUT", "gowe/submissions/sub_e2e_running"],
          ["PUT", "gowe/submissions/sub_e2e_running/timing"],
        ] as const) {
          const { status, body } = await goweCall(method, path);

          expect(status, `${method} ${path}`).toBe(400);
          expect(body).toMatchObject({
            error: expect.stringMatching(/^e2e-mock: /) as unknown,
          });
        }
      } finally {
        spy.mockRestore();
      }
    });
  });

  it.each([
    ["taxonomy", "", 23456],
    [
      "taxonomy",
      "and(eq(taxon_rank,species),eq(lineage,*Viruses*))&",
      23456,
    ],
    ["protein_structure", "ne(method,Predicted)&", 4567],
    ["protein_structure", "eq(taxon_lineage_ids,10239)&", 4567],
    [
      "protein_structure",
      "and(eq(taxon_lineage_ids,10239),eq(method,Predicted))&",
      4567,
    ],
    [
      "protein_structure",
      "and(eq(taxon_lineage_ids,10239),ne(method,Predicted))&",
      4567,
    ],
    [
      "genome",
      "and(eq(superkingdom,Viruses),eq(genome_status,Complete))&",
      12345,
    ],
    ["epitope", "eq(taxon_lineage_ids,10239)&", 7890],
  ])(
    "returns the deterministic %s total for a statistics count request",
    async (core, filter, expectedCount) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/data/${core}/?${filter}limit(1)`,
          headers: { Accept: "application/solr+json" },
        }),
        ctx(["data", core]),
      );

      await expect(resp.json()).resolves.toMatchObject({
        response: { numFound: expectedCount, docs: [] },
      });
    },
  );

  it("does not answer the home PDB count for an unfiltered protein_structure count", async () => {
    // The statistic leaves out predicted models; an unfiltered count is a
    // regression that must not read as the deterministic 4567.
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/protein_structure/?limit(1)",
        headers: { Accept: "application/solr+json" },
      }),
      ctx(["data", "protein_structure"]),
    );

    const body = (await resp.json()) as { response: { numFound: number } };
    expect(body.response.numFound).not.toBe(4567);
  });

  it.each([
    ["a longer lineage id", "eq(taxon_lineage_ids,102390)&"],
    ["a negated lineage scope", "ne(taxon_lineage_ids,10239)&"],
    [
      "the taxon protein-structures tab join",
      "and(eq(genome_id,*),genome(and(eq(taxon_lineage_ids,10239),ne(genome_status,Deprecated))))&",
    ],
    [
      "a lineage clause that wraps a genome join",
      "and(eq(taxon_lineage_ids,10239),genome(eq(genome_status,Complete)))&",
    ],
  ])(
    "does not return the deterministic statistics total for %s",
    async (_name, filter) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/data/protein_structure/?${filter}limit(1)`,
          headers: { Accept: "application/solr+json" },
        }),
        ctx(["data", "protein_structure"]),
      );

      const body = (await resp.json()) as {
        response: { numFound: number; docs: unknown[] };
      };
      expect(
        body.response.numFound === 4567 && body.response.docs.length === 0,
      ).toBe(false);
    },
  );

  it("returns protein structure fixtures for collections and exact members", async () => {
    const unfilteredResp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/protein_structure/",
      }),
      ctx(["data", "protein_structure"]),
    );
    const collectionResp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/protein_structure/?eq(pdb_id,*)",
      }),
      ctx(["data", "protein_structure"]),
    );
    const memberResp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/protein_structure/?eq(pdb_id,6VXX)",
      }),
      ctx(["data", "protein_structure"]),
    );

    await expect(unfilteredResp.json()).resolves.toMatchObject({
      response: {
        numFound: 2,
        docs: [{ pdb_id: "6VXX" }, { pdb_id: "7BV2" }],
      },
    });
    await expect(collectionResp.json()).resolves.toMatchObject({
      response: {
        numFound: 2,
        docs: [{ pdb_id: "6VXX" }, { pdb_id: "7BV2" }],
      },
    });
    await expect(memberResp.json()).resolves.toMatchObject({
      response: { numFound: 1, docs: [{ pdb_id: "6VXX" }] },
    });
  });

  it.each([
    ["unfiltered", ""],
    ["wildcard", "?eq(exp_id,*)"],
    ["keyword", "?keyword(RNA*)"],
  ])(
    "returns the experiment fixture for a supported %s collection query",
    async (_name, query) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/data/experiment/${query}`,
        }),
        ctx(["data", "experiment"]),
      );

      await expect(resp.json()).resolves.toMatchObject({
        response: { numFound: 1, docs: [{ exp_id: "2000000" }] },
      });
    },
  );

  it("returns zero experiments for an unmatched exact member", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/experiment/?eq(exp_id,9999999)",
      }),
      ctx(["data", "experiment"]),
    );

    await expect(resp.json()).resolves.toEqual({
      response: { numFound: 0, docs: [] },
    });
  });

  it("returns the strain fixture for the matching exact member", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/strain/?eq(id,strain-backend-901)",
      }),
      ctx(["data", "strain"]),
    );

    await expect(resp.json()).resolves.toMatchObject({
      response: {
        numFound: 1,
        docs: [{ id: "strain-backend-901", strain: "A/California/04/2009" }],
      },
    });
  });

  it("returns zero strains for an unmatched exact member", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/strain/?eq(id,missing-strain)",
      }),
      ctx(["data", "strain"]),
    );

    await expect(resp.json()).resolves.toEqual({
      response: { numFound: 0, docs: [] },
    });
  });

  it("filters ambiguous surveillance fixtures by pathogen test type", async () => {
    const unfilteredResp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/surveillance/?eq(sample_identifier,ambiguous-sample)",
      }),
      ctx(["data", "surveillance"]),
    );
    const filteredResp = await GET(
      mockNextRequest({
        url: 'http://localhost:3020/api/e2e-mock/data/surveillance/?and(eq(sample_identifier,ambiguous-sample),eq(pathogen_test_type,"RAT%2Fantigen"))',
      }),
      ctx(["data", "surveillance"]),
    );
    const unmatchedResp = await GET(
      mockNextRequest({
        url: 'http://localhost:3020/api/e2e-mock/data/surveillance/?and(eq(sample_identifier,ambiguous-sample),eq(pathogen_test_type,"LAMP"))',
      }),
      ctx(["data", "surveillance"]),
    );

    await expect(unfilteredResp.json()).resolves.toMatchObject({
      response: { numFound: 2 },
    });
    await expect(filteredResp.json()).resolves.toMatchObject({
      response: {
        numFound: 1,
        docs: [{ pathogen_test_type: ["RAT/antigen"] }],
      },
    });
    await expect(unmatchedResp.json()).resolves.toMatchObject({
      response: { numFound: 0, docs: [] },
    });
  });

  it("returns the surveillance fixture for a wildcard keyword query", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/surveillance/?keyword(sentinel*)",
      }),
      ctx(["data", "surveillance"]),
    );

    await expect(resp.json()).resolves.toMatchObject({
      response: {
        numFound: 1,
        docs: [{ sample_identifier: "sample/1" }],
      },
    });
  });

  it.each([
    [
      "bacteria",
      "2",
      { count: 1337420, unique_genus: 5432, PDB: 9821 },
    ],
    ["viruses", "10239", { count: 890123, unique_family: 212 }],
    ["all organisms", "131567", { count: 1400000, unique_family: 1204 }],
  ])(
    "GET returns %s summary fixtures for taxonId %s for the BV-BRC website mock",
    async (_name, taxonId, expected) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/bvbrc-website/data/summary_by_taxon/${taxonId}`,
        }),
        ctx(["bvbrc-website", "data", "summary_by_taxon", taxonId]),
      );

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toMatchObject(expected);
    },
  );

  it("GET answers the Taxonomy header's genome count less Deprecated genomes", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?and(eq(taxon_lineage_ids,234),ne(genome_status,Deprecated))&select(genome_id)&limit(1)",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toEqual({
      response: { numFound: findTaxonGenomeCount("234"), docs: [] },
    });
    expect(findTaxonGenomeCount("234")).not.toBe(
      findOrganismSummaryRecord("234")?.count,
    );
  });

  it("GET fails closed on a genome count that does not leave out Deprecated genomes", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&select(genome_id)&limit(1)",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      reason: expect.stringContaining(
        "does not leave out Deprecated genomes",
      ) as unknown,
    });
  });

  it("GET fails closed on a genome count for a taxon without a fixture", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?and(eq(taxon_lineage_ids,999999),ne(genome_status,Deprecated))&select(genome_id)&limit(1)",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(400);
  });

  // The count the product sends, built from the product's own scope so a change
  // to `experimentalStructureRql` shows up here instead of as a fail-closed 400
  // in an e2e run: the tab's genome join, then `limit(1)` and `select(pdb_id)`.
  function structureCountUrl(taxonId: string): string {
    return `http://localhost:3020/api/e2e-mock/bvbrc-website/protein_structure/?${experimentalStructureRql(Number(taxonId))}&limit(1)&select(pdb_id)`;
  }

  it.each(["2", "234", "10239", "131567"])(
    "GET answers the experimental structure count for taxon %s from its summary fixture",
    async (taxonId) => {
      const resp = await GET(
        mockNextRequest({ url: structureCountUrl(taxonId) }),
        ctx(["bvbrc-website", "protein_structure"]),
      );

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toEqual({
        response: {
          numFound: findOrganismSummaryRecord(taxonId)?.PDB,
          docs: [],
        },
      });
    },
  );

  it("GET answers the structure count whatever the clause order", async () => {
    const resp = await GET(
      mockNextRequest({
        url: `http://localhost:3020/api/e2e-mock/bvbrc-website/protein_structure/?select(pdb_id)&limit(1)&${experimentalStructureRql(2)}`,
      }),
      ctx(["bvbrc-website", "protein_structure"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      response: { numFound: 9821 },
    });
  });

  it("GET accepts the request fetchExperimentalStructureCount really sends", async () => {
    // The loopback is called by server-side fetches that no `page.route()` can
    // see, so feed it the URL the product builds, not a copy of it.
    process.env.BVBRC_WEBSITE_API_URL = "https://bvbrc.test/api-for-website";
    let sentSearch = "";
    server.use(
      http.get(
        "https://bvbrc.test/api-for-website/protein_structure/",
        ({ request }) => {
          sentSearch = new URL(request.url).search;
          return HttpResponse.json({ response: { numFound: 1, docs: [] } });
        },
      ),
    );

    await fetchExperimentalStructureCount(2);
    expect(sentSearch).not.toBe("");

    const resp = await GET(
      mockNextRequest({
        url: `http://localhost:3020/api/e2e-mock/bvbrc-website/protein_structure/${sentSearch}`,
      }),
      ctx(["bvbrc-website", "protein_structure"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      response: { numFound: 9821 },
    });
  });

  it.each([
    [
      "uses the structures' own lineage instead of the genome join",
      "?and(eq(taxon_lineage_ids,2),ne(method,Predicted))&limit(1)&select(pdb_id)",
      "is not the Protein Structures tab's join",
    ],
    [
      "does not leave out predicted models",
      "?eq(taxon_lineage_ids,2)&limit(1)",
      "is not the Protein Structures tab's join",
    ],
    [
      "joins genomes without leaving out Deprecated ones",
      "?and(ne(method,Predicted),eq(genome_id,*),genome(eq(taxon_lineage_ids,2)))&limit(1)&select(pdb_id)",
      "is not the Protein Structures tab's join",
    ],
    [
      "has no taxon",
      "?ne(method,Predicted)&limit(1)",
      "no structure count fixture for taxon (none)",
    ],
    [
      "names a taxon without a fixture",
      `?${experimentalStructureRql(999999)}&limit(1)&select(pdb_id)`,
      "no structure count fixture for taxon 999999",
    ],
    [
      "adds a filter beside the scope",
      `?${experimentalStructureRql(2)}&eq(pdb_id,missing)&limit(1)&select(pdb_id)`,
      "unexpected clauses: eq(pdb_id,missing)",
    ],
    [
      "sends the scope without limit(1)",
      `?${experimentalStructureRql(2)}&select(pdb_id)`,
      "expected exactly the clauses",
    ],
    [
      "sends the scope without select(pdb_id)",
      `?${experimentalStructureRql(2)}&limit(1)`,
      "expected exactly the clauses",
    ],
    [
      "repeats the scope in place of limit(1)",
      `?${experimentalStructureRql(2)}&${experimentalStructureRql(2)}&select(pdb_id)`,
      "expected exactly the clauses",
    ],
  ])(
    "GET fails closed on a structure count that %s",
    async (_name, query, reason) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/bvbrc-website/protein_structure/${query}`,
        }),
        ctx(["bvbrc-website", "protein_structure"]),
      );

      expect(resp.status).toBe(400);
      expect((await resp.json()) as unknown).toMatchObject({
        error: "e2e-mock: unhandled bvbrc-website request",
        reason: expect.stringContaining(reason) as unknown,
      });
    },
  );

  it("GET returns SOLR-shaped bacteria genome facet fixtures", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,2)&limit(1)&facet%28%28field%2Cgenus%29%2C%28limit%2C24%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      response?: { numFound?: number };
      facet_counts?: { facet_fields?: { genus?: unknown[] } };
    };
    expect(body).toMatchObject({
      response: { numFound: 1337420 },
      facet_counts: { facet_fields: { genus: expect.any(Array) as unknown } },
    });
    expect(body.facet_counts?.facet_fields?.genus).toEqual(
      expect.arrayContaining(["Escherichia", 128450]),
    );
  });

  it("GET returns SOLR-shaped family facet fixtures", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,10239)&limit(1)&facet%28%28field%2Cfamily%29%2C%28limit%2C24%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      facet_counts?: { facet_fields?: { family?: unknown[] } };
    };
    expect(body).toMatchObject({
      facet_counts: { facet_fields: { family: expect.any(Array) as unknown } },
    });
    expect(body.facet_counts?.facet_fields?.family).toEqual(
      expect.arrayContaining(["Coronaviridae", 180204]),
    );
  });

  it("GET answers the All Organisms Overview's two-root facet query like the cellular root's", async () => {
    // overview.tsx builds `and(or(eq(taxon_lineage_ids,131567),eq(taxon_lineage_ids,10239)),ne(...))`;
    // the mock reads the first eq(taxon_lineage_ids,...) and ignores the rest of the scope.
    const scope =
      "and(or(eq(taxon_lineage_ids,131567),eq(taxon_lineage_ids,10239)),ne(genome_status,Deprecated))";
    const resp = await GET(
      mockNextRequest({
        url: `http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?${scope}&limit(1)&facet((field,host_group),(limit,12),(mincount,1))`,
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      response?: { numFound?: number };
      facet_counts?: { facet_fields?: { host_group?: unknown[] } };
    };
    expect(body.response?.numFound).toBe(1400000);
    expect(body.facet_counts?.facet_fields?.host_group).toEqual(
      expect.arrayContaining(["Human", 512004]),
    );
  });

  it("GET returns a valid BV-BRC profile for server-side session hydration", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/user/e2e-test-user%40patricbrc.org",
      }),
      ctx(["user", "e2e-test-user%40patricbrc.org"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      id: "e2e-test-user@patricbrc.org",
      email: "e2e@example.com",
      email_verified: true,
      roles: ["admin"],
    });
  });

  it("GET returns the distinct target profile requested by SU login", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/user/e2e-target-user",
      }),
      ctx(["user", "e2e-target-user"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      id: "e2e-target-user@patricbrc.org",
      email: "target@example.com",
      l_id: "e2e-target-user",
      roles: [],
    });
  });

  it("GET returns 404 instead of substituting an identity for an unknown profile", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/user/missing-user",
      }),
      ctx(["user", "missing-user"]),
    );

    expect(resp.status).toBe(404);
    expect((await resp.json()) as unknown).toEqual({ error: "User not found" });
  });

  describe("GET user search", () => {
    const sessionToken = "un=e2e-test-user@patricbrc.org|e2e-admin-token";

    function searchUsers(
      text: string,
      options: { path?: string[]; authorized?: boolean } = {},
    ) {
      const { path = ["user"], authorized = true } = options;
      return GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/${path.join("/")}?${buildUserSearchQuery(text) ?? ""}`,
          headers: authorized ? { Authorization: sessionToken } : {},
        }),
        ctx(path),
      );
    }

    async function hitIds(resp: Response): Promise<string[]> {
      return ((await resp.json()) as { id: string }[]).map((row) => row.id);
    }

    it("matches the start of an id, first name or last name, ignoring case", async () => {
      expect(await hitIds(await searchUsers("DOV"))).toEqual(["dovie"]);
      expect(await hitIds(await searchUsers("ali"))).toEqual(["alice"]);
      expect(await hitIds(await searchUsers("jim"))).toEqual(["jimdavis"]);
      expect(await hitIds(await searchUsers("davi"))).toEqual(["jimdavis"]);
      expect(await hitIds(await searchUsers("e2e"))).toEqual([
        "e2e-test-user",
        "e2e-target-user",
      ]);
    });

    it("answers the service's row shape with the realm each user has", async () => {
      const resp = await searchUsers("dovie");

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toEqual([
        { id: "dovie", first_name: "Dovie", last_name: "Tester", realm: "bvbrc" },
      ]);
      const jim = (await (await searchUsers("jimdavis")).json()) as {
        realm: string;
      }[];
      expect(jim[0]?.realm).toBe("patricbrc.org");
    });

    it("reads the query Next re-serializes after its trailing-slash redirect", async () => {
      const resp = await GET(
        mockNextRequest({
          url: "http://localhost:3020/api/e2e-mock/user?or%28eq%28id%2Cre%3A%5Eali%29%2Ceq%28first_name%2Cre%3A%5Eali%29%2Ceq%28last_name%2Cre%3A%5Eali%29%29=&select%28id%2Cfirst_name%2Clast_name%2Csource%29=&limit%2825%29=",
          headers: { Authorization: sessionToken },
        }),
        ctx(["user"]),
      );

      expect(await hitIds(resp)).toEqual(["alice"]);
    });

    it("matches only a prefix", async () => {
      expect(await hitIds(await searchUsers("avie"))).toEqual([]);
    });

    it("reads an escaped metacharacter as literal text", async () => {
      const resp = await searchUsers("a(b");

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toEqual([]);
    });

    it("rejects a request without the session token", async () => {
      const resp = await searchUsers("dov", { authorized: false });

      expect(resp.status).toBe(401);
    });

    it.each([
      ["an unknown trailing clause", "&unexpected()"],
      ["a second limit", "&limit(5)"],
    ])("answers a user search with %s with the fail-closed 400", async (_name, extra) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/user?${buildUserSearchQuery("ali") ?? ""}${extra}`,
          headers: { Authorization: sessionToken },
        }),
        ctx(["user"]),
      );

      expect(resp.status).toBe(400);
    });

    it("answers a user search missing its select clause with the fail-closed 400", async () => {
      const resp = await GET(
        mockNextRequest({
          url: "http://localhost:3020/api/e2e-mock/user?or(eq(id,re:^ali),eq(first_name,re:^ali),eq(last_name,re:^ali))&limit(25)",
          headers: { Authorization: sessionToken },
        }),
        ctx(["user"]),
      );

      expect(resp.status).toBe(400);
    });

    it("answers a query that is not a user search with the fail-closed 400", async () => {
      const resp = await GET(
        mockNextRequest({
          url: "http://localhost:3020/api/e2e-mock/user?eq(id,dovie)",
          headers: { Authorization: sessionToken },
        }),
        ctx(["user"]),
      );

      expect(resp.status).toBe(400);
      expect((await resp.json()) as { error: string }).toMatchObject({
        error: "e2e-mock: unhandled GET endpoint",
      });
    });

    it("answers a bare user path with the fail-closed 400", async () => {
      const resp = await GET(
        mockNextRequest({
          url: "http://localhost:3020/api/e2e-mock/user",
          headers: { Authorization: sessionToken },
        }),
        ctx(["user"]),
      );

      expect(resp.status).toBe(400);
    });

    it("keeps any other path under the same prefix fail-closed", async () => {
      const resp = await searchUsers("dov", { path: ["users"] });

      expect(resp.status).toBe(400);
    });
  });

  it("POST user-auth returns the admin identity token", async () => {
    const resp = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/user-auth",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        rawBody: "username=e2e-test-user&password=password1234",
      }),
      ctx(["user-auth"]),
    );

    expect(resp.status).toBe(200);
    expect(resp.headers.get("Authorization")).toBe(
      "un=e2e-test-user@patricbrc.org|e2e-admin-token",
    );
    expect(await resp.text()).toBe(
      "un=e2e-test-user@patricbrc.org|e2e-admin-token",
    );
  });

  it("POST user-auth/sulogin returns a token for the requested target", async () => {
    const resp = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/user-auth/sulogin",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        rawBody:
          "username=e2e-test-user%40patricbrc.org&targetUser=e2e-target-user&password=password1234",
      }),
      ctx(["user-auth", "sulogin"]),
    );

    expect(resp.status).toBe(200);
    expect(await resp.text()).toBe(
      "un=e2e-target-user@patricbrc.org|e2e-target-token",
    );
  });

  it("POST user-auth/sulogin rejects an unknown target", async () => {
    const resp = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/user-auth/sulogin",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        rawBody:
          "username=e2e-test-user%40patricbrc.org&targetUser=missing-user&password=password1234",
      }),
      ctx(["user-auth", "sulogin"]),
    );

    expect(resp.status).toBe(401);
    expect(await resp.text()).toBe("Invalid SU login");
  });

  it.each(["user-password-reset", "user-verification"])(
    "POST %s returns an acknowledgement instead of JSON-RPC",
    async (identityPath) => {
      const resp = await POST(
        mockNextRequest({
          method: "POST",
          body: { id: "e2e-test-user@patricbrc.org" },
          url: `http://localhost:3020/api/e2e-mock/${identityPath}`,
        }),
        ctx([identityPath]),
      );

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toEqual({ success: true });
    },
  );

  it.each([
    ["feature_id", "PATRIC.1282460.2049.JX869059.CDS.1.100.fwd"],
    ["patric_id", "fig|1282460.2049.peg.1"],
  ])(
    "GET returns the Feature fixture for a lookup by %s",
    async (field, id) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/data/genome_feature/?eq(${field},${encodeURIComponent(id)})`,
        }),
        ctx(["data", "genome_feature"]),
      );

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toMatchObject({
        response: {
          docs: [
            {
              feature_id: "PATRIC.1282460.2049.JX869059.CDS.1.100.fwd",
              genome_id: "1282460.2049",
            },
          ],
        },
      });
    },
  );

  it("GET does not return the Feature fixture for another id", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/genome_feature/?eq(feature_id,PATRIC.0.0.X.CDS.1.2.fwd)",
      }),
      ctx(["data", "genome_feature"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      response: { docs: [] },
    });
  });

  it("GET omits the Genome fixture when Range excludes its row", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/genome/?keyword(MERS*)&sort(+genome_name,+genome_id)",
        headers: { Range: "items=200-400" },
      }),
      ctx(["data", "genome"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      response: { numFound: 12345, docs: [] },
    });
  });

  it("GET returns an empty JSON array when X-Range excludes the Genome fixture", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/genome/?keyword(MERS*)&sort(+genome_name,+genome_id)",
        headers: {
          Accept: "application/json",
          "X-Range": "items=200-400",
        },
      }),
      ctx(["data", "genome"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toEqual([]);
  });

  it("GET does not return the Genome fixture for an unrelated filtered query", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/genome/?eq(taxon_lineage_ids,2)&sort(+genome_name,+genome_id)",
      }),
      ctx(["data", "genome"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      response: { docs: [] },
    });
  });

  it("GET returns the reference_genome fixture as a SOLR envelope with facet counts", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&eq(reference_genome,*)&select(reference_genome,genome_name,genome_id)&limit(1)&facet((field,reference_genome),(mincount,1))",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      response: { numFound: number; docs: Record<string, unknown>[] };
      facet_counts: { facet_fields: { reference_genome: unknown[] } };
    };
    expect(body.response.numFound).toBe(4);
    expect(body.response.docs[0]).toMatchObject({
      genome_id: expect.stringMatching(/^234\./) as unknown,
      genome_name: expect.any(String) as unknown,
      reference_genome: expect.stringMatching(
        /Reference|Representative/,
      ) as unknown,
    });
    expect(body.facet_counts.facet_fields.reference_genome).toEqual([
      "Reference",
      2,
      "Representative",
      2,
    ]);
  });

  it("GET returns one reference type's docs for a per-type read", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&eq(reference_genome,Representative)&select(reference_genome,genome_name,genome_id)&sort(+genome_name)&limit(1000)",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      response: { numFound: number; docs: { reference_genome: string }[] };
    };
    expect(body.response.numFound).toBe(2);
    expect(body.response.docs.map((d) => d.reference_genome)).toEqual([
      "Representative",
      "Representative",
    ]);
  });

  it("GET answers the summary read of a scope that filters reference_genome itself", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(reference_genome,Reference)&eq(reference_genome,*)&select(reference_genome,genome_name,genome_id)&limit(1)&facet((field,reference_genome),(mincount,1))",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      facet_counts?: { facet_fields: { reference_genome: unknown[] } };
    };
    expect(body.facet_counts?.facet_fields.reference_genome).toEqual([
      "Reference",
      2,
    ]);
  });

  it("GET ANDs a per-type read with a scope filtered to another type", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(reference_genome,Reference)&eq(reference_genome,Representative)&select(reference_genome,genome_name,genome_id)&limit(1000)",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      response: { numFound: number; docs: unknown[] };
    };
    expect(body.response.numFound).toBe(0);
    expect(body.response.docs).toEqual([]);
  });

  it("GET ORs a scope that filters reference_genome to several types", async () => {
    const scope =
      "or(eq(reference_genome,Reference),eq(reference_genome,Representative))";
    const summary = await GET(
      mockNextRequest({
        url: `http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?${scope}&eq(reference_genome,*)&select(reference_genome,genome_name,genome_id)&limit(1)&facet((field,reference_genome),(mincount,1))`,
      }),
      ctx(["bvbrc-website", "genome"]),
    );
    expect(summary.status).toBe(200);
    const summaryBody = (await summary.json()) as {
      response: { numFound: number };
      facet_counts?: { facet_fields: { reference_genome: unknown[] } };
    };
    expect(summaryBody.response.numFound).toBe(4);
    expect(summaryBody.facet_counts?.facet_fields.reference_genome).toEqual([
      "Reference",
      2,
      "Representative",
      2,
    ]);

    const perType = await GET(
      mockNextRequest({
        url: `http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?and(${scope},eq(taxon_lineage_ids,234))&eq(reference_genome,Representative)&select(reference_genome,genome_name,genome_id)&limit(1000)`,
      }),
      ctx(["bvbrc-website", "genome"]),
    );
    const perTypeBody = (await perType.json()) as {
      response: { numFound: number; docs: { reference_genome: string }[] };
    };
    expect(perTypeBody.response.numFound).toBe(2);
    expect(perTypeBody.response.docs.map((d) => d.reference_genome)).toEqual([
      "Representative",
      "Representative",
    ]);
  });

  it("GET disambiguates taxon IDs by regex, not substring", async () => {
    // taxon "234" is a substring of "1234": matching must be exact.
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,1234)&facet%28%28field%2Cisolation_country%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as SolrFacetBody;
    expect(body.facet_counts.facet_fields.isolation_country).toEqual(
      expect.arrayContaining(["United States", 290442]),
    );
  });

  it("GET applies the geo-specific isolation_country fixture only for taxonId=234", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&facet%28%28field%2Cisolation_country%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as SolrFacetBody;
    expect(body.facet_counts.facet_fields.isolation_country).toEqual(
      expect.arrayContaining(["USA", 260]),
    );
  });

  it.each([
    [
      "isolation_country,genus",
      "facet%28%28pivot%2C%28isolation_country%2Cgenus%29%29%2C%28mincount%2C1%29%29",
    ],
    [
      "isolation_country,host_common_name",
      "facet%28%28pivot%2C%28isolation_country%2Chost_common_name%29%29%2C%28mincount%2C1%29%29",
    ],
    [
      "state_province,genus",
      "facet%28%28pivot%2C%28state_province%2Cgenus%29%29%2C%28mincount%2C1%29%29",
    ],
    [
      "state_province,host_common_name",
      "facet%28%28pivot%2C%28state_province%2Chost_common_name%29%29%2C%28mincount%2C1%29%29",
    ],
    [
      "state_province,county",
      "facet%28%28pivot%2C%28state_province%2Ccounty%29%29%2C%28mincount%2C1%29%29",
    ],
  ])(
    "GET serves the %s pivot with a non-empty facet_pivot",
    async (pivotKey, encoded) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&${encoded}`,
        }),
        ctx(["bvbrc-website", "genome"]),
      );

      expect(resp.status).toBe(200);
      const body = (await resp.json()) as SolrFacetBody;
      expect(body.facet_counts.facet_pivot[pivotKey]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: expect.any(String) as unknown }),
        ]),
      );
    },
  );

  it("GET returns 400 for an unsupported 2-level pivot key", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&facet%28%28pivot%2C%28state_province%2Cwrong_field%29%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: expect.stringContaining(
        "unhandled bvbrc-website request",
      ) as unknown,
      reason: expect.stringContaining(
        "unsupported pivot key 'state_province,wrong_field'",
      ) as unknown,
    });
  });

  it("GET returns 400 for an unsupported 3-level pivot key", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&facet%28%28pivot%2C%28state_province%2Ccounty%2Cwrong_field%29%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: expect.stringContaining(
        "unhandled bvbrc-website request",
      ) as unknown,
      reason: expect.stringContaining(
        "unsupported pivot key 'state_province,county,wrong_field'",
      ) as unknown,
    });
  });

  it("GET serves a 3-level state_province,county,genus pivot scoped per state", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&facet%28%28pivot%2C%28state_province%2Ccounty%2Cgenus%29%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as SolrFacetBody;
    const pivot = body.facet_counts.facet_pivot["state_province,county,genus"];
    expect(Array.isArray(pivot)).toBe(true);
    expect(pivot[0]).toMatchObject({
      field: "state_province",
      value: expect.any(String) as unknown,
      pivot: expect.arrayContaining([
        expect.objectContaining({
          field: "county",
          pivot: expect.arrayContaining([
            expect.objectContaining({ field: "genus", value: "Brucella" }),
          ]) as unknown,
        }),
      ]) as unknown,
    });
  });

  it("GET state_province,county and state_province,county,genus pivots share the same county names per state", async () => {
    const twoLevelResp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&facet%28%28pivot%2C%28state_province%2Ccounty%29%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );
    const threeLevelResp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&facet%28%28pivot%2C%28state_province%2Ccounty%2Cgenus%29%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    const twoBody = (await twoLevelResp.json()) as SolrFacetBody;
    const threeBody = (await threeLevelResp.json()) as SolrFacetBody;

    interface PivotEntry {
      value: string;
      pivot?: PivotEntry[];
    }
    const twoLevel: PivotEntry[] = twoBody.facet_counts.facet_pivot[
      "state_province,county"
    ] as unknown as PivotEntry[];
    const threeLevel: PivotEntry[] = threeBody.facet_counts.facet_pivot[
      "state_province,county,genus"
    ] as unknown as PivotEntry[];

    for (const stateEntry of twoLevel) {
      const matchingThreeState = threeLevel.find(
        (e) => e.value === stateEntry.value,
      );
      expect(matchingThreeState).toBeDefined();
      const threeCounties = (matchingThreeState?.pivot ?? []).map(
        (c) => c.value,
      );
      for (const countyEntry of stateEntry.pivot ?? []) {
        expect(threeCounties).toContain(countyEntry.value);
      }
    }
  });

  it("GET state_province,county pivot includes a county name that appears in multiple states", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,234)&facet%28%28pivot%2C%28state_province%2Ccounty%29%29%2C%28mincount%2C1%29%29",
      }),
      ctx(["bvbrc-website", "genome"]),
    );
    const body = (await resp.json()) as SolrFacetBody;
    interface PivotEntry {
      value: string;
      pivot?: PivotEntry[];
    }
    const pivot: PivotEntry[] = body.facet_counts.facet_pivot[
      "state_province,county"
    ] as unknown as PivotEntry[];

    const countyToStates = new Map<string, string[]>();
    for (const stateEntry of pivot) {
      for (const countyEntry of stateEntry.pivot ?? []) {
        const states = countyToStates.get(countyEntry.value) ?? [];
        states.push(stateEntry.value);
        countyToStates.set(countyEntry.value, states);
      }
    }

    const crossStateCounty = Array.from(countyToStates.entries()).find(
      ([, states]) => states.length > 1,
    );
    expect(crossStateCounty).toBeDefined();
  });

  describe("a taxon without county data, as the Data API answers today", () => {
    function geoRequest(encodedFacet: string) {
      return GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,${noCountyTaxonId})&${encodedFacet}`,
        }),
        ctx(["bvbrc-website", "genome"]),
      );
    }

    it.each([
      [
        "state_province,county",
        "facet%28%28pivot%2C%28state_province%2Ccounty%29%29%2C%28mincount%2C1%29%29",
      ],
      [
        "state_province,county,genus",
        "facet%28%28pivot%2C%28state_province%2Ccounty%2Cgenus%29%29%2C%28mincount%2C1%29%29",
      ],
    ])("GET serves an empty %s pivot", async (pivotKey, encoded) => {
      const resp = await geoRequest(encoded);

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toEqual({
        response: { numFound: 0, docs: [] },
        facet_counts: { facet_pivot: { [pivotKey]: [] } },
      });
    });

    it.each([
      [
        "state_province",
        "facet%28%28field%2Cstate_province%29%2C%28mincount%2C1%29%29",
        ["Wyoming", 48],
      ],
      [
        "isolation_country",
        "facet%28%28field%2Cisolation_country%29%2C%28mincount%2C1%29%29",
        ["United States", 290442],
      ],
    ])(
      "GET still serves the shared %s facet so the US view has data",
      async (field, encoded, expected) => {
        const resp = await geoRequest(encoded);

        expect(resp.status).toBe(200);
        const body = (await resp.json()) as SolrFacetBody;
        expect(body.facet_counts.facet_fields[field]).toEqual(
          expect.arrayContaining(expected),
        );
      },
    );
  });

  it("GET returns 400 for unhandled bvbrc-website/genome queries", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome/?eq(taxon_lineage_ids,2)&limit(0)",
      }),
      ctx(["bvbrc-website", "genome"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: expect.stringContaining(
        "unhandled bvbrc-website request",
      ) as unknown,
    });
  });

  it.each([
    ["2", "Bacteria", [131567, 2]],
    ["10239", "Viruses", [10239]],
    ["131567", "cellular organisms", [131567]],
  ])(
    "GET serves taxonomy fixture %s (bacteria and the landing roots) with lineage_ids",
    async (taxonId, taxonName, lineageIds) => {
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/bvbrc-website/taxonomy/${taxonId}`,
        }),
        ctx(["bvbrc-website", "taxonomy", taxonId]),
      );

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toMatchObject({
        taxon_id: Number(taxonId),
        taxon_name: taxonName,
        lineage_ids: lineageIds,
      });
    },
  );

  it("POST returns SOLR-shaped genome_amr fixture for a well-formed AMR body", async () => {
    const body =
      "eq(genome_id,*)" +
      "&genome(eq(taxon_lineage_ids,234))" +
      "&in(resistant_phenotype,(Resistant,Susceptible,Intermediate))" +
      "&limit(1)" +
      "&facet((pivot,(antibiotic,resistant_phenotype)),(mincount,1),(limit,-1))" +
      "&json(nl,map)";

    const resp = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome_amr/",
        headers: {
          "Content-Type": "application/rqlquery+x-www-form-urlencoded",
        },
        rawBody: body,
      }),
      ctx(["bvbrc-website", "genome_amr"]),
    );

    expect(resp.status).toBe(200);
    const payload = (await resp.json()) as SolrFacetBody;
    const pivot =
      payload.facet_counts.facet_pivot["antibiotic,resistant_phenotype"];
    expect(Array.isArray(pivot)).toBe(true);
    expect(pivot[0]).toMatchObject({
      field: "antibiotic",
      value: expect.any(String) as unknown,
      pivot: expect.arrayContaining([
        expect.objectContaining({
          field: "resistant_phenotype",
          value: "Resistant",
        }),
      ]) as unknown,
    });
  });

  it("POST returns 400 when genome_amr body is missing the antibiotic pivot fragment", async () => {
    // Lacks the required facet fragment, as a real caller typo would.
    const body =
      "eq(genome_id,*)" +
      "&genome(eq(taxon_lineage_ids,234))" +
      "&in(resistant_phenotype,(Resistant,Susceptible,Intermediate))" +
      "&facet((field,antibiotic))" +
      "&limit(1)";

    const resp = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome_amr/",
        headers: {
          "Content-Type": "application/rqlquery+x-www-form-urlencoded",
        },
        rawBody: body,
      }),
      ctx(["bvbrc-website", "genome_amr"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: expect.stringContaining(
        "invalid bvbrc-website/genome_amr POST",
      ) as unknown,
      reason: expect.stringContaining(
        "facet((pivot,(antibiotic,resistant_phenotype))",
      ) as unknown,
    });
  });
});

/** The download gateway's upstream request: an RQL body, the format in `Accept`. */
function downloadPost(path: string[], accept: string, body: string) {
  return POST(
    mockNextRequest({
      method: "POST",
      url: `http://localhost:3020/api/e2e-mock/${path.join("/")}/`,
      headers: {
        Accept: accept,
        "Content-Type": "application/rqlquery+x-www-form-urlencoded",
      },
      rawBody: body,
    }),
    ctx(path),
  );
}

describe("api/e2e-mock catch-all — data downloads", () => {
  beforeEach(() => {
    process.env.E2E_MOCK_ENABLED = "1";
  });

  it("answers a Genome Text download with the fixture, as the upstream labels it", async () => {
    const resp = await downloadPost(
      ["data", "genome"],
      "text/tsv",
      "keyword(influenza*)&sort(+genome_id)&limit(1)",
    );

    expect(resp.status).toBe(200);
    expect(resp.headers.get("Content-Type")).toBe("text/plain");
    expect(await resp.text()).toBe(genomeDownloadTsv);
  });

  it("answers a Feature FASTA with one record per requested id, in order", async () => {
    const resp = await downloadPost(
      ["data", "genome_feature"],
      "application/protein+fasta",
      "in(feature_id,(PATRIC.2,fig%7C1.1.peg.1))&sort(+feature_id)&limit(2)",
    );

    expect(resp.status).toBe(200);
    expect(await resp.text()).toBe(
      ">PATRIC.2\nMNEADALDIV\n>fig|1.1.peg.1\nMNEADALDIV\n",
    );
  });

  it("rejects a download it has no file for, naming the core", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const resp = await downloadPost(["data", "epitope"], "text/tsv", "");
    spy.mockRestore();

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: "e2e-mock: unhandled data download",
      reason: expect.stringContaining("data core 'epitope'") as unknown,
    });
  });
});

interface TabAvailabilityAnswer {
  result: { response: { numFound: number; docs: unknown[] } };
}

/** The batched tab-availability read the taxon page streams its rail from. */
async function postTabAvailability(
  taxonId: string,
): Promise<Record<string, TabAvailabilityAnswer>> {
  const resp = await POST(
    mockNextRequest({
      method: "POST",
      url: "http://localhost:3020/api/e2e-mock/data/query/",
      body: tabAvailabilityQueries(Number(taxonId)),
    }),
    ctx(["data", "query"]),
  );
  expect(resp.status).toBe(200);
  return (await resp.json()) as Record<string, TabAvailabilityAnswer>;
}

describe("api/e2e-mock catch-all — taxon tab availability", () => {
  beforeEach(() => {
    process.env.E2E_MOCK_ENABLED = "1";
  });

  it("answers zero experiments for the chosen taxon and one row for every other probe", async () => {
    const answer = await postTabAvailability(e2eNoExperimentsTaxonId);

    expect(answer.experiments.result.response).toEqual({
      numFound: 0,
      docs: [],
    });
    expect(
      Object.entries(answer)
        .filter(([key]) => key !== "experiments")
        .map(([key, entry]) => [key, entry.result.response.numFound]),
    ).toEqual([
      ["epitopes", 1],
      ["strains", 1],
      ["surveillance", 1],
      ["serology", 1],
    ]);
  });

  it.each(["234", "11520", `${e2eNoExperimentsTaxonId}0`])(
    "answers one experiment for taxon %s",
    async (taxonId) => {
      const answer = await postTabAvailability(taxonId);

      expect(answer.experiments.result.response.numFound).toBe(1);
    },
  );

  /** Sends `init` as a `POST data/query/` request and returns the status and JSON body, with the loopback's rejection log (`console.error`) silenced for the call. */
  async function postQueryRejected(
    init: { body?: unknown; rawBody?: BodyInit },
  ): Promise<{ status: number; json: Record<string, unknown> }> {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const resp = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/data/query/",
        ...init,
      }),
      ctx(["data", "query"]),
    );
    spy.mockRestore();
    return {
      status: resp.status,
      json: (await resp.json()) as Record<string, unknown>,
    };
  }

  const probeQuery = "eq(taxon_lineage_ids,1)&select(exp_id)&limit(1)";

  it("rejects a probe entry that is not an object, naming the key", async () => {
    const { status, json } = await postQueryRejected({
      body: { experiments: probeQuery },
    });

    expect(status).toBe(400);
    expect(json).toMatchObject({
      error: "e2e-mock: unhandled data/query POST",
      reason: expect.stringContaining("'experiments'") as unknown,
    });
  });

  it.each([
    ["non-JSON text", { rawBody: "not json" }],
    ["a JSON array", { body: [] }],
    ["JSON null", { body: null }],
    ["an empty object", { body: {} }],
  ])("rejects %s as a diagnostic 400", async (_label, init) => {
    const { status, json } = await postQueryRejected(init);

    expect(status).toBe(400);
    expect(json).toMatchObject({
      error: "e2e-mock: unhandled data/query POST",
      path: "data/query",
    });
  });

  // The all-types search sends multi-queries too (`src/app/api/data/search/route.ts`):
  // answering those with one empty row each would be an invented success.
  it.each([
    [
      "a search type match",
      "genome",
      {
        dataType: "genome",
        accept: "application/solr+json",
        query: "keyword(influenza)&limit(10)",
      },
      "key 'genome'",
    ],
    [
      "a taxon genome count",
      "taxonGenomes:1",
      {
        dataType: "genome",
        accept: "application/solr+json",
        query: probeQuery,
      },
      "key 'taxonGenomes:1'",
    ],
    [
      "a probe key with a keyword query",
      "epitopes",
      {
        dataType: "epitope",
        accept: "application/solr+json",
        query: "keyword(influenza)&select(epitope_id)&limit(1)",
      },
      "query of 'epitopes'",
    ],
    [
      "a probe key with a composite lineage",
      "epitopes",
      {
        dataType: "epitope",
        accept: "application/solr+json",
        query:
          "or(eq(taxon_lineage_ids,1),eq(taxon_lineage_ids,2))&select(epitope_id)&limit(1)",
      },
      "query of 'epitopes'",
    ],
  ])(
    "rejects %s, which is not a tab-availability probe",
    async (_label, key, entry, expectedReason) => {
      const { status, json } = await postQueryRejected({
        body: { [key]: entry },
      });

      expect(status).toBe(400);
      expect(json).toMatchObject({
        error: "e2e-mock: unhandled data/query POST",
        reason: expect.stringContaining(expectedReason) as unknown,
      });
    },
  );

  it("rejects a body that mixes a probe with a search entry", async () => {
    const { status, json } = await postQueryRejected({
      body: {
        ...tabAvailabilityQueries(Number(e2eNoExperimentsTaxonId)),
        genome: {
          dataType: "genome",
          accept: "application/solr+json",
          query: "keyword(influenza)&limit(10)",
        },
      },
    });

    expect(status).toBe(400);
    expect(json).toMatchObject({
      reason: expect.stringContaining("key 'genome'") as unknown,
    });
  });
});

describe("api/e2e-mock catch-all — fail-closed dispatch", () => {
  beforeEach(() => {
    process.env.E2E_MOCK_ENABLED = "1";
  });

  function post(path: string[], body: unknown) {
    return POST(
      mockNextRequest({
        method: "POST",
        body,
        url: `http://localhost:3020/api/e2e-mock/${path.join("/")}`,
      }),
      ctx(path),
    );
  }

  function rpc(path: string[], method: string, params: unknown[] = []) {
    return post(path, { id: 1, jsonrpc: "2.0", method, params });
  }

  it.each([
    ["workspace", "Workspace.ls", [{}]],
    ["workspace", "Workspace.get", [[]]],
    ["app-service", "AppService.query_task_summary_filtered", {}],
    ["app-service", "AppService.query_app_summary_filtered", {}],
  ])(
    "POST %s answers %s with its named empty result",
    async (namespace, method, result) => {
      const resp = await rpc([namespace], method);

      expect(resp.status).toBe(200);
      expect((await resp.json()) as unknown).toEqual({
        id: 1,
        jsonrpc: "2.0",
        result,
      });
    },
  );

  it("POST app-service answers a status-filtered enumerate_tasks_filtered with no rows and a 0 count", async () => {
    const resp = await rpc(["app-service"], "AppService.enumerate_tasks_filtered", [
      0,
      1,
      { include_archived: 1, status: "queued" },
    ]);

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toEqual({
      id: 1,
      jsonrpc: "2.0",
      result: [[], 0],
    });
  });

  it.each([
    ["no opts", [0, 25]],
    ["opts without a status", [0, 25, { sort_field: "submit_time" }]],
    ["an empty status", [0, 1, { status: "" }]],
  ])(
    "POST app-service rejects an enumerate_tasks_filtered list call with %s",
    async (_label, params) => {
      const resp = await rpc(["app-service"], "AppService.enumerate_tasks_filtered", params);

      expect(resp.status).toBe(400);
      expect((await resp.json()) as unknown).toMatchObject({
        error: {
          code: -32601,
          message: expect.stringContaining(
            "no fixture for JSON-RPC method 'AppService.enumerate_tasks_filtered' without a status filter at endpoint 'app-service'",
          ) as unknown,
        },
      });
    },
  );

  it.each(["workspace", "app-service"])(
    "POST %s rejects an RPC method it has no fixture for",
    async (namespace) => {
      const resp = await rpc([namespace], "Namespace.no_such_method");

      expect(resp.status).toBe(400);
      expect((await resp.json()) as unknown).toEqual({
        id: 1,
        jsonrpc: "2.0",
        error: {
          code: -32601,
          message: expect.stringContaining(
            `no fixture for JSON-RPC method 'Namespace.no_such_method' at endpoint '${namespace}'`,
          ) as unknown,
        },
      });
    },
  );

  it.each([
    "service",
    "services",
    "data",
    "data-service",
    "sra-validation",
    "minhash",
    "upload",
  ])(
    "POST rejects the formerly permissive %s namespace outright",
    async (namespace) => {
      const resp = await rpc([namespace], "Some.method");

      expect(resp.status).toBe(400);
      expect((await resp.json()) as unknown).toMatchObject({
        error: {
          message: expect.stringContaining(
            `no JSON-RPC endpoint '${namespace}' is mocked`,
          ) as unknown,
        },
      });
    },
  );

  it("POST rejects a sub-path of a retained namespace it has no fixture for", async () => {
    const resp = await rpc(["workspace", "unexpected"], "Workspace.ls");

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: {
        message: expect.stringContaining(
          "no JSON-RPC endpoint 'workspace/unexpected' is mocked",
        ) as unknown,
      },
    });
  });

  it("POST rejects a non-JSON body without throwing", async () => {
    const resp = await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/upload",
        headers: { "Content-Type": "text/plain" },
        rawBody: "raw text",
      }),
      ctx(["upload"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: "e2e-mock: unhandled POST endpoint",
      reason: "request body carried no JSON-RPC method",
      path: "upload",
    });
  });

  it("POST rejects a JSON body with no method field", async () => {
    const resp = await post(["mystery-endpoint"], { something: 1 });

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: "e2e-mock: unhandled POST endpoint",
      path: "mystery-endpoint",
    });
  });

  it("GET rejects an unknown path and names the path and query", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/app-service/foo?limit(1)",
      }),
      ctx(["app-service", "foo"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: "e2e-mock: unhandled GET endpoint",
      path: "app-service/foo",
      query: "?limit(1)",
      reason: expect.stringContaining("no GET fixture") as unknown,
    });
  });

  it("GET rejects a data core with no fixture and names the core", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/no_such_core/?eq(id,1)",
      }),
      ctx(["data", "no_such_core"]),
    );

    expect(resp.status).toBe(400);
    expect((await resp.json()) as unknown).toMatchObject({
      error: "e2e-mock: unhandled GET endpoint",
      reason: expect.stringContaining(
        "no fixture for data core 'no_such_core'",
      ) as unknown,
    });
  });

  it.each([
    ["taxonomy/999999", "no taxonomy fixture for taxon 999999"],
    [
      "data/summary_by_taxon/999999",
      "no summary_by_taxon fixture for taxon 999999",
    ],
    ["some/other/endpoint", "no fixture for bvbrc-website endpoint"],
  ])(
    "GET rejects the unmocked bvbrc-website endpoint %s",
    async (endpoint, reason) => {
      const path = ["bvbrc-website", ...endpoint.split("/")];
      const resp = await GET(
        mockNextRequest({
          url: `http://localhost:3020/api/e2e-mock/${path.join("/")}`,
        }),
        ctx(path),
      );

      expect(resp.status).toBe(400);
      expect((await resp.json()) as unknown).toMatchObject({
        error: "e2e-mock: unhandled bvbrc-website request",
        reason: expect.stringContaining(reason) as unknown,
      });
    },
  );

  it.each([
    ["PUT", PUT],
    ["DELETE", DELETE],
  ])(
    "%s rejects every path — no fixture is registered",
    async (name, handler) => {
      const resp = await handler(
        mockNextRequest({
          method: name,
          url: "http://localhost:3020/api/e2e-mock/workspace/anything",
        }),
        ctx(["workspace", "anything"]),
      );

      expect(resp.status).toBe(400);
      expect((await resp.json()) as unknown).toMatchObject({
        error: `e2e-mock: unhandled ${name} endpoint`,
        path: "workspace/anything",
        reason: expect.stringContaining(`add a ${name} branch`) as unknown,
      });
    },
  );

  it("logs every rejection branch under the prefix e2e/README.md documents", async () => {
    // Drives every rejection branch, since the README's grep is only
    // trustworthy if all of them carry the prefix.
    const logged: string[] = [];
    const spy = vi
      .spyOn(console, "error")
      .mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(" "));
      });

    // 1. unknown JSON-RPC method inside a mocked endpoint
    await rpc(["workspace"], "Workspace.no_such_method");
    // 2. unmocked JSON-RPC endpoint
    await rpc(["mystery"], "Some.method");
    // 3. POST with no JSON-RPC method at all
    await post(["mystery"], { something: 1 });
    // 4. unknown GET path
    await GET(
      mockNextRequest({ url: "http://localhost:3020/api/e2e-mock/nowhere" }),
      ctx(["nowhere"]),
    );
    // 5. unmocked bvbrc-website GET endpoint
    await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/taxonomy/999999",
      }),
      ctx(["bvbrc-website", "taxonomy", "999999"]),
    );
    // 6. invalid bvbrc-website/genome_amr POST body
    await POST(
      mockNextRequest({
        method: "POST",
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/genome_amr/",
        headers: {
          "Content-Type": "application/rqlquery+x-www-form-urlencoded",
        },
        rawBody: "eq(genome_id,*)",
      }),
      ctx(["bvbrc-website", "genome_amr"]),
    );
    // 7. a download for a data core with no registered file
    await downloadPost(["data", "epitope"], "text/tsv", "eq(epitope_id,*)");
    // 8 + 9. PUT and DELETE
    await PUT(
      mockNextRequest({
        method: "PUT",
        url: "http://localhost:3020/api/e2e-mock/nowhere",
      }),
      ctx(["nowhere"]),
    );
    await DELETE(
      mockNextRequest({
        method: "DELETE",
        url: "http://localhost:3020/api/e2e-mock/nowhere",
      }),
      ctx(["nowhere"]),
    );
    spy.mockRestore();

    expect(logged).toHaveLength(9);
    for (const line of logged) {
      expect(line).toMatch(/^\[api\/e2e-mock\] e2e-mock: /);
    }
  });

  it("routes every 4xx in the module through the two prefixed helpers", () => {
    // Completeness half of the test above: a new branch that builds its own
    // status literal fails here. `disabledResponse` is exempt (a refusal to
    // serve, not a fixture gap).
    const source = readFileSync(join(__dirname, "..", "route.ts"), "utf8");
    const allowed = [
      "function disabledResponse",
      "function unhandledResponse",
      "function unhandledRpcResponse",
    ];
    let remaining = source;
    for (const declaration of allowed) {
      const start = remaining.indexOf(declaration);
      expect(
        start,
        `\`${declaration}\` is gone from route.ts — this scan allowlists it by name, so rename it here too or the scan silently stops covering it.`,
      ).not.toBe(-1);
      const end = remaining.indexOf("\n}\n", start);
      remaining = remaining.slice(0, start) + remaining.slice(end);
    }
    // Strip comments so prose mentioning a status code is not read as a branch.
    const code = remaining
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

    expect(
      [...code.matchAll(/status:\s*\d{3}/g)].map((m) => m[0]),
      "a 4xx/5xx status literal outside the allowed helpers: route it through `unhandledResponse` or `unhandledRpcResponse` so it carries the rejection prefix, or add its enclosing function to `allowed` above with a comment saying why it is not a fixture gap.",
    ).toEqual([]);
  });

  it("GET reports the canonical ppi total for an unnarrowed count", async () => {
    const resp = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/data/ppi/?eq(id,*)",
      }),
      ctx(["data", "ppi"]),
    );

    expect(resp.status).toBe(200);
    expect((await resp.json()) as unknown).toMatchObject({
      response: { numFound: brucellaPpiTotal },
    });
  });

  it("GET still serves /taxonomy/1763's landing fixtures rather than rejecting", async () => {
    const taxonomy = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/taxonomy/1763",
      }),
      ctx(["bvbrc-website", "taxonomy", "1763"]),
    );
    const summary = await GET(
      mockNextRequest({
        url: "http://localhost:3020/api/e2e-mock/bvbrc-website/data/summary_by_taxon/1763",
      }),
      ctx(["bvbrc-website", "data", "summary_by_taxon", "1763"]),
    );

    expect(taxonomy.status).toBe(200);
    expect((await taxonomy.json()) as unknown).toMatchObject({
      taxon_id: 1763,
      taxon_name: "Mycobacterium",
      taxon_rank: "genus",
    });
    expect(summary.status).toBe(200);
    expect((await summary.json()) as unknown).toMatchObject({
      count: expect.any(Number) as unknown,
    });
  });
});
