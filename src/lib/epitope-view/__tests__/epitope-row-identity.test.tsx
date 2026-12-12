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
import { epitopeCollectionProfile } from "../profile";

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

// Two epitopes of one protein: only `epitope_id` (and the sequence) tells them apart.
const first = {
  epitope_id: "15780",
  epitope_sequence: "SELECTED",
  organism: "Influenza A virus",
  protein_name: "Nucleoprotein",
};
const second = {
  epitope_id: "15781",
  epitope_sequence: "NEXT",
  organism: "Influenza A virus",
  protein_name: "Nucleoprotein",
};
const rows = [first, second];
// Only the member read carries a type, so a detail that shows one came from that read.
const typeById: Record<string, string> = {
  [first.epitope_id]: "Linear peptide",
  [second.epitope_id]: "Discontinuous peptide",
};

const repository = new DataRepository();

/** Serves the collection read and records every member read, answering it like the gateway: by `idField`. */
function serveEpitopes() {
  const memberReads: { idField: string | null; id: string | null }[] = [];
  server.use(
    http.get("/api/data/epitope", ({ request }) => {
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
        row: { ...row, epitope_type: typeById[row.epitope_id] },
      });
    }),
  );
  return memberReads;
}

/** The Epitopes table as `ResourceCollection` wires it: the profile's `idField` keys the table's rows and the hook's selection and detail read. */
function EpitopeCollection() {
  const [state, setState] = useState<CollectionState>({
    filters: {},
    page: 1,
    sort: "unsorted",
  });
  const collection = useResourceCollection({
    repository,
    resource: epitopeCollectionProfile.resource,
    idField: epitopeCollectionProfile.idField,
    fields: [epitopeCollectionProfile.idField, "epitope_sequence", "protein_name"],
    prefetchNextPage: false,
    state,
    onStateChange: setState,
  });
  const epitopeType = collection.detail?.epitope_type;
  return (
    <>
      <DataTable
        id="epitope-collection"
        resource={epitopeCollectionProfile.resource}
        idField={epitopeCollectionProfile.idField}
        data={collection.rows}
        columns={[...epitopeCollectionProfile.columns]}
        totalItems={collection.total}
        rowSelection={collection.selection}
        onRowSelectionChange={collection.setSelection}
      />
      <p>Detail type: {typeof epitopeType === "string" ? epitopeType : "none"}</p>
    </>
  );
}

describe("Epitopes collection row identity", () => {
  it("keys each row by its epitope_id, so selecting one epitope of a protein reads that epitope's record", async () => {
    const user = userEvent.setup();
    const memberReads = serveEpitopes();
    const Wrapper = createQueryClientWrapper();
    render(<EpitopeCollection />, { wrapper: Wrapper });

    const secondCheckbox = await screen.findByRole("checkbox", {
      name: `Select row ${second.epitope_id}`,
    });
    const firstCheckbox = screen.getByRole("checkbox", {
      name: `Select row ${first.epitope_id}`,
    });
    await user.click(secondCheckbox);

    expect(secondCheckbox).toBeChecked();
    expect(firstCheckbox).not.toBeChecked();
    expect(
      await screen.findByText("Detail type: Discontinuous peptide"),
    ).toBeInTheDocument();
    expect(memberReads).toEqual([
      { idField: "epitope_id", id: second.epitope_id },
    ]);
  });
});
