import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ComponentProps } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import { preloadWorkspaceDialog } from "../lazy-workspace-dialogs";
import { WorkspaceToolbar } from "../workspace-toolbar";

vi.mock("../lazy-workspace-dialogs", () => ({
  preloadWorkspaceDialog: vi.fn(),
}));

stubMenuLayout();

type ToolbarProps = ComponentProps<typeof WorkspaceToolbar>;

const importWait = { timeout: 5_000 };

function renderToolbar(overrides: Partial<ToolbarProps> = {}) {
  const props: ToolbarProps = {
    searchQuery: "",
    onSearchChange: vi.fn(),
    typeFilter: "all",
    onTypeFilterChange: vi.fn(),
    typeCounts: { folder: 3, contigs: 2 },
    showHiddenFiles: false,
    onShowHiddenFilesChange: vi.fn(),
    onNewFolder: vi.fn(),
    onUpload: vi.fn(),
    ...overrides,
  };
  render(<WorkspaceToolbar {...props} />);
  return props;
}

async function openActionsMenu() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "More actions" }));
  return { user, menu: await screen.findByRole("menu") };
}

describe("WorkspaceToolbar", () => {
  beforeEach(() => {
    stubMatchMedia();
  });

  it("holds the search, Filters, the Hidden files switch and the folder actions", () => {
    renderToolbar();

    expect(
      screen.getByRole("searchbox", { name: "Search this folder" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Filters" })).toBeEnabled();
    expect(screen.getByRole("switch", { name: "Hidden files" })).toBeEnabled();
    for (const name of ["Upload", "New folder"]) {
      expect(screen.getByRole("button", { name })).toBeEnabled();
    }
  });

  it("starts loading a folder action's dialog when the pointer or focus reaches its button", () => {
    renderToolbar();

    fireEvent.pointerEnter(screen.getByRole("button", { name: "Upload" }));
    fireEvent.focus(screen.getByRole("button", { name: "New folder" }));

    expect(vi.mocked(preloadWorkspaceDialog).mock.calls).toEqual([
      ["upload"],
      ["createFolder"],
    ]);
  });

  it("starts loading the New workspace dialog when the pointer reaches its button", () => {
    renderToolbar({ isAtRoot: true, onNewWorkspace: vi.fn() });

    fireEvent.pointerEnter(screen.getByRole("button", { name: "New workspace" }));

    expect(vi.mocked(preloadWorkspaceDialog)).toHaveBeenCalledWith(
      "createWorkspace",
    );
  });

  it("starts loading what the folded menu opens when the pointer or focus reaches its trigger", () => {
    renderToolbar({ onNewFolder: undefined });

    fireEvent.pointerEnter(screen.getByRole("button", { name: "More actions" }));

    expect(vi.mocked(preloadWorkspaceDialog).mock.calls).toEqual([["upload"]]);
  });

  it("loads nothing for a folder action the user cannot take", () => {
    renderToolbar({ onNewFolder: undefined, onUpload: undefined });

    fireEvent.pointerEnter(screen.getByRole("button", { name: "Upload" }));
    fireEvent.pointerEnter(screen.getByRole("button", { name: "More actions" }));

    expect(vi.mocked(preloadWorkspaceDialog)).not.toHaveBeenCalled();
  });

  it("toggles hidden files from the switch", async () => {
    const user = userEvent.setup();
    const props = renderToolbar({ showHiddenFiles: false });

    await user.click(screen.getByRole("switch", { name: "Hidden files" }));

    expect(props.onShowHiddenFilesChange).toHaveBeenCalledWith(true);
  });

  it("picks the one Type from the Filters menu, counted from the loaded items", async () => {
    const user = userEvent.setup();
    const props = renderToolbar();

    await user.click(screen.getByRole("button", { name: "Filters" }));
    const folders = await screen.findByRole(
      "option",
      { name: /Folder/ },
      importWait,
    );
    expect(folders).toHaveTextContent("3");
    await user.click(folders);

    expect(props.onTypeFilterChange).toHaveBeenCalledWith("folder");
  });

  it("shows the Type pick as a pill that clears it", async () => {
    const user = userEvent.setup();
    const props = renderToolbar({ typeFilter: "folder" });

    expect(
      screen.getByRole("button", { name: "Filters, 1 active" }),
    ).toBeInTheDocument();
    // The pill loads on first use.
    await user.click(
      await screen.findByRole(
        "button",
        { name: "Clear Type filter" },
        importWait,
      ),
    );

    expect(props.onTypeFilterChange).toHaveBeenCalledWith("all");
  });

  it("labels the Type pill as the menu does, not by the raw id", async () => {
    renderToolbar({ typeFilter: "job_result", typeCounts: { job_result: 2 } });

    const pill = await screen.findByRole(
      "button",
      { name: /Edit filter/ },
      importWait,
    );
    expect(pill).toHaveTextContent("Job result");
    expect(pill).not.toHaveTextContent("job_result");
    expect(pill).toHaveAccessibleName(/Job result/);
  });

  it("Type options read plain type names, and pick the raw type", async () => {
    const user = userEvent.setup();
    const props = renderToolbar({
      typeCounts: { aligned_protein_fasta: 2, some_new_type: 1 },
    });

    await user.click(screen.getByRole("button", { name: "Filters" }));
    const alignment = await screen.findByRole(
      "option",
      { name: /Protein alignment/ },
      importWait,
    );
    expect(alignment).toHaveTextContent("2");
    expect(alignment).not.toHaveTextContent("aligned_protein_fasta");
    // A type the app does not know reads as words.
    expect(
      screen.getByRole("option", { name: /Some new type/ }),
    ).toBeInTheDocument();
    await user.click(alignment);

    expect(props.onTypeFilterChange).toHaveBeenCalledWith(
      "aligned_protein_fasta",
    );
  });

  it("lists the members column as Sharing in the Columns menu", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole("button", { name: /^Columns/ }));
    const dialog = await screen.findByRole(
      "dialog",
      { name: "Columns" },
      importWait,
    );

    expect(within(dialog).getByText("Sharing")).toBeInTheDocument();
    expect(within(dialog).queryByText("Members")).toBeNull();
  });

  it("names the Columns menu without a density group", async () => {
    const user = userEvent.setup();
    renderToolbar();

    await user.click(screen.getByRole("button", { name: /^Columns/ }));

    expect(
      await screen.findByRole("dialog", { name: "Columns" }, importWait),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Columns and density" }),
    ).toBeNull();
    expect(screen.queryByText("Density")).toBeNull();
    expect(screen.queryByRole("group", { name: "Row density" })).toBeNull();
    for (const name of [/Compact/, /Comfortable/]) {
      expect(screen.queryByRole("menuitemradio", { name })).toBeNull();
      expect(screen.queryByRole("radio", { name })).toBeNull();
    }
  });

  it("offers the folder actions from the overflow menu", async () => {
    const props = renderToolbar();
    const { user, menu } = await openActionsMenu();

    await user.click(within(menu).getByRole("menuitem", { name: "New folder" }));

    expect(props.onNewFolder).toHaveBeenCalledTimes(1);
  });

  it("shows only New workspace at the shared root and Upload and New folder inside a folder", async () => {
    const onNewWorkspace = vi.fn();
    renderToolbar({ isAtRoot: true, onNewWorkspace });

    expect(screen.getByRole("button", { name: "New workspace" })).toBeEnabled();
    for (const name of ["Upload", "New folder"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }

    const { user, menu } = await openActionsMenu();
    expect(within(menu).queryByRole("menuitem", { name: "Upload" })).toBeNull();
    await user.click(
      within(menu).getByRole("menuitem", { name: "New workspace" }),
    );
    expect(onNewWorkspace).toHaveBeenCalledTimes(1);
  });

  describe("while the dialog a folder action opened loads", () => {
    function toolbarProps(
      overrides: Partial<ToolbarProps> = {},
    ): ToolbarProps {
      return {
        searchQuery: "",
        onSearchChange: vi.fn(),
        typeFilter: "all",
        onTypeFilterChange: vi.fn(),
        typeCounts: {},
        showHiddenFiles: false,
        onShowHiddenFilesChange: vi.fn(),
        onNewFolder: vi.fn(),
        onUpload: vi.fn(),
        ...overrides,
      };
    }

    function expectBusy(button: HTMLElement, busy: boolean) {
      if (busy) {
        expect(button).toHaveAttribute("aria-busy", "true");
        expect(button.querySelector(".animate-spin")).toHaveAttribute(
          "aria-hidden",
          "true",
        );
      } else {
        expect(button).not.toHaveAttribute("aria-busy");
        expect(button.querySelector(".animate-spin")).toBeNull();
      }
      expect(button).toBeEnabled();
    }

    it("shows the button that opened it busy, still enabled, with a spinner for its icon", async () => {
      const props = toolbarProps();
      render(<WorkspaceToolbar {...props} busyDialog="upload" />);

      const upload = screen.getByRole("button", { name: "Upload" });
      expectBusy(upload, true);
      expect(upload.querySelector(".lucide-upload")).toBeNull();
      expectBusy(screen.getByRole("button", { name: "New folder" }), false);
      expectBusy(screen.getByRole("button", { name: "More actions" }), false);
      // A second press runs the action again, which opens nothing new.
      await userEvent.click(upload);
      expect(props.onUpload).toHaveBeenCalledTimes(1);
    });

    it("shows More actions busy instead when a menu item opened it, until a button opens one", async () => {
      const props = toolbarProps();
      const { rerender } = render(<WorkspaceToolbar {...props} />);
      const { user, menu } = await openActionsMenu();
      await user.click(within(menu).getByRole("menuitem", { name: "Upload" }));
      expect(props.onUpload).toHaveBeenCalledTimes(1);

      rerender(<WorkspaceToolbar {...props} busyDialog="upload" />);
      const more = screen.getByRole("button", { name: "More actions" });
      expectBusy(more, true);
      expectBusy(screen.getByRole("button", { name: "Upload" }), false);

      // The dialog is in; then New folder's button opens the next one.
      rerender(<WorkspaceToolbar {...props} />);
      expectBusy(more, false);
      await user.click(screen.getByRole("button", { name: "New folder" }));
      rerender(<WorkspaceToolbar {...props} busyDialog="createFolder" />);
      expectBusy(screen.getByRole("button", { name: "New folder" }), true);
      expectBusy(more, false);
    });

    it("shows More actions busy for New workspace opened from it at the shared root", async () => {
      const props = toolbarProps({ isAtRoot: true, onNewWorkspace: vi.fn() });
      const { rerender } = render(<WorkspaceToolbar {...props} />);
      const { user, menu } = await openActionsMenu();
      await user.click(
        within(menu).getByRole("menuitem", { name: "New workspace" }),
      );

      rerender(<WorkspaceToolbar {...props} busyDialog="createWorkspace" />);
      expectBusy(screen.getByRole("button", { name: "More actions" }), true);
      expectBusy(screen.getByRole("button", { name: "New workspace" }), false);
    });
  });

  it("has no New workspace inside a folder", () => {
    renderToolbar({ isAtRoot: false, onNewWorkspace: vi.fn() });

    expect(
      screen.queryByRole("button", { name: "New workspace" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
  });

  it("disables the folder actions and says why when the folder is not writable", async () => {
    renderToolbar({ onNewFolder: undefined, onUpload: undefined });

    const upload = screen.getByRole("button", { name: "Upload" });
    expect(upload).toBeDisabled();
    // The disabled button takes no focus; its wrapper is the keyboard tab stop
    // that opens the reason tooltip, and carries the reason as its name.
    expect(upload.parentElement).toHaveAttribute("tabindex", "0");
    expect(
      screen.getByRole("group", {
        name: "Upload: You can only add files to folders you own or can edit",
      }),
    ).toBe(upload.parentElement);

    const { menu } = await openActionsMenu();
    expect(
      within(menu).getByText(
        "You can only add files to folders you own or can edit",
      ),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: "Upload" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("says a job's output folder is read-only on its folder actions, not that the user does not own it", async () => {
    renderToolbar({
      isJobResult: true,
      showHiddenFiles: true,
      onNewFolder: undefined,
      onUpload: undefined,
    });

    for (const name of ["Upload", "New folder"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toBeDisabled();
      expect(
        screen.getByRole("group", { name: `${name}: Job results are read-only` }),
      ).toBe(button.parentElement);
    }
    expect(
      screen.queryByText(/You can only add files to folders you own or can edit/),
    ).toBeNull();

    const { menu, user } = await openActionsMenu();
    expect(within(menu).getByText("Job results are read-only")).toBeInTheDocument();
    expect(
      within(menu).queryByText(
        "You can only add files to folders you own or can edit",
      ),
    ).toBeNull();
    for (const name of ["Upload", "New folder"]) {
      expect(within(menu).getByRole("menuitem", { name })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
    await user.keyboard("{Escape}");
  });

  it("keeps its toolbar on one line: the row never wraps, and the search flexes to share it", () => {
    renderToolbar();
    const search = screen.getByRole("searchbox", { name: "Search this folder" });
    expect(search.closest("[class*='flex-nowrap']")).not.toBeNull();
    expect(search.parentElement).toHaveClass(
      "min-w-24",
      "flex-1",
      "max-w-64",
      "@xs:min-w-36",
      "@4xl:max-w-96",
    );
  });

  it("keeps the flexing widths on a disabled search box's reason wrapper", () => {
    renderToolbar({ isJobResult: true });
    const box = screen.getByRole("searchbox", { name: "Search this folder" })
      .parentElement;
    expect(box).toHaveClass("w-full");
    expect(box?.parentElement).toHaveClass("min-w-24", "flex-1", "@xs:min-w-36");
  });

  it("folds Hidden files first, under 56rem; the folder actions show icons alone under 48rem and fold only under 24rem, keeping their names", async () => {
    const props = renderToolbar({ showHiddenFiles: false });
    expect(
      screen.getByRole("switch", { name: "Hidden files" }).closest("[data-foldable], .\\@4xl\\:flex"),
    ).toHaveClass("hidden", "@4xl:flex");
    const upload = screen.getByRole("button", { name: "Upload" });
    expect(upload.closest("[data-foldable]")).toHaveClass("hidden", "@sm:flex");
    expect(upload.closest("[data-foldable]")).not.toHaveClass("@4xl:flex");
    // Icon alone under @3xl (48rem): the label turns sr-only and stays the name.
    for (const name of ["Upload", "New folder"]) {
      expect(screen.getByRole("button", { name })).toHaveClass(
        "size-8",
        "*:data-label:sr-only",
        "@3xl:w-auto",
        "@3xl:*:data-label:not-sr-only",
      );
    }
    // The More trigger shows under 56rem, from where Hidden files is in it.
    expect(screen.getByRole("button", { name: "More actions" })).toHaveClass(
      "@4xl:hidden",
    );

    const { user, menu } = await openActionsMenu();
    for (const name of ["Upload", "New folder"]) {
      expect(within(menu).getByRole("menuitem", { name })).toBeInTheDocument();
    }
    const hidden = within(menu).getByRole("menuitemcheckbox", {
      name: "Hidden files",
    });
    expect(hidden).toHaveAttribute("aria-checked", "false");
    await user.click(hidden);
    expect(props.onShowHiddenFilesChange).toHaveBeenCalledWith(true);
  });

  it("leaves the folder actions out of More actions while they are still in the row", async () => {
    renderToolbar();
    // jsdom lays nothing out, so every foldable reads as folded; give the folder actions a box.
    const actions = screen
      .getByRole("button", { name: "Upload" })
      .closest("[data-foldable]") as HTMLElement;
    vi.spyOn(actions, "getClientRects").mockReturnValue(
      [new DOMRect(0, 0, 80, 32)] as unknown as DOMRectList,
    );
    const { menu } = await openActionsMenu();
    expect(within(menu).queryByRole("menuitem", { name: "Upload" })).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: "New folder" })).toBeNull();
    expect(
      within(menu).getByRole("menuitemcheckbox", { name: "Hidden files" }),
    ).toBeInTheDocument();
    expect(within(menu).queryByRole("separator")).toBeNull();
  });

  it("shows New workspace's icon alone under 48rem and folds it under 24rem at the shared root, where More actions shows only there", () => {
    renderToolbar({ isAtRoot: true, onNewWorkspace: vi.fn() });
    const create = screen.getByRole("button", { name: "New workspace" });
    expect(create).toHaveClass("*:data-label:sr-only", "@3xl:*:data-label:not-sr-only");
    expect(create.closest("[data-foldable]")).toHaveClass("hidden", "@sm:flex");
    expect(screen.getByRole("button", { name: "More actions" })).toHaveClass("@sm:hidden");
  });

  it("gives an icon-only folder action a tooltip, its name staying its label", async () => {
    const user = userEvent.setup();
    renderToolbar();
    const upload = screen.getByRole("button", { name: "Upload" });
    await user.hover(upload);
    await vi.waitFor(() => {
      expect(
        document.querySelector('[data-slot="tooltip-content"]'),
      ).toHaveTextContent("Upload a file to the workspace");
    });
    expect(upload).toHaveAccessibleName("Upload");
  });

  it("describes the enabled folder actions with their tooltip text, which is visual only", () => {
    renderToolbar();

    expect(screen.getByRole("button", { name: "Upload" })).toHaveAccessibleDescription(
      "Upload a file to the workspace",
    );
    expect(
      screen.getByRole("button", { name: "New folder" }),
    ).toHaveAccessibleDescription("Create a new folder");
  });

  it("describes New workspace at the shared root with its tooltip text", () => {
    renderToolbar({ isAtRoot: true, onNewWorkspace: vi.fn() });

    expect(
      screen.getByRole("button", { name: "New workspace" }),
    ).toHaveAccessibleDescription("Create a new workspace directory");
  });

  it("gives a disabled folder action no hint description: its wrapper names the reason", () => {
    renderToolbar({ onNewFolder: undefined, onUpload: undefined });

    const upload = screen.getByRole("button", { name: "Upload" });
    expect(upload).not.toHaveAttribute("aria-describedby");
    expect(upload).toHaveAccessibleDescription("");
  });

  it("makes the reason wrapper of a disabled Filters and Hidden files a tab stop that names the reason", () => {
    renderToolbar({ isJobResult: true, showHiddenFiles: true });

    for (const control of [
      screen.getByRole("button", { name: "Filters" }),
      screen.getByRole("switch", { name: "Hidden files" }),
    ]) {
      const wrapper = control.closest('[role="group"]');
      expect(wrapper).toHaveAttribute("tabindex", "0");
    }
    expect(
      screen.getByRole("group", {
        name: "Filters: Job results always show every output",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", {
        name: "Hidden files: Job results always show every output",
      }),
    ).toBeInTheDocument();
  });

  it("marks More actions, in its name too, while Hidden files is on, which it holds there", () => {
    renderToolbar({ showHiddenFiles: true });
    const trigger = screen.getByRole("button", { name: "More actions, 1 active" });
    expect(trigger.querySelector("[data-slot='grid-active-dot']")).not.toBeNull();
    // Shown only under 56rem, where Hidden files has left the row.
    expect(trigger).toHaveClass("@4xl:hidden");
  });

  it("leaves More actions plain while Hidden files is off, and at the shared root, which has no Hidden files", () => {
    renderToolbar({ showHiddenFiles: false });
    const trigger = screen.getByRole("button", { name: "More actions" });
    expect(trigger.querySelector("[data-slot='grid-active-dot']")).toBeNull();
  });

  it("leaves More actions plain in job results, which always show hidden files behind a disabled switch", () => {
    renderToolbar({
      isJobResult: true,
      showHiddenFiles: true,
      onNewFolder: undefined,
      onUpload: undefined,
    });
    const trigger = screen.getByRole("button", { name: "More actions" });
    expect(trigger.querySelector("[data-slot='grid-active-dot']")).toBeNull();
  });

  it("leaves More actions plain at the shared root even while hidden files are shown", () => {
    renderToolbar({ isAtRoot: true, onNewWorkspace: vi.fn(), showHiddenFiles: true });
    const trigger = screen.getByRole("button", { name: "More actions" });
    expect(trigger.querySelector("[data-slot='grid-active-dot']")).toBeNull();
  });

  it("hands the focus back to More actions after a folded Upload's dialog closes, all from the keyboard", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <WorkspaceToolbar
            searchQuery=""
            onSearchChange={vi.fn()}
            typeFilter="all"
            onTypeFilterChange={vi.fn()}
            typeCounts={{}}
            showHiddenFiles={false}
            onShowHiddenFilesChange={vi.fn()}
            onNewFolder={vi.fn()}
            onUpload={() => {
              setOpen(true);
            }}
          />
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
              <DialogTitle>Upload files</DialogTitle>
            </DialogContent>
          </Dialog>
        </>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "More actions" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu");
    const upload = within(menu).getByRole("menuitem", { name: "Upload" });
    await vi.waitFor(() => {
      expect(menu.contains(document.activeElement)).toBe(true);
    });
    upload.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Upload files" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Upload files" })).toBeNull();
    });
    await vi.waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it("offers Hidden files in More actions off, with the reason, in job results", async () => {
    renderToolbar({ isJobResult: true });
    const { menu, user } = await openActionsMenu();
    expect(
      within(menu).getByText("Job results always show every output"),
    ).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitemcheckbox", { name: "Hidden files" }),
    ).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Escape}");
  });

  it("has no Hidden files in More actions at the shared root", async () => {
    renderToolbar({ isAtRoot: true, onNewWorkspace: vi.fn() });
    const { menu } = await openActionsMenu();
    expect(
      within(menu).queryByRole("menuitemcheckbox", { name: "Hidden files" }),
    ).toBeNull();
  });

  it("disables search, Type and Hidden files in job results with one reason", () => {
    renderToolbar({ isJobResult: true, showHiddenFiles: true });
    const reason = "Job results always show every output";

    const search = screen.getByRole("searchbox", { name: "Search this folder" });
    expect(search).toBeDisabled();
    expect(search).toHaveAccessibleDescription(reason);

    const filters = screen.getByRole("button", { name: "Filters" });
    expect(filters).toBeDisabled();
    expect(filters).toHaveAccessibleDescription(reason);

    const hidden = screen.getByRole("switch", { name: "Hidden files" });
    expect(hidden).toHaveAttribute("aria-disabled", "true");
    expect(hidden).toHaveAccessibleDescription(reason);
    // The label follows its switch (a `peer`) in the same row, so the label's sibling rule
    // (`ui/label`) dims it with the switch.
    expect(hidden).toHaveAttribute("data-disabled");
    expect(hidden).toHaveClass("peer");
    const label = screen.getByText("Hidden files").closest("label");
    expect(label?.parentElement).toBe(hidden.parentElement);
    expect(
      hidden.compareDocumentPosition(label as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
