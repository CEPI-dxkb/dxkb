import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import type { FacetBucket } from "@/lib/data-api/types";
import { fluOptionKeys, type FluOptionKey } from "@/lib/influenza-search/option-lists";
import { defaultFluSearchState, type FluSearchState } from "@/lib/influenza-search/types";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientHarness } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { useInfluenzaOptions } from "../use-influenza-options";

const fluLineage = "in(taxon_lineage_ids,(2955291,2955465,2955935,2955744))";

interface FacetRead {
  resource: string;
  field: string;
  rql: string;
  facetLimit: string | null;
  pageSize: string | null;
}

type Answer = FacetBucket[] | Response | undefined;
/** An answer a test may hold back until it is ready to give it. */
type PendingAnswer = Answer | Promise<Answer>;

/** Answers each facet read the data gateway receives; a read the test names no answer for gets an empty list. */
function serveFacets(answer: (read: FacetRead) => PendingAnswer = () => undefined) {
  const reads: FacetRead[] = [];
  for (const resource of ["genome", "genome_feature"]) {
    server.use(
      http.get(`/api/data/${resource}`, async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const read: FacetRead = {
          resource,
          field: params.get("facet") ?? "",
          rql: params.get("rql") ?? "",
          facetLimit: params.get("facetLimit"),
          pageSize: params.get("pageSize"),
        };
        reads.push(read);
        const result = await answer(read);
        if (result instanceof Response) return result;
        return HttpResponse.json({
          rows: [],
          total: 0,
          facets: { [read.field]: result ?? [] },
          page: 1,
          pageSize: 1,
        });
      }),
    );
  }
  return reads;
}

function bucket(value: string | number, count: number): FacetBucket {
  return { value, count };
}

function state(patch: Partial<FluSearchState> = {}): FluSearchState {
  return { ...defaultFluSearchState, ...patch };
}

function renderOptions(initial: FluSearchState = state()) {
  const { queryClient, wrapper } = createQueryClientHarness();
  const rendered = renderHook(({ current }: { current: FluSearchState }) => useInfluenzaOptions(current), {
    initialProps: { current: initial },
    wrapper,
  });
  return { ...rendered, queryClient };
}

async function listsSettled(result: { current: Record<FluOptionKey, { isLoading: boolean }> }) {
  await waitFor(() => {
    for (const key of fluOptionKeys) expect(result.current[key].isLoading, key).toBe(false);
  });
}

function readsOf(reads: readonly FacetRead[], field: string): FacetRead[] {
  return reads.filter((read) => read.field === field);
}

/** The United States among the countries, advanced options open and influenza A and B: every genome list's control is shown. */
const everyGenomeList = state({ virusTypes: ["A", "B"], showAdvanced: true, isolationCountry: ["USA"] });

/** The lists whose controls the default form hides, so it does not read them. */
const hiddenByDefault: readonly FluOptionKey[] = [
  "fluBSubtype",
  "stateProvince",
  "isolationSource",
  "passage",
  "gene",
  "product",
];

/** A list as the form reads it, whatever its `retry` (a function of its own; the retry tests call it). */
function listOf(list: {
  options: readonly unknown[];
  isLoading: boolean;
  error: string | null;
  retrying?: boolean;
}): unknown {
  return expect.objectContaining(list);
}

const notRead = listOf({ options: [], isLoading: false, error: null, retrying: false });

const genomeFields = [
  "subtype",
  "subtype",
  "geographic_group",
  "isolation_country",
  "state_province",
  "host_common_name",
  "season",
  "h1_clade_global",
  "h1_clade_us",
  "h3_clade",
  "h5_clade",
  "subclade",
  "isolation_source",
  "passage",
];

describe("useInfluenzaOptions", () => {
  it("shows every list the default form shows as loading at first, and the hidden ones as not read", async () => {
    serveFacets();

    const { result } = renderOptions();

    for (const key of fluOptionKeys) {
      expect(result.current[key].options, key).toEqual([]);
      expect(result.current[key].error, key).toBeNull();
      expect(result.current[key].isLoading, key).toBe(!hiddenByDefault.includes(key));
    }
    await listsSettled(result);
  });

  it("returns each list sorted, with its counts, from one read per list", async () => {
    const reads = serveFacets((read) => {
      if (read.field === "season")
        return [bucket("24-25", 27_751), bucket("09-10", 4_653), bucket("25-26", 21_137)];
      if (read.field === "geographic_group")
        return [bucket("North America", 195_442), bucket("Africa", 6_761), bucket("Asia", 64_516)];
      if (read.field === "passage") return [bucket("", 100), bucket("MDCK1", 9), bucket("Egg1", 12)];
      return undefined;
    });

    const { result } = renderOptions(everyGenomeList);
    await listsSettled(result);

    expect(result.current.season.options).toEqual([
      { value: "09-10", count: 4_653 },
      { value: "24-25", count: 27_751 },
      { value: "25-26", count: 21_137 },
    ]);
    expect(result.current.geographicGroup.options).toEqual([
      { value: "Africa", count: 6_761 },
      { value: "Asia", count: 64_516 },
      { value: "North America", count: 195_442 },
    ]);
    expect(result.current.passage.options).toEqual([
      { value: "Egg1", count: 12 },
      { value: "MDCK1", count: 9 },
    ]);
    expect(result.current.stateProvince.options).toEqual([]);
    expect(reads.map((read) => read.field).sort()).toEqual([...genomeFields].sort());
  });

  it("asks for a row at most and for every bucket the longest list needs", async () => {
    const reads = serveFacets();

    const { result } = renderOptions(everyGenomeList);
    await listsSettled(result);

    expect(reads).toHaveLength(genomeFields.length);
    for (const read of reads) {
      expect(read.pageSize, read.field).toBe("1");
      expect(read.facetLimit, read.field).toBe("5000");
    }
  });

  it("filters the junk out of the influenza A subtype list", async () => {
    serveFacets((read) =>
      read.field === "subtype" && read.rql === "eq(taxon_lineage_ids,2955291)"
        ? [
            bucket("H3N2", 119_795),
            bucket("mixed", 2_347),
            bucket("Mixed", 532),
            bucket("H5N1", 35_430),
            bucket("h5n1", 10),
            bucket("H050", 1),
            bucket("N1", 271),
            bucket("2", 159),
            bucket("H11N9/N2", 2),
            bucket("H1N1pdm09", 149),
            bucket("H10N7", 1_069),
            bucket("H1N1", 93_844),
          ]
        : undefined,
    );

    const { result } = renderOptions();
    await listsSettled(result);

    expect(result.current.fullSubtype.options.map((option) => option.value)).toEqual([
      "H1N1",
      "H1N1pdm09",
      "H3N2",
      "H5N1",
      "H10N7",
    ]);
    expect(result.current.fullSubtype.options[3]).toEqual({ value: "H5N1", count: 35_430 });
  });

  it("scopes the subtype and clade lists to influenza A, the B subtypes to influenza B, the rest to all four genera", async () => {
    const reads = serveFacets((read) => {
      if (read.field === "subtype" && read.rql === "eq(taxon_lineage_ids,2955465)")
        return [bucket("Yamagata", 60), bucket("B", 7_982), bucket("Victoria", 68)];
      return undefined;
    });

    const { result } = renderOptions(everyGenomeList);
    await listsSettled(result);

    const fluA = ["subtype", "h1_clade_global", "h1_clade_us", "h3_clade", "h5_clade", "subclade"];
    for (const field of fluA)
      expect(
        readsOf(reads, field).map((read) => read.rql),
        field,
      ).toContain("eq(taxon_lineage_ids,2955291)");
    expect(readsOf(reads, "subtype").map((read) => read.rql).sort()).toEqual([
      "eq(taxon_lineage_ids,2955291)",
      "eq(taxon_lineage_ids,2955465)",
    ]);
    for (const field of [
      "geographic_group",
      "season",
      "isolation_source",
      "passage",
      "host_common_name",
      "isolation_country",
    ])
      expect(readsOf(reads, field).map((read) => read.rql), field).toEqual([fluLineage]);
    expect(readsOf(reads, "state_province").map((read) => read.rql)).toEqual([
      `and(${fluLineage},eq(isolation_country,USA))`,
    ]);
    expect(result.current.fluBSubtype.options.map((option) => option.value)).toEqual([
      "B",
      "Victoria",
      "Yamagata",
    ]);
  });

  it("keeps every clade value, Not Available included", async () => {
    serveFacets((read) =>
      read.field === "h3_clade"
        ? [bucket("Not Available", 3_842), bucket("K", 5_792), bucket("J.2", 4_001)]
        : undefined,
    );

    const { result } = renderOptions();
    await listsSettled(result);

    expect(result.current.h3Clade.options.map((option) => option.value)).toEqual([
      "J.2",
      "K",
      "Not Available",
    ]);
  });

  it("scopes the host list by the host group and reloads it when the group changes", async () => {
    const reads = serveFacets((read) => {
      if (read.field !== "host_common_name") return undefined;
      if (read.rql.includes("eq(host_group,Avian)")) return [bucket("Mallard Duck", 10_556), bucket("Chicken", 19_502)];
      if (read.rql.includes("eq(host_group,Human)")) return [bucket("Human", 192_018)];
      return [bucket("Human", 192_018), bucket("Pig", 40_713), bucket("Chicken", 19_502)];
    });

    const { result, rerender } = renderOptions();
    await listsSettled(result);
    expect(result.current.hostName.options.map((option) => option.value)).toEqual(["Chicken", "Human", "Pig"]);
    const readsBefore = reads.length;

    rerender({ current: state({ hostGroup: "Avian" }) });
    expect(result.current.hostName.isLoading).toBe(true);
    expect(result.current.hostName.options).toEqual([]);
    await listsSettled(result);

    expect(result.current.hostName.options).toEqual([
      { value: "Chicken", count: 19_502 },
      { value: "Mallard Duck", count: 10_556 },
    ]);
    expect(reads.slice(readsBefore)).toEqual([
      expect.objectContaining({
        field: "host_common_name",
        rql: `and(${fluLineage},eq(host_group,Avian))`,
      }),
    ]);

    rerender({ current: state({ hostGroup: "Human" }) });
    await listsSettled(result);
    expect(result.current.hostName.options).toEqual([{ value: "Human", count: 192_018 }]);

    // Back to "Any": the unscoped list was kept, so nothing is read again.
    rerender({ current: state({ hostGroup: "" }) });
    await listsSettled(result);
    expect(result.current.hostName.options).toHaveLength(3);
    expect(reads.length).toBe(readsBefore + 2);
  });

  it("scopes the country list by the continent and reloads it when the continent changes", async () => {
    const reads = serveFacets((read) => {
      if (read.field !== "isolation_country") return undefined;
      return read.rql.includes("eq(geographic_group,Europe)")
        ? [bucket("Switzerland", 6_276), bucket("France", 7_233)]
        : [bucket("USA", 179_944), bucket("China", 25_067)];
    });

    const { result, rerender } = renderOptions();
    await listsSettled(result);
    expect(result.current.isolationCountry.options.map((option) => option.value)).toEqual(["China", "USA"]);
    const readsBefore = reads.length;

    rerender({ current: state({ geographicGroup: "Europe" }) });
    await listsSettled(result);

    expect(result.current.isolationCountry.options.map((option) => option.value)).toEqual([
      "France",
      "Switzerland",
    ]);
    expect(reads.slice(readsBefore)).toEqual([
      expect.objectContaining({
        field: "isolation_country",
        rql: `and(${fluLineage},eq(geographic_group,Europe))`,
      }),
    ]);
  });

  it("sends no new request when a field that neither scopes nor shows a list changes", async () => {
    const reads = serveFacets();

    const { result, rerender } = renderOptions();
    await listsSettled(result);
    const readsBefore = reads.length;

    rerender({ current: state({ virusTypes: ["A", "C"], season: "24-25", fullSubtype: ["H5N1"] }) });
    rerender({
      current: state({ virusTypes: ["A", "D"], stateProvince: "Texas", hostName: ["Chicken"], strainName: "A/x" }),
    });
    await act(async () => {
      await settleBackgroundWork();
    });

    expect(reads).toHaveLength(readsBefore);
  });

  it("keeps a list for an hour: a second mount on the same client reads nothing", async () => {
    const reads = serveFacets((read) => (read.field === "season" ? [bucket("24-25", 5)] : undefined));
    const { queryClient, wrapper } = createQueryClientHarness();

    const first = renderHook(() => useInfluenzaOptions(state()), { wrapper });
    await listsSettled(first.result);
    first.unmount();
    const readsBefore = reads.length;

    const second = renderHook(() => useInfluenzaOptions(state()), { wrapper });
    expect(second.result.current.season.options).toEqual([{ value: "24-25", count: 5 }]);
    expect(second.result.current.season.isLoading).toBe(false);
    await act(async () => {
      await settleBackgroundWork();
    });

    expect(reads).toHaveLength(readsBefore);
    queryClient.clear();
  });

  describe("only the lists whose controls are shown", () => {
    const fluALists: readonly FluOptionKey[] = [
      "fullSubtype",
      "h1CladeGlobal",
      "h1CladeUs",
      "h3Clade",
      "h5Clade",
      "subclade",
    ];
    const fluAFields = ["h1_clade_global", "h1_clade_us", "h3_clade", "h5_clade", "subclade"];

    function fluASubtypeReads(reads: readonly FacetRead[]) {
      return reads.filter((read) => read.field === "subtype" && read.rql === "eq(taxon_lineage_ids,2955291)");
    }

    function fluBSubtypeReads(reads: readonly FacetRead[]) {
      return reads.filter((read) => read.field === "subtype" && read.rql === "eq(taxon_lineage_ids,2955465)");
    }

    it("reads no influenza B subtype, source or passage list for the default form", async () => {
      const reads = serveFacets();

      const { result } = renderOptions();
      await listsSettled(result);
      await act(async () => {
        await settleBackgroundWork();
      });

      expect(fluBSubtypeReads(reads)).toEqual([]);
      expect(readsOf(reads, "isolation_source")).toEqual([]);
      expect(readsOf(reads, "passage")).toEqual([]);
      for (const key of hiddenByDefault) expect(result.current[key], key).toEqual(notRead);
    });

    it("reads the influenza B subtypes once, when influenza B is chosen", async () => {
      const reads = serveFacets((read) =>
        read.field === "subtype" && read.rql === "eq(taxon_lineage_ids,2955465)" ? [bucket("Victoria", 68)] : undefined,
      );

      const { result, rerender } = renderOptions();
      await listsSettled(result);
      const readsBefore = reads.length;

      rerender({ current: state({ virusTypes: ["A", "B"] }) });
      expect(result.current.fluBSubtype.isLoading).toBe(true);
      await listsSettled(result);

      expect(reads.slice(readsBefore)).toEqual([
        expect.objectContaining({ field: "subtype", rql: "eq(taxon_lineage_ids,2955465)" }),
      ]);
      expect(result.current.fluBSubtype.options).toEqual([{ value: "Victoria", count: 68 }]);
    });

    it("reads the source and passage lists once each, when the advanced options open", async () => {
      const reads = serveFacets((read) => (read.field === "passage" ? [bucket("Egg1", 12)] : undefined));

      const { result, rerender } = renderOptions();
      await listsSettled(result);
      const readsBefore = reads.length;

      rerender({ current: state({ showAdvanced: true }) });
      await listsSettled(result);

      expect(reads.slice(readsBefore).map((read) => read.field).sort()).toEqual(["isolation_source", "passage"]);
      expect(result.current.passage.options).toEqual([{ value: "Egg1", count: 12 }]);
    });

    it("reads the influenza A subtype and clade lists only once influenza A is chosen", async () => {
      const reads = serveFacets();

      const { result, rerender } = renderOptions(state({ virusTypes: ["C"] }));
      await listsSettled(result);
      await act(async () => {
        await settleBackgroundWork();
      });

      expect(fluASubtypeReads(reads)).toEqual([]);
      for (const field of fluAFields) expect(readsOf(reads, field), field).toEqual([]);
      for (const key of fluALists) expect(result.current[key], key).toEqual(notRead);
      const readsBefore = reads.length;

      rerender({ current: state({ virusTypes: ["A", "C"] }) });
      await listsSettled(result);

      expect(fluASubtypeReads(reads)).toHaveLength(1);
      for (const field of fluAFields) expect(readsOf(reads, field), field).toHaveLength(1);
      expect(reads.length - readsBefore).toBe(fluALists.length);
    });

    it("reads only the clade lists the subtype leaves shown", async () => {
      const reads = serveFacets();

      const { result } = renderOptions(state({ fullSubtype: ["H5N1"] }));
      await listsSettled(result);
      await act(async () => {
        await settleBackgroundWork();
      });

      expect(readsOf(reads, "h1_clade_global")).toEqual([]);
      expect(readsOf(reads, "h1_clade_us")).toEqual([]);
      expect(readsOf(reads, "h3_clade")).toEqual([]);
      expect(readsOf(reads, "h5_clade")).toHaveLength(1);
      expect(readsOf(reads, "subclade")).toHaveLength(1);
      expect(result.current.h3Clade).toEqual(notRead);
    });

    it("reads the State list only while the State select is shown, which takes the United States", async () => {
      const reads = serveFacets((read) => (read.field === "state_province" ? [bucket("Texas", 9)] : undefined));

      const { result, rerender } = renderOptions(state({ geographicGroup: "North America", isolationCountry: ["Canada"] }));
      await listsSettled(result);
      await act(async () => {
        await settleBackgroundWork();
      });
      expect(readsOf(reads, "state_province")).toEqual([]);
      expect(result.current.stateProvince).toEqual(notRead);

      rerender({ current: state({ geographicGroup: "North America", isolationCountry: ["Canada", "USA"] }) });
      await listsSettled(result);

      expect(readsOf(reads, "state_province")).toEqual([
        expect.objectContaining({ rql: `and(${fluLineage},eq(isolation_country,USA))` }),
      ]);
      expect(result.current.stateProvince.options).toEqual([{ value: "Texas", count: 9 }]);

      rerender({ current: state({ geographicGroup: "North America", isolationCountry: ["Canada"] }) });
      expect(result.current.stateProvince).toEqual(notRead);
    });

    it("shows a hidden list as not read, and shows it again from the cache when its control returns", async () => {
      const reads = serveFacets((read) => (read.field === "h3_clade" ? [bucket("K", 5_792)] : undefined));

      const { result, rerender } = renderOptions();
      await listsSettled(result);
      expect(result.current.h3Clade.options).toEqual([{ value: "K", count: 5_792 }]);
      const readsBefore = reads.length;

      rerender({ current: state({ virusTypes: ["C"] }) });
      expect(result.current.h3Clade).toEqual(notRead);

      rerender({ current: state() });
      expect(result.current.h3Clade).toEqual(
        listOf({ options: [{ value: "K", count: 5_792 }], isLoading: false, error: null }),
      );
      await act(async () => {
        await settleBackgroundWork();
      });
      expect(reads).toHaveLength(readsBefore);
    });
  });

  describe("gene and product", () => {
    it("send no request for a genome search", async () => {
      const reads = serveFacets();

      const { result } = renderOptions(state({ dataType: "genome" }));
      await listsSettled(result);
      await act(async () => {
        await settleBackgroundWork();
      });

      expect(reads.filter((read) => read.resource === "genome_feature")).toEqual([]);
      expect(result.current.gene).toEqual(notRead);
      expect(result.current.product).toEqual(notRead);
    });

    it("are read for a protein search, from the influenza CDS and mature-peptide features", async () => {
      const reads = serveFacets((read) => {
        if (read.field === "gene") return [bucket("PB2", 9), bucket("HA", 40), bucket("NA", 30)];
        if (read.field === "product") return [bucket("Hemagglutinin", 12), bucket("Neuraminidase", 11)];
        return undefined;
      });

      const { result } = renderOptions(state({ dataType: "protein" }));
      expect(result.current.gene.isLoading).toBe(true);
      expect(result.current.product.isLoading).toBe(true);
      await listsSettled(result);

      expect(result.current.gene.options).toEqual([
        { value: "HA", count: 40 },
        { value: "NA", count: 30 },
        { value: "PB2", count: 9 },
      ]);
      expect(result.current.product.options.map((option) => option.value)).toEqual([
        "Hemagglutinin",
        "Neuraminidase",
      ]);
      const featureReads = reads.filter((read) => read.resource === "genome_feature");
      expect(featureReads.map((read) => read.field).sort()).toEqual(["gene", "product"]);
      for (const read of featureReads)
        expect(read.rql).toBe(
          "and(in(taxon_id,(11320,2955291,11520,2955465,11552,2955935,2955744)),in(feature_type,(CDS,mat_peptide)))",
        );
    });

    it("start loading when the data type becomes protein, and read nothing more when it leaves", async () => {
      const reads = serveFacets((read) => (read.field === "gene" ? [bucket("HA", 40)] : undefined));

      const { result, rerender } = renderOptions(state({ dataType: "genome" }));
      await listsSettled(result);

      rerender({ current: state({ dataType: "protein" }) });
      expect(result.current.gene.isLoading).toBe(true);
      await listsSettled(result);
      expect(result.current.gene.options).toEqual([{ value: "HA", count: 40 }]);

      rerender({ current: state({ dataType: "genome" }) });
      expect(result.current.gene.isLoading).toBe(false);
      expect(reads.filter((read) => read.resource === "genome_feature")).toHaveLength(2);
    });
  });

  describe("when a list cannot be read", () => {
    afterEach(() => {
      onlineManager.setOnline(true);
    });

    it("surfaces that list's real message, and leaves the other lists whole", async () => {
      serveFacets((read) => {
        if (read.field === "season")
          return HttpResponse.json(
            { error: "Season index is rebuilding", code: "upstream_unavailable" },
            { status: 503 },
          );
        if (read.field === "geographic_group") return [bucket("Asia", 64_516), bucket("Europe", 36_704)];
        return undefined;
      });

      const { result } = renderOptions();
      await listsSettled(result);

      expect(result.current.season).toEqual(
        listOf({ options: [], isLoading: false, error: "Season index is rebuilding" }),
      );
      expect(result.current.geographicGroup).toEqual(
        listOf({
          options: [
            { value: "Asia", count: 64_516 },
            { value: "Europe", count: 36_704 },
          ],
          isLoading: false,
          error: null,
        }),
      );
      for (const key of fluOptionKeys.filter((entry) => entry !== "season"))
        expect(result.current[key].error, key).toBeNull();
    });

    it("keeps the gateway's own wording for an outage that answers with no message", async () => {
      serveFacets((read) =>
        read.field === "host_common_name"
          ? new Response("<html>Maintenance</html>", { status: 502, statusText: "Bad Gateway" })
          : undefined,
      );

      const { result } = renderOptions();
      await listsSettled(result);

      expect(result.current.hostName.error).toBe(
        "The BV-BRC data service is unavailable (HTTP 502 Bad Gateway).",
      );
      expect(result.current.hostName.options).toEqual([]);
    });

    it("condenses a long message instead of replacing it", async () => {
      const long = `Upstream said: ${"slow ".repeat(120)}`;
      serveFacets((read) =>
        read.field === "passage" ? HttpResponse.json({ error: long, code: "upstream_error" }, { status: 500 }) : undefined,
      );

      const { result } = renderOptions(everyGenomeList);
      await listsSettled(result);

      const message = result.current.passage.error ?? "";
      expect(message.startsWith("Upstream said: slow slow")).toBe(true);
      expect(message.endsWith("…")).toBe(true);
      expect(message.length).toBeLessThan(long.length);
      expect(message.length).toBeLessThanOrEqual(301);
    });

    it("fails a protein list on its own", async () => {
      serveFacets((read) => {
        if (read.field === "product")
          return HttpResponse.json({ error: "Feature index timed out", code: "gateway_timeout" }, { status: 504 });
        if (read.field === "gene") return [bucket("HA", 40)];
        return undefined;
      });

      const { result } = renderOptions(state({ dataType: "protein" }));
      await listsSettled(result);

      expect(result.current.product.error).toBe("Feature index timed out");
      expect(result.current.product.options).toEqual([]);
      expect(result.current.gene).toEqual(
        listOf({ options: [{ value: "HA", count: 40 }], isLoading: false, error: null }),
      );
    });

    it("reads only the failed list again when its retry runs, and keeps every other list as loaded", async () => {
      let seasonOutage = true;
      const reads = serveFacets((read) => {
        if (read.field === "season")
          return seasonOutage
            ? HttpResponse.json({ error: "Season index is rebuilding", code: "upstream_unavailable" }, { status: 503 })
            : [bucket("24-25", 27_751)];
        if (read.field === "geographic_group") return [bucket("Asia", 64_516)];
        return undefined;
      });

      const { result } = renderOptions();
      await listsSettled(result);
      expect(result.current.season.error).toBe("Season index is rebuilding");
      const readsBefore = reads.length;
      const geographyReadsBefore = readsOf(reads, "geographic_group").length;

      seasonOutage = false;
      act(() => {
        result.current.season.retry();
      });

      await waitFor(() => {
        expect(result.current.season.options).toEqual([{ value: "24-25", count: 27_751 }]);
      });
      expect(result.current.season.error).toBeNull();
      // One read, and it was Season's: no other list was reloaded.
      expect(reads).toHaveLength(readsBefore + 1);
      expect(readsOf(reads, "season")).toHaveLength(2);
      expect(readsOf(reads, "geographic_group")).toHaveLength(geographyReadsBefore);
      expect(result.current.geographicGroup.options).toEqual([{ value: "Asia", count: 64_516 }]);
    });

    it("reports its retry as running, with the error kept, until the read answers, for that list only", async () => {
      let outage = true;
      let release = () => {
        // Replaced below by the resolver of the gate.
      };
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      serveFacets(async (read) => {
        if (read.field !== "season") return undefined;
        if (outage)
          return HttpResponse.json({ error: "Season index is rebuilding", code: "upstream_unavailable" }, { status: 503 });
        await gate;
        return [bucket("24-25", 27_751)];
      });

      const { result } = renderOptions();
      await listsSettled(result);
      expect(result.current.season.error).toBe("Season index is rebuilding");
      expect(result.current.season.retrying).toBe(false);

      outage = false;
      act(() => {
        result.current.season.retry();
      });

      await waitFor(() => {
        expect(result.current.season.retrying).toBe(true);
      });
      // Still the error, not a loading list, while it reads again.
      expect(result.current.season.error).toBe("Season index is rebuilding");
      expect(result.current.season.isLoading).toBe(false);
      for (const key of fluOptionKeys.filter((entry) => entry !== "season"))
        expect(result.current[key].retrying, key).toBe(false);

      release();

      await waitFor(() => {
        expect(result.current.season.options).toEqual([{ value: "24-25", count: 27_751 }]);
      });
      expect(result.current.season.retrying).toBe(false);
      expect(result.current.season.error).toBeNull();
    });

    it("reports no retry running once a retry has answered, so a later read of the list loads anew", async () => {
      let release = () => {
        // Replaced below by the resolver of the gate.
      };
      let gate: Promise<void> | null = null;
      serveFacets(async (read) => {
        if (read.field !== "season") return undefined;
        if (gate) await gate;
        return HttpResponse.json({ error: "Season index is rebuilding", code: "upstream_unavailable" }, { status: 503 });
      });

      const { result, queryClient } = renderOptions();
      await listsSettled(result);
      act(() => {
        result.current.season.retry();
      });
      await waitFor(() => {
        expect(result.current.season.retrying).toBe(false);
      });
      // The retry answered with the same failure as a new error; the list shows it, no retry running.
      expect(result.current.season.error).toBe("Season index is rebuilding");

      gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      void queryClient.invalidateQueries({ queryKey: ["influenza-options", "season"] });
      await waitFor(() => {
        expect(result.current.season.isLoading).toBe(true);
      });
      // Not the old error under a retry nobody pressed: a list loading anew.
      expect(result.current.season.retrying).toBe(false);
      expect(result.current.season.error).toBeNull();
      release();
      await waitFor(() => {
        expect(result.current.season.isLoading).toBe(false);
      });
    });

    it("keeps a retry pressed while the browser is offline: the error stays and the Retry reads as running until the read answers", async () => {
      let outage = true;
      const reads = serveFacets((read) => {
        if (read.field !== "season") return undefined;
        return outage
          ? HttpResponse.json({ error: "Season index is rebuilding", code: "upstream_unavailable" }, { status: 503 })
          : [bucket("24-25", 27_751)];
      });

      const { result, queryClient } = renderOptions();
      await listsSettled(result);
      expect(result.current.season.error).toBe("Season index is rebuilding");

      // Offline, TanStack holds the read back (`fetchStatus: "paused"`) and resets the query's error to null.
      onlineManager.setOnline(false);
      outage = false;
      act(() => {
        result.current.season.retry();
      });
      await act(async () => {
        await settleBackgroundWork();
      });
      const [seasonQuery] = queryClient.getQueryCache().findAll({ queryKey: ["influenza-options", "season"] });
      expect(seasonQuery.state.fetchStatus).toBe("paused");
      expect(seasonQuery.state.error).toBeNull();
      expect(readsOf(reads, "season")).toHaveLength(1);

      // The list still shows the failure it is retrying, not an empty list with no Retry.
      expect(result.current.season.retrying).toBe(true);
      expect(result.current.season.error).toBe("Season index is rebuilding");
      expect(result.current.season.isLoading).toBe(false);

      onlineManager.setOnline(true);

      await waitFor(() => {
        expect(result.current.season.options).toEqual([{ value: "24-25", count: 27_751 }]);
      });
      expect(readsOf(reads, "season")).toHaveLength(2);
      expect(result.current.season.error).toBeNull();
      expect(result.current.season.retrying).toBe(false);
    });

    it("drops a retry whose list changes scope while it runs: the old error and retrying do not carry over", async () => {
      let release = () => {
        // Replaced below by the resolver of the gate.
      };
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let unscopedReads = 0;
      serveFacets(async (read) => {
        if (read.field !== "host_common_name") return undefined;
        if (read.rql.includes("host_group")) {
          await gate;
          return [bucket("Mallard Duck", 10_556)];
        }
        unscopedReads += 1;
        if (unscopedReads === 1)
          return HttpResponse.json({ error: "Host index is rebuilding", code: "upstream_unavailable" }, { status: 503 });
        await gate;
        return [bucket("Human", 192_018)];
      });

      const { result, rerender } = renderOptions();
      await listsSettled(result);
      expect(result.current.hostName.error).toBe("Host index is rebuilding");

      act(() => {
        result.current.hostName.retry();
      });
      await waitFor(() => {
        expect(result.current.hostName.retrying).toBe(true);
      });
      expect(result.current.hostName.error).toBe("Host index is rebuilding");

      // The user picks a host group while the retry runs: the list is another query now.
      rerender({ current: state({ hostGroup: "Avian" }) });

      await waitFor(() => {
        expect(result.current.hostName.retrying).toBe(false);
      });
      expect(result.current.hostName.error).toBeNull();
      expect(result.current.hostName.isLoading).toBe(true);
      expect(result.current.hostName.options).toEqual([]);

      release();
      await waitFor(() => {
        expect(result.current.hostName.options).toEqual([{ value: "Mallard Duck", count: 10_556 }]);
      });
      expect(result.current.hostName.retrying).toBe(false);
      expect(result.current.hostName.error).toBeNull();
    });

    it("drops a retry whose list is hidden while it runs: it reads as not read, and shows no stale error when shown again", async () => {
      let release = () => {
        // Replaced below by the resolver of the gate.
      };
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let passageReads = 0;
      serveFacets(async (read) => {
        if (read.field !== "passage") return undefined;
        passageReads += 1;
        if (passageReads === 1)
          return HttpResponse.json({ error: "Passage index is rebuilding", code: "upstream_unavailable" }, { status: 503 });
        await gate;
        return [bucket("P1", 12)];
      });

      const { result, rerender } = renderOptions(state({ showAdvanced: true }));
      await listsSettled(result);
      expect(result.current.passage.error).toBe("Passage index is rebuilding");

      act(() => {
        result.current.passage.retry();
      });
      await waitFor(() => {
        expect(result.current.passage.retrying).toBe(true);
      });

      // The advanced options close while the retry runs: the list reads as not read.
      rerender({ current: state({ showAdvanced: false }) });
      await waitFor(() => {
        expect(result.current.passage.retrying).toBe(false);
      });
      expect(result.current.passage).toEqual(
        expect.objectContaining({ options: [], isLoading: false, error: null, retrying: false }),
      );

      // They open again before the read answers: a list loading anew, not the old error under a Retry nobody pressed.
      rerender({ current: state({ showAdvanced: true }) });
      expect(result.current.passage.retrying).toBe(false);
      expect(result.current.passage.error).toBeNull();
      expect(result.current.passage.isLoading).toBe(true);

      release();
      await waitFor(() => {
        expect(result.current.passage.options).toEqual([{ value: "P1", count: 12 }]);
      });
      expect(result.current.passage.error).toBeNull();
      expect(result.current.passage.retrying).toBe(false);
    });

    it("has a retry for a list that is not read that does nothing", async () => {
      const reads = serveFacets();

      const { result } = renderOptions();
      await listsSettled(result);
      const readsBefore = reads.length;

      act(() => {
        result.current.passage.retry();
      });
      await act(async () => {
        await settleBackgroundWork();
      });

      expect(reads).toHaveLength(readsBefore);
    });
  });
});
