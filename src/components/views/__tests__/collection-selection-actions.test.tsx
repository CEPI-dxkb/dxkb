import type { ComponentProps } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CancelledError } from "@tanstack/react-query";
import {
  selectionGenomesMaxRows,
  selectionGroupMaxRows,
  selectionListMaxIds,
  selectionServicesMaxIds,
  selectionServicesMaxRows,
} from "@/lib/views/collection-selection";

const { push, copyDialog, groupDialog } = vi.hoisted(() => ({
  push: vi.fn(),
  groupDialog: {
    onCreate: undefined as
      | ((folderPath: string, name: string) => Promise<void>)
      | undefined,
    onAppend: undefined as ((path: string) => Promise<void>) | undefined,
  },
  copyDialog: {
    onCopy: undefined as
      | ((columnMode: "all" | "selected", includeHeaders: boolean) => Promise<void>)
      | undefined,
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/taxonomy/2955291",
  useSearchParams: () => new URLSearchParams("tab=strains"),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({
    user: { username: "alice", realm: "BVBRC" },
    isAuthenticated: true,
  }),
}));
vi.mock("@/contexts/workspace-repository-context", () => ({
  useWorkspaceRepository: () => ({
    createFolder: vi.fn(),
    createIdGroup: vi.fn(),
    appendToIdGroup: vi.fn(),
  }),
}));
vi.mock("../collection-copy-dialog", () => ({
  CollectionCopyDialog: ({
    onCopy,
  }: {
    onCopy: typeof copyDialog.onCopy;
  }) => {
    copyDialog.onCopy = onCopy;
    return null;
  },
}));
vi.mock("../selection-service-chooser", () => ({
  SelectionServiceChooser: ({
    open,
    ids,
    signInHref,
  }: {
    open: boolean;
    ids: readonly string[];
    signInHref: string;
  }) =>
    open ? (
      <div data-testid="selection-services" data-sign-in-href={signInHref}>
        {ids.join(",")}
      </div>
    ) : null,
}));
vi.mock("@/components/workspace/selection-to-group-dialog", () => ({
  SelectionToGroupDialog: ({
    open,
    ids,
    onCreate,
    onAppend,
  }: {
    open: boolean;
    ids: readonly string[];
    onCreate: typeof groupDialog.onCreate;
    onAppend: typeof groupDialog.onAppend;
  }) => {
    groupDialog.onCreate = onCreate;
    groupDialog.onAppend = onAppend;
    return open ? (
      <div data-testid="selection-group">{ids.join(",")}</div>
    ) : null;
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import { stubNumberLocale } from "@/test-helpers/number-locale";
import { CollectionSelectionActions } from "../collection-selection-actions";
import {
  featureCollectionSelectionActionIds,
  sequenceSelectionActionIds,
  strainSelectionActionIds,
} from "../collection-selection-action-ids";

function renderFeatureActions(
  overrides: Partial<ComponentProps<typeof CollectionSelectionActions>>,
) {
  render(
    <CollectionSelectionActions
      searchType="genome_feature"
      label="Features"
      actionIds={featureCollectionSelectionActionIds}
      idField="feature_id"
      idKind="feature"
      genomeIdField="genome_id"
      selectedCount={3}
      columns={[{ id: "feature_id", label: "Feature ID" }]}
      columnVisibility={{ feature_id: true }}
      resolveActionRows={vi.fn(() => Promise.resolve([]))}
      onError={vi.fn()}
      {...overrides}
    />,
  );
}

function renderStrainActions(
  overrides: Partial<ComponentProps<typeof CollectionSelectionActions>>,
) {
  render(
    <CollectionSelectionActions
      searchType="strain"
      label="Strains"
      actionIds={strainSelectionActionIds}
      idField="genome_ids"
      selectedCount={2}
      columns={[{ id: "strain", label: "Strain" }]}
      columnVisibility={{ strain: true }}
      resolveActionRows={vi.fn(() => Promise.resolve([]))}
      onError={vi.fn()}
      {...overrides}
    />,
  );
}

describe("CollectionSelectionActions", () => {
  beforeEach(() => {
    push.mockReset();
  });

  it("rejects a second selection action while the first is still resolving", async () => {
    const user = userEvent.setup();
    let resolveRows: ((rows: Record<string, unknown>[]) => void) | undefined;
    const resolveActionRows = vi.fn(
      () =>
        new Promise<Record<string, unknown>[]>((resolve) => {
          resolveRows = resolve;
        }),
    );
    const onError = vi.fn();
    renderStrainActions({ resolveActionRows, onError });

    await user.click(screen.getByRole("button", { name: /^services$/i }));

    const groupButton = screen.getByRole("button", { name: /^group$/i });
    expect(groupButton).toHaveAttribute("aria-disabled", "true");
    await user.click(groupButton);
    expect(resolveActionRows).toHaveBeenCalledTimes(1);
    expect(resolveActionRows).toHaveBeenCalledWith(
      ["genome_ids"],
      selectionServicesMaxRows,
      "Services",
    );

    await act(async () => {
      resolveRows?.([{ genome_ids: ["11320.1", "11320.2"] }]);
      await Promise.resolve();
    });

    expect(await screen.findByTestId("selection-services")).toHaveTextContent(
      "11320.1,11320.2",
    );
    expect(screen.queryByTestId("selection-group")).not.toBeInTheDocument();
    expect(onError).not.toHaveBeenCalledWith(expect.any(String));
  });

  it("passes a readable sign-in redirect back to the current collection", async () => {
    const user = userEvent.setup();
    renderStrainActions({
      resolveActionRows: vi.fn(() =>
        Promise.resolve([{ genome_ids: ["11320.1"] }]),
      ),
    });

    await user.click(screen.getByRole("button", { name: /^services$/i }));

    expect(await screen.findByTestId("selection-services")).toHaveAttribute(
      "data-sign-in-href",
      "/sign-in?redirect=/taxonomy/2955291?tab%3Dstrains",
    );
  });

  it("re-enables the other actions once the pending one settles", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    renderStrainActions({
      resolveActionRows: vi.fn(() =>
        Promise.resolve([{ genome_ids: ["11320.1"] }]),
      ),
      onError,
    });

    await user.click(screen.getByRole("button", { name: /^services$/i }));
    await screen.findByTestId("selection-services");

    await user.click(screen.getByRole("button", { name: /^group$/i }));
    expect(await screen.findByTestId("selection-group")).toHaveTextContent(
      "11320.1",
    );
    expect(onError).not.toHaveBeenCalledWith(expect.any(String));
  });

  it("keeps the group's IDs when SERVICES resolves a different selection", async () => {
    const user = userEvent.setup();
    const resolveActionRows = vi
      .fn()
      .mockResolvedValueOnce([{ genome_ids: ["11320.1"] }])
      .mockResolvedValueOnce([{ genome_ids: ["11320.2"] }]);
    renderStrainActions({ resolveActionRows });

    await user.click(screen.getByRole("button", { name: /^group$/i }));
    await screen.findByTestId("selection-group");
    await user.click(screen.getByRole("button", { name: /^services$/i }));

    expect(await screen.findByTestId("selection-services")).toHaveTextContent(
      "11320.2",
    );
    expect(screen.getByTestId("selection-group")).toHaveTextContent("11320.1");
  });

  it.each([
    {
      idKind: "genome" as const,
      idField: "genome_ids",
      row: { genome_ids: ["11320.1"] },
      title: "Genome Group",
    },
    {
      idKind: "feature" as const,
      idField: "feature_id",
      row: { feature_id: "fig|11320.1.peg.1" },
      title: "Feature Group",
    },
  ])(
    "confirms $title creates and appends with the group's quoted name",
    async ({ idKind, idField, row, title }) => {
      const user = userEvent.setup();
      vi.mocked(toast.success).mockClear();
      renderStrainActions({
        idKind,
        idField,
        resolveActionRows: vi.fn(() => Promise.resolve([row])),
      });

      await user.click(screen.getByRole("button", { name: /^group$/i }));
      await screen.findByTestId("selection-group");

      await act(async () => {
        await groupDialog.onCreate?.(`/alice/home/${title}s`, "test group 3");
      });
      expect(toast.success).toHaveBeenLastCalledWith(
        `Created ${title}: "test group 3"`,
      );

      await act(async () => {
        await groupDialog.onAppend?.(`/alice/home/${title}s/older group`);
      });
      expect(toast.success).toHaveBeenLastCalledWith(
        `Updated ${title}: "older group"`,
      );
    },
  );

  it("rejects a selection whose rows flatten past the services ID ceiling", async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 20 }, (_, row) => ({
      genome_ids: Array.from(
        { length: 40 },
        (_, segment) => `1132${String(row)}.${String(segment)}`,
      ),
    }));
    const onError = vi.fn();
    renderStrainActions({
      selectedCount: rows.length,
      resolveActionRows: vi.fn(() => Promise.resolve(rows)),
      onError,
    });

    await user.click(screen.getByRole("button", { name: /^services$/i }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        `This selection resolves to 800 genome IDs; Services supports at most ${selectionServicesMaxIds.toLocaleString()}. Narrow the selection and try again.`,
      );
    });
    expect(screen.queryByTestId("selection-services")).not.toBeInTheDocument();
  });

  it("condenses a very long failure to resolve the selection and shows a thrown string as is", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    renderStrainActions({
      resolveActionRows: vi
        .fn()
        .mockRejectedValueOnce(new Error("x".repeat(500)))
        .mockRejectedValueOnce("offline"),
      onError,
    });

    await user.click(screen.getByRole("button", { name: /^services$/i }));
    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(`${"x".repeat(300)}…`);
    });
    await user.click(screen.getByRole("button", { name: /^services$/i }));
    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith("offline");
    });
  });

  it("opens the Genome list when the flattened IDs stay under the list ceiling", async () => {
    const user = userEvent.setup();
    renderStrainActions({
      resolveActionRows: vi.fn(() =>
        Promise.resolve([{ genome_ids: ["11320.1", "11320.2"] }]),
      ),
    });

    await user.click(screen.getByRole("button", { name: /^genomes$/i }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(
        "/genome?rql=in(genome_id,(11320.1,11320.2))",
      );
    });
  });

  it("preserves the list URL validation error and releases the pending action", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    const longIds = Array.from(
      { length: 100 },
      (_, index) => `${String(index)}.${"x".repeat(90)}`,
    );
    renderStrainActions({
      resolveActionRows: vi.fn(() =>
        Promise.resolve([{ genome_ids: longIds }]),
      ),
      onError,
    });

    await user.click(screen.getByRole("button", { name: /^genomes$/i }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        "This selection contains too many genome IDs to open safely. Narrow the selection or create a Genome Group.",
      );
    });
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^services$/i })).not.toHaveAttribute("aria-disabled", "true");
  });

  it.each(["services", "group"])(
    "drops %s quietly when the query it waits for is replaced",
    async (actionId) => {
      const user = userEvent.setup();
      const onError = vi.fn();
      renderStrainActions({
        resolveActionRows: vi.fn(() => Promise.reject(new CancelledError())),
        onError,
      });

      const button = screen.getByRole("button", {
        name: new RegExp(`^${actionId}$`, "i"),
      });
      await user.click(button);

      await waitFor(() => {
        expect(button).not.toHaveAttribute("aria-disabled", "true");
      });
      expect(onError).not.toHaveBeenCalledWith(expect.any(String));
      expect(screen.queryByTestId("selection-services")).not.toBeInTheDocument();
      expect(screen.queryByTestId("selection-group")).not.toBeInTheDocument();
    },
  );

  it("drops COPY quietly when the query it waits for is replaced", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    Object.assign(copyDialog, { onCopy: undefined });
    renderStrainActions({
      resolveActionRows: vi.fn(() => Promise.reject(new CancelledError())),
    });

    // The dialog mounts on the first COPY press.
    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    await waitFor(() => {
      expect(copyDialog.onCopy).toBeDefined();
    });

    await expect(copyDialog.onCopy?.("all", true)).resolves.toBeUndefined();
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the rows and counts them in its toast, formatted", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText");
    vi.mocked(toast.success).mockClear();
    Object.assign(copyDialog, { onCopy: undefined });
    const rows = Array.from({ length: 1234 }, (_, index) => ({
      strain: `strain-${String(index)}`,
    }));
    renderStrainActions({ resolveActionRows: vi.fn(() => Promise.resolve(rows)) });

    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    await waitFor(() => {
      expect(copyDialog.onCopy).toBeDefined();
    });
    await copyDialog.onCopy?.("all", false);

    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText.mock.calls[0][0].split("\n")).toHaveLength(1234);
    expect(toast.success).toHaveBeenCalledWith(
      "Copied 1,234 selected strains to your clipboard",
    );
  });

  it("rejects, for its dialog to report, when the page has no clipboard", async () => {
    const user = userEvent.setup();
    vi.mocked(toast.success).mockClear();
    Object.assign(copyDialog, { onCopy: undefined });
    renderStrainActions({
      resolveActionRows: vi.fn(() => Promise.resolve([{ strain: "a" }])),
    });
    await user.click(screen.getByRole("button", { name: /^copy$/i }));
    await waitFor(() => {
      expect(copyDialog.onCopy).toBeDefined();
    });

    // An insecure context has no `navigator.clipboard`.
    vi.stubGlobal("navigator", {});
    try {
      const copied = copyDialog.onCopy?.("all", true);
      await expect(copied).rejects.toThrow(
        "Could not copy to the clipboard: the page has no clipboard access (it needs a secure connection)",
      );
      // The browser's own error stays attached, for devtools and logs.
      await expect(copied).rejects.toHaveProperty(
        "cause.message",
        "the page has no clipboard access (it needs a secure connection)",
      );
    } finally {
      vi.unstubAllGlobals();
    }
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("CollectionSelectionActions GENOMES id source", () => {
  beforeEach(() => {
    push.mockReset();
  });

  it("opens the Feature rows' de-duplicated genomes from genomeIdField", async () => {
    const user = userEvent.setup();
    const resolveActionRows = vi.fn(() =>
      Promise.resolve([
        { genome_id: "11320.1" },
        { genome_id: "11320.2" },
        { genome_id: "11320.1" },
      ]),
    );
    renderFeatureActions({ resolveActionRows });

    await user.click(screen.getByRole("button", { name: /^genomes$/i }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(
        "/genome?rql=in(genome_id,(11320.1,11320.2))",
      );
    });
    expect(resolveActionRows).toHaveBeenCalledWith(
      ["genome_id"],
      selectionGenomesMaxRows,
      "Genomes",
    );
    expect(resolveActionRows).not.toHaveBeenCalledWith(
      ["feature_id"],
      expect.anything(),
      expect.anything(),
    );
  });

  it("reports Feature rows with no genome instead of opening the list", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    renderFeatureActions({
      resolveActionRows: vi.fn(() =>
        Promise.resolve([
          { feature_id: "fig|11320.1.peg.1" },
          { feature_id: "fig|11320.1.peg.2" },
        ]),
      ),
      onError,
    });

    await user.click(screen.getByRole("button", { name: /^genomes$/i }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        "No genomes are associated with this selection.",
      );
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("rejects Feature rows whose distinct genomes pass the list ceiling", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    const distinctGenomes = selectionListMaxIds + 1;
    renderFeatureActions({
      resolveActionRows: vi.fn(() =>
        Promise.resolve(
          Array.from({ length: distinctGenomes }, (_, index) => ({
            feature_id: `fig|11320.${String(index)}.peg.1`,
            genome_id: `11320.${String(index)}`,
          })),
        ),
      ),
      onError,
    });

    await user.click(screen.getByRole("button", { name: /^genomes$/i }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        `This selection resolves to ${distinctGenomes.toLocaleString()} genome IDs; Genomes supports at most ${selectionListMaxIds.toLocaleString()}. Narrow the selection or create a Genome Group.`,
      );
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("writes the resolved count as the grids do, whatever the browser's locale", async () => {
    stubNumberLocale("de-DE");
    const user = userEvent.setup();
    const onError = vi.fn();
    renderFeatureActions({
      resolveActionRows: vi.fn(() =>
        Promise.resolve(
          Array.from({ length: 1200 }, (_, index) => ({
            feature_id: `fig|11320.${String(index)}.peg.1`,
            genome_id: `11320.${String(index)}`,
          })),
        ),
      ),
      onError,
    });

    await user.click(screen.getByRole("button", { name: /^genomes$/i }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        "This selection resolves to 1,200 genome IDs; Genomes supports at most 500. Narrow the selection or create a Genome Group.",
      );
    });
  });

  it("keeps the Feature rail's GROUP on feature IDs", async () => {
    const user = userEvent.setup();
    const resolveActionRows = vi.fn(() =>
      Promise.resolve([
        { feature_id: "fig|11320.1.peg.1", genome_id: "11320.1" },
        { feature_id: "fig|11320.2.peg.1", genome_id: "11320.2" },
      ]),
    );
    renderFeatureActions({ resolveActionRows });

    await user.click(screen.getByRole("button", { name: /^group$/i }));

    expect(await screen.findByTestId("selection-group")).toHaveTextContent(
      "fig|11320.1.peg.1,fig|11320.2.peg.1",
    );
    expect(resolveActionRows).toHaveBeenCalledWith(
      ["feature_id"],
      selectionGroupMaxRows,
      "Group",
    );
    expect(resolveActionRows).not.toHaveBeenCalledWith(
      ["genome_id"],
      expect.anything(),
      expect.anything(),
    );
  });

  it("reads a Sequence rail's genomes from its idField", async () => {
    const user = userEvent.setup();
    const resolveActionRows = vi.fn(() =>
      Promise.resolve([{ genome_id: "11320.1" }, { genome_id: "11320.2" }]),
    );
    render(
      <CollectionSelectionActions
        searchType="genome_sequence"
        label="Sequences"
        actionIds={sequenceSelectionActionIds}
        idField="genome_id"
        selectedCount={2}
        columns={[{ id: "sequence_id", label: "Sequence ID" }]}
        columnVisibility={{ sequence_id: true }}
        resolveActionRows={resolveActionRows}
        onError={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^genomes$/i }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(
        "/genome?rql=in(genome_id,(11320.1,11320.2))",
      );
    });
    expect(resolveActionRows).toHaveBeenCalledWith(
      ["genome_id"],
      selectionGenomesMaxRows,
      "Genomes",
    );
  });
});
