import { createRef } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionRail } from "@/components/shared/grid/action-rail";
import {
  WorkspaceActionBar,
  workspaceActionBlockedReason,
  visibleWorkspaceActions,
  workspaceActions,
  type WorkspaceActionId,
} from "../workspace-action-bar";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";

const makeItem = (overrides?: Partial<WorkspaceItem>): WorkspaceItem => ({
  id: "id-1",
  path: "/user/home/data.fasta",
  name: "data.fasta",
  type: "contigs",
  size: 1024,
  createdAt: "2024-01-01",
  ownerId: "user@bvbrc",
  permissions: { user: "o", global: "n" },
  ...overrides,
});

const genomeGroupItem = makeItem({
  id: "group-1",
  path: "/user/home/Genome Groups/Brucella Group",
  name: "Brucella Group",
  type: "genome_group",
});
const genomeGroupItem2 = makeItem({
  id: "group-2",
  path: "/user/home/Genome Groups/Other Group",
  name: "Other Group",
  type: "genome_group",
});
const pdbItem = makeItem({
  id: "pdb-1",
  path: "/user/home/1abc.pdb",
  name: "1abc.pdb",
  type: "pdb",
});
const pdbItem2 = makeItem({
  id: "pdb-2",
  path: "/user/home/2xyz.pdb",
  name: "2xyz.pdb",
  type: "pdb",
});
const plainTxtItem = makeItem({
  id: "txt-1",
  path: "/user/home/notes.txt",
  name: "notes.txt",
  type: "txt",
});
const alignedFastaItem = makeItem({
  id: "afa-1",
  path: "/user/home/.msa1/msa1.afa",
  name: "msa1.afa",
  type: "aligned_protein_fasta",
});
const alignedDnaItem = makeItem({
  id: "afa-2",
  path: "/user/home/.msa2/msa2.afa",
  name: "msa2.afa",
  type: "aligned_dna_fasta",
});
const protectedHome = makeItem({
  id: "home",
  type: "folder",
  name: "home",
  path: "/alice@bvbrc/home",
});
const protectedGenomeGroups = makeItem({
  id: "genome-groups",
  type: "folder",
  name: "Genome Groups",
  path: "/alice@bvbrc/home/Genome Groups",
});
const jobResultItem = makeItem({
  id: "job-1",
  type: "job_result",
  name: "assembly",
  path: "/user/home/assembly",
});
const anyFile = makeItem();
const folderItem = makeItem({
  id: "folder-1",
  type: "folder",
  name: "My Project",
  path: "/alice@bvbrc/home/My Project",
});
const ownedWorkspace = makeItem({
  id: "workspace-1",
  type: "folder",
  name: "Project",
  path: "/alice@bvbrc/Project",
});
const viewOnlyWorkspace = makeItem({
  id: "workspace-2",
  type: "folder",
  name: "Shared",
  path: "/bob@bvbrc/Shared",
  permissions: { user: "r", global: "n" },
});
function sharedWorkspaceAs(user: string): WorkspaceItem {
  return makeItem({
    id: `shared-${user}`,
    type: "folder",
    name: "Team",
    path: "/bob@bvbrc/Team",
    ownerId: "bob@bvbrc",
    permissions: { user, global: "n" },
  });
}
const writableWorkspace = sharedWorkspaceAs("w");
const administeredWorkspace = sharedWorkspaceAs("a");
const fileInSharedWorkspace = makeItem({
  id: "shared-file",
  path: "/bob@bvbrc/Team/reads.fq",
  name: "reads.fq",
  ownerId: "bob@bvbrc",
  permissions: { user: "w", global: "n" },
});
const readOnlyFile = makeItem({
  id: "read-only",
  permissions: { user: "r", global: "n" },
});
// The user's own permission decides, not the global one.
const globallyWritableFile = makeItem({
  id: "global-write",
  permissions: { user: "r", global: "w" },
});

function byId(id: WorkspaceActionId) {
  const action = workspaceActions.find((candidate) => candidate.id === id);
  if (!action) throw new Error(`No workspace action "${id}"`);
  return action;
}

const tileLabels = [
  "View",
  "3D viewer",
  "MSA viewer",
  "Download",
  "Copy",
  "Move",
  "Rename",
  "Edit type",
  "Favorite",
  "Delete",
];
const tileLabelsWithShare = [
  ...tileLabels.slice(0, 9),
  "Share",
  ...tileLabels.slice(9),
];

const essentialFolder =
  "This folder is essential to your workspace and cannot be deleted.";
const renameOff =
  "Rename has been temporarily disabled while we address a technical issue.";
const ownerOnlyDelete = "Only a workspace's owner can delete it";
const ownerOnlyMove = "Only a workspace's owner can move it";

function tile(name: string | RegExp) {
  return screen.getByRole("button", { name });
}

describe("workspaceActionBlockedReason", () => {
  it.each([
    [[genomeGroupItem], "view", null],
    [[pdbItem], "view", "Select one genome group"],
    [[], "view", "Select one genome group"],
    [[genomeGroupItem, genomeGroupItem2], "view", "Select one item"],
    [[pdbItem], "viewer3d", null],
    [[plainTxtItem], "viewer3d", "Select one PDB file"],
    [[pdbItem, pdbItem2], "viewer3d", "Select one item"],
    [[alignedFastaItem], "msaViewer", null],
    [[alignedDnaItem], "msaViewer", null],
    // The MSA viewer only reads the file.
    [[{ ...alignedFastaItem, permissions: { user: "r" } }], "msaViewer", null],
    [[plainTxtItem], "msaViewer", "Select one aligned FASTA file"],
    [[alignedFastaItem, alignedDnaItem], "msaViewer", "Select one item"],
    [[protectedHome], "delete", essentialFolder],
    [[protectedGenomeGroups], "delete", essentialFolder],
    [[folderItem, protectedGenomeGroups], "delete", essentialFolder],
    [[folderItem], "delete", null],
    [[], "delete", "Select items you can edit"],
    [[readOnlyFile], "delete", "Select items you can edit"],
    [[globallyWritableFile], "delete", "Select items you can edit"],
    [[ownedWorkspace], "delete", null],
    [[writableWorkspace], "delete", ownerOnlyDelete],
    [[administeredWorkspace], "delete", ownerOnlyDelete],
    [[ownedWorkspace, writableWorkspace], "delete", ownerOnlyDelete],
    [[viewOnlyWorkspace], "delete", "Select items you can edit"],
    [[fileInSharedWorkspace], "delete", null],
    [[jobResultItem], "editType", 'Cannot change "job_result" type'],
    [[anyFile], "editType", null],
    [[readOnlyFile], "editType", "Select items you can edit"],
    [[anyFile], "rename", renameOff],
    [[ownedWorkspace], "share", null],
    [[], "share", "Select a workspace to share"],
    [[folderItem], "share", "Only a workspace can be shared"],
    [
      [viewOnlyWorkspace],
      "share",
      "Only a workspace's owner or an administrator can share it",
    ],
    [[], "download", "Select items to download"],
    [[anyFile, folderItem], "download", null],
    [[jobResultItem], "download", null],
    [[genomeGroupItem, anyFile], "download", null],
    [
      [genomeGroupItem],
      "download",
      "Select files, folders or job results to download",
    ],
    [
      [genomeGroupItem, genomeGroupItem2],
      "download",
      "Select files, folders or job results to download",
    ],
    [[], "copy", "Select items to copy"],
    [[readOnlyFile], "copy", null],
    [[], "move", "Select items you can edit"],
    [[readOnlyFile], "move", "Select items you can edit"],
    [[anyFile], "move", null],
    [[ownedWorkspace], "move", null],
    [[writableWorkspace], "move", ownerOnlyMove],
    [[administeredWorkspace], "move", ownerOnlyMove],
    [[ownedWorkspace, writableWorkspace], "move", ownerOnlyMove],
    [[viewOnlyWorkspace], "move", "Select items you can edit"],
    [[fileInSharedWorkspace], "move", null],
    [[folderItem], "favorite", null],
    [[anyFile], "favorite", "Only folders can be favorites"],
    [[], "favorite", "Only folders can be favorites"],
  ] as const)("%o %s -> %s", (selection, id, reason) => {
    expect(
      workspaceActionBlockedReason(byId(id), selection, { readOnly: false }),
    ).toBe(reason);
  });

  it("public workspaces keep View, Download and MSA viewer, as today", () => {
    const readOnly = { readOnly: true };
    expect(
      workspaceActionBlockedReason(byId("view"), [genomeGroupItem], readOnly),
    ).toBeNull();
    expect(
      workspaceActionBlockedReason(byId("download"), [anyFile], readOnly),
    ).toBeNull();
    expect(
      workspaceActionBlockedReason(
        byId("msaViewer"),
        [alignedFastaItem],
        readOnly,
      ),
    ).toBeNull();
    // Their own reasons still apply.
    expect(
      workspaceActionBlockedReason(byId("download"), [], readOnly),
    ).toBe("Select items to download");
    expect(
      workspaceActionBlockedReason(
        byId("download"),
        [genomeGroupItem],
        readOnly,
      ),
    ).toBe("Select files, folders or job results to download");
    for (const id of [
      "viewer3d",
      "copy",
      "move",
      "rename",
      "editType",
      "favorite",
      "share",
      "delete",
    ] as const) {
      // Even on an item the user owns, and ahead of the tile's own reason.
      expect(
        workspaceActionBlockedReason(byId(id), [pdbItem], readOnly),
      ).toBe("Public Workspaces are read-only");
      expect(workspaceActionBlockedReason(byId(id), [], readOnly)).toBe(
        "Public Workspaces are read-only",
      );
    }
  });
});

describe("WorkspaceActionBar", () => {
  it("renders ten tiles without Share, in order, whatever is selected", () => {
    render(<WorkspaceActionBar selection={[]} onAction={vi.fn()} />);

    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(tileLabels);
  });

  it("renders all eleven tiles, Share in its place, where the page lists workspaces", () => {
    render(
      <WorkspaceActionBar listsWorkspaces selection={[]} onAction={vi.fn()} />,
    );

    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(tileLabelsWithShare);
  });

  it("offers Share only to a page that lists workspaces", () => {
    expect(visibleWorkspaceActions(false).map((action) => action.label)).toEqual(
      tileLabels,
    );
    expect(visibleWorkspaceActions(true).map((action) => action.label)).toEqual(
      tileLabelsWithShare,
    );
  });

  it("enables Share on one owned workspace and runs it", async () => {
    const onAction = vi.fn();
    render(
      <WorkspaceActionBar
        listsWorkspaces
        selection={[ownedWorkspace]}
        onAction={onAction}
      />,
    );

    expect(tile("Share")).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(tile("Share"));
    expect(onAction).toHaveBeenCalledWith("share", [ownedWorkspace]);
  });

  it("disables Share on a workspace the user may only view, with its reason", () => {
    render(
      <WorkspaceActionBar
        listsWorkspaces
        selection={[viewOnlyWorkspace]}
        onAction={vi.fn()}
      />,
    );

    expect(tile("Share")).toHaveAttribute("aria-disabled", "true");
    expect(tile("Share")).toHaveAccessibleDescription(
      "Only a workspace's owner or an administrator can share it",
    );
  });

  it("keeps Share disabled in a read-only listing, ahead of its own reason", () => {
    render(
      <WorkspaceActionBar
        listsWorkspaces
        readOnly
        selection={[ownedWorkspace]}
        onAction={vi.fn()}
      />,
    );

    expect(tile("Share")).toHaveAttribute("aria-disabled", "true");
    expect(tile("Share")).toHaveAccessibleDescription(
      "Public Workspaces are read-only",
    );
  });

  it("leaves naming the tile group to the rail that holds it", () => {
    render(
      <ActionRail
        open
        onToggle={vi.fn()}
        panelBodyId={undefined}
        narrow={false}
      >
        <WorkspaceActionBar selection={[]} onAction={vi.fn()} />
      </ActionRail>,
    );

    expect(screen.getAllByRole("group")).toHaveLength(1);
    expect(
      within(screen.getByRole("group", { name: "Actions" }))
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(tileLabels);
  });

  it("lays its tiles out as a row below md, where the shell stacks the rail under the table", () => {
    render(
      <ActionRail open onToggle={vi.fn()} panelBodyId={undefined} narrow>
        <WorkspaceActionBar selection={[]} onAction={vi.fn()} />
      </ActionRail>,
    );
    const view = screen.getByRole("button", { name: "View" });
    expect(view.parentElement).toHaveClass("flex-col", "max-md:flex-row");
  });

  it("has no Guide tile: the page header's help button opens the guide", () => {
    render(<WorkspaceActionBar selection={[anyFile]} onAction={vi.fn()} />);

    expect(screen.queryByRole("button", { name: /guide/i })).toBeNull();
  });

  it("disables every tile in place with its reason when nothing is selected", async () => {
    const onAction = vi.fn();
    render(<WorkspaceActionBar selection={[]} onAction={onAction} />);

    const expected: Record<string, string> = {
      View: "Select one genome group",
      "3D viewer": "Select one PDB file",
      "MSA viewer": "Select one aligned FASTA file",
      Download: "Select items to download",
      Copy: "Select items to copy",
      Move: "Select items you can edit",
      Rename: renameOff,
      "Edit type": "Select items you can edit",
      Favorite: "Only folders can be favorites",
      Delete: "Select items you can edit",
    };
    for (const [name, reason] of Object.entries(expected)) {
      expect(tile(name)).toHaveAttribute("aria-disabled", "true");
      expect(tile(name)).toHaveAccessibleDescription(reason);
    }
    await userEvent.click(tile("Delete"));
    await userEvent.click(tile("Copy"));
    expect(onAction).not.toHaveBeenCalled();
  });

  it("keeps a public workspace's write tiles listed, disabled with the read-only reason", () => {
    render(
      <WorkspaceActionBar readOnly selection={[folderItem]} onAction={vi.fn()} />,
    );

    for (const name of ["Copy", "Move", "Rename", "Edit type", "Favorite", "Delete"]) {
      expect(tile(name)).toHaveAttribute("aria-disabled", "true");
      expect(tile(name)).toHaveAccessibleDescription(
        "Public Workspaces are read-only",
      );
    }
    expect(tile(/^Download/)).not.toHaveAttribute("aria-disabled", "true");
  });

  it.each([
    ["View", "view", genomeGroupItem],
    ["3D viewer", "viewer3d", pdbItem],
    ["MSA viewer", "msaViewer", alignedFastaItem],
    ["Copy", "copy", anyFile],
    ["Move", "move", anyFile],
    ["Edit type", "editType", anyFile],
    ["Favorite", "favorite", folderItem],
    ["Delete", "delete", folderItem],
  ] as const)(
    "runs %s on the selection when it can",
    async (name, id, item) => {
      const onAction = vi.fn();
      render(<WorkspaceActionBar selection={[item]} onAction={onAction} />);

      expect(tile(name)).not.toHaveAttribute("aria-disabled", "true");
      await userEvent.click(tile(name));
      expect(onAction).toHaveBeenCalledWith(id, [item]);
    },
  );

  it("puts the count bubble on Download, and nowhere else", async () => {
    const onAction = vi.fn();
    const selection = [anyFile, folderItem];
    const { container } = render(
      <WorkspaceActionBar selection={selection} onAction={onAction} />,
    );

    const download = tile("Download (2 selected)");
    expect(
      container.querySelectorAll('[data-slot="rail-tile-badge"]'),
    ).toHaveLength(1);
    expect(
      download.querySelector('[data-slot="rail-tile-badge"]'),
    ).toHaveTextContent("2");
    await userEvent.click(download);
    expect(onAction).toHaveBeenCalledWith("download", selection);
  });

  it("counts only what Download will fetch from a mixed selection", () => {
    const { container } = render(
      <WorkspaceActionBar
        selection={[anyFile, genomeGroupItem]}
        onAction={vi.fn()}
      />,
    );

    expect(tile("Download (1 of 2 selected)")).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(
      container.querySelector('[data-slot="rail-tile-badge"]'),
    ).toHaveTextContent("1");
  });

  it("draws no bubble on a blocked Download", () => {
    const { container } = render(
      <WorkspaceActionBar selection={[]} onAction={vi.fn()} />,
    );

    expect(
      container.querySelector('[data-slot="rail-tile-badge"]'),
    ).toBeNull();
  });

  it("disables Download in place on a selection it cannot download, with its reason and no bubble", async () => {
    const onAction = vi.fn();
    const onActionIntent = vi.fn();
    const { container } = render(
      <WorkspaceActionBar
        selection={[genomeGroupItem]}
        onAction={onAction}
        onActionIntent={onActionIntent}
      />,
    );

    expect(tile("Download")).toHaveAttribute("aria-disabled", "true");
    expect(tile("Download")).toHaveAccessibleDescription(
      "Select files, folders or job results to download",
    );
    expect(container.querySelector('[data-slot="rail-tile-badge"]')).toBeNull();
    await userEvent.click(tile("Download"));
    expect(onAction).not.toHaveBeenCalled();
    expect(onActionIntent).not.toHaveBeenCalled();
  });

  it("draws Delete red", () => {
    render(<WorkspaceActionBar selection={[folderItem]} onAction={vi.fn()} />);

    expect(tile("Delete")).toHaveAttribute("data-variant", "rail-destructive");
    expect(tile("Copy")).toHaveAttribute("data-variant", "rail");
  });

  it("fills the Favorite star when the selected folder is a favorite", () => {
    const { rerender } = render(
      <WorkspaceActionBar selection={[folderItem]} onAction={vi.fn()} />,
    );
    expect(tile("Favorite").querySelector("svg")).not.toHaveClass(
      "fill-current",
    );

    rerender(
      <WorkspaceActionBar
        selection={[folderItem]}
        isCurrentSelectionFavorite
        onAction={vi.fn()}
      />,
    );
    expect(tile("Favorite").querySelector("svg")).toHaveClass("fill-current");
  });

  it("shows an action in flight on its tile and blocks it", async () => {
    const onAction = vi.fn();
    render(
      <WorkspaceActionBar
        selection={[folderItem]}
        loadingActionIds={["delete"]}
        onAction={onAction}
      />,
    );

    expect(tile("Delete")).toHaveAttribute("aria-busy", "true");
    expect(tile("Delete")).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(tile("Delete"));
    expect(onAction).not.toHaveBeenCalled();
  });

  it("shows a tile whose dialog is still loading as busy, still enabled, and a press still runs", async () => {
    const onAction = vi.fn();
    render(
      <WorkspaceActionBar
        selection={[folderItem]}
        busyActionIds={["delete"]}
        onAction={onAction}
      />,
    );

    expect(tile("Delete")).toHaveAttribute("aria-busy", "true");
    expect(tile("Delete")).not.toHaveAttribute("aria-disabled", "true");
    expect(tile("Delete")).not.toBeDisabled();
    expect(tile("Copy")).not.toHaveAttribute("aria-busy");
    await userEvent.click(tile("Delete"));
    expect(onAction).toHaveBeenCalledWith("delete", [folderItem]);
  });

  it("reports intent on a tile that can run, and none on a blocked one", () => {
    const onActionIntent = vi.fn();
    render(
      <WorkspaceActionBar
        selection={[anyFile]}
        onAction={vi.fn()}
        onActionIntent={onActionIntent}
      />,
    );

    fireEvent.pointerEnter(tile(/^Download/));
    fireEvent.focus(tile("Copy"));
    fireEvent.pointerEnter(tile("Rename"));
    fireEvent.focus(tile("Favorite"));

    expect(onActionIntent.mock.calls).toEqual([["download"], ["copy"]]);
  });

  it("attaches the refs a dialog hands focus back to", () => {
    const deleteRef = createRef<HTMLButtonElement>();
    const moveRef = createRef<HTMLButtonElement>();
    render(
      <WorkspaceActionBar
        selection={[]}
        onAction={vi.fn()}
        actionRefs={{ delete: deleteRef, move: moveRef }}
      />,
    );

    expect(deleteRef.current).toBe(tile("Delete"));
    expect(moveRef.current).toBe(tile("Move"));
  });
});
