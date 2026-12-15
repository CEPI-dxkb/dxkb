import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { DataTable } from "@/components/shared/data-table";
import { useResourceCollection } from "@/hooks/views/use-resource-collection";
import { DataRepository } from "@/lib/data-api";
import type { CollectionState } from "@/lib/views/collection-state";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { featureCollectionProfile } from "../profile";

// jsdom has no layout, so the virtualizer draws every row.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({
    count,
    estimateSize,
  }: {
    count: number;
    estimateSize: () => number;
  }) => ({
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        start: index * estimateSize(),
        size: estimateSize(),
        end: (index + 1) * estimateSize(),
        key: index,
        lane: 0,
      })),
    getTotalSize: () => count * estimateSize(),
    measure: vi.fn(),
  }),
}));

// Two features of one genome: only `feature_id` (and `patric_id`) tells them apart.
const first = {
  feature_id: "PATRIC.1282460.2049.JX869059.CDS.1.100.fwd",
  patric_id: "fig|1282460.2049.peg.1",
  genome_id: "1282460.2049",
  product: "Selected feature",
};
const second = {
  feature_id: "PATRIC.1282460.2049.JX869059.CDS.101.200.fwd",
  patric_id: "fig|1282460.2049.peg.2",
  genome_id: "1282460.2049",
  product: "Next feature",
};
const rows = [first, second];
// Only the member read carries a gene, so a detail that shows one came from that read.
const geneById: Record<string, string> = {
  [first.feature_id]: "rpoB",
  [second.feature_id]: "dnaK",
};

const repository = new DataRepository();

/** Serves the collection read and records every member read, answering it like the gateway: by `idField`. */
function serveFeatures() {
  const memberReads: { idField: string | null; id: string | null }[] = [];
  server.use(
    http.get("/api/data/genome_feature", ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (params.get("operation") === "collection") {
        return HttpResponse.json({
          rows,
          total: rows.length,
          facets: {},
          page: 1,
          pageSize: 200,
        });
      }
      const idField = params.get("idField");
      const id = params.get("id");
      memberReads.push({ idField, id });
      const row = rows.find(
        (candidate) =>
          idField !== null &&
          candidate[idField as keyof typeof candidate] === id,
      );
      if (!row) {
        return HttpResponse.json({ error: "Not found" }, { status: 404 });
      }
      return HttpResponse.json({
        row: { ...row, gene: geneById[row.feature_id] },
      });
    }),
  );
  return memberReads;
}

/** The Features table as `ResourceCollection` wires it: the profile's `idField` keys the table's rows and the hook's selection and detail read. */
function FeatureCollection() {
  const [state, setState] = useState<CollectionState>({
    filters: {},
    page: 1,
    sort: "unsorted",
  });
  const collection = useResourceCollection({
    repository,
    resource: featureCollectionProfile.resource,
    idField: featureCollectionProfile.idField,
    fields: [featureCollectionProfile.idField, "patric_id", "product"],
    prefetchNextPage: false,
    state,
    onStateChange: setState,
  });
  const gene = collection.detail?.gene;
  return (
    <>
      <DataTable
        id="genome_feature-collection"
        resource={featureCollectionProfile.resource}
        idField={featureCollectionProfile.idField}
        data={collection.rows}
        columns={[...featureCollectionProfile.columns]}
        totalItems={collection.total}
        rowSelection={collection.selection}
        onRowSelectionChange={collection.setSelection}
      />
      <p>Detail gene: {typeof gene === "string" ? gene : "none"}</p>
    </>
  );
}

describe("Features collection row identity", () => {
  it("keys each row by its feature_id, so selecting one feature of a genome reads that feature's record", async () => {
    const user = userEvent.setup();
    const memberReads = serveFeatures();
    const Wrapper = createQueryClientWrapper();
    render(<FeatureCollection />, { wrapper: Wrapper });

    const secondCheckbox = await screen.findByRole("checkbox", {
      name: `Select row ${second.feature_id}`,
    });
    const firstCheckbox = screen.getByRole("checkbox", {
      name: `Select row ${first.feature_id}`,
    });
    await user.click(secondCheckbox);

    expect(secondCheckbox).toBeChecked();
    expect(firstCheckbox).not.toBeChecked();
    expect(await screen.findByText("Detail gene: dnaK")).toBeInTheDocument();
    expect(memberReads).toEqual([
      { idField: "feature_id", id: second.feature_id },
    ]);
  });
});
