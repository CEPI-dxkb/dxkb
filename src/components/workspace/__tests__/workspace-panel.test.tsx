import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { InMemoryWorkspaceRepository } from "@/test-helpers/in-memory-workspace-repository";
import {
  WorkspaceApiError,
  type WorkspaceItem,
} from "@/lib/services/workspace/domain";
import { editTypeOptions } from "@/lib/services/workspace/types";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { createQueryClientHarness } from "@/test-helpers/react";
import { WorkspacePanel } from "../workspace-panel";

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace/public/owner@bvbrc/Data/job",
}));

// The preview's body reads the file; these tests check the section around it.
vi.mock("@/components/workspace/file-viewer/file-viewer-content", () => ({
  FileViewerContent: ({ item }: { item: WorkspaceItem }) => (
    <p>Preview of {item.name}</p>
  ),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const folderItem: WorkspaceItem = {
  id: "data",
  name: "Data",
  path: "/alice@bvbrc/home/Data",
  type: "folder",
  size: 0,
  ownerId: "alice@bvbrc",
  createdAt: "2026-01-02T03:04:05Z",
  permissions: { user: "o" },
};

const alignmentItem: WorkspaceItem = {
  id: "aln",
  name: "spike.aln.fasta",
  path: "/alice@bvbrc/home/spike.aln.fasta",
  type: "aligned_protein_fasta",
  size: 2048,
  ownerId: "bob@bvbrc",
  createdAt: "2026-01-02T03:04:05Z",
  permissions: { user: "r" },
};

const textItem: WorkspaceItem = {
  id: "notes",
  name: "notes.txt",
  path: "/alice@bvbrc/home/notes.txt",
  type: "txt",
  size: 12,
  ownerId: "alice@bvbrc",
  createdAt: "2026-01-02T03:04:05Z",
  permissions: { user: "o" },
};

const jobItem: WorkspaceItem = {
  id: "job",
  name: "assembly",
  path: "/alice@bvbrc/home/assembly",
  type: "job_result",
  size: 0,
  ownerId: "alice@bvbrc",
  createdAt: "2026-01-02T03:04:05Z",
  permissions: { user: "o" },
};

function renderPanel(
  selection: WorkspaceItem[],
  {
    repository = new InMemoryWorkspaceRepository(),
    ...props
  }: {
    repository?: InMemoryWorkspaceRepository;
    memberCountByPath?: Record<string, number>;
    favoritePaths?: string[];
    readOnly?: boolean;
    previewRequest?: number;
  } = {},
) {
  const { queryClient } = createQueryClientHarness();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <WorkspaceRepositoryProvider
          value={{ authenticated: repository, public: repository }}
        >
          {children}
        </WorkspaceRepositoryProvider>
      </QueryClientProvider>
    );
  }
  const view = render(<WorkspacePanel selection={selection} {...props} />, {
    wrapper: Wrapper,
  });
  return { repository, queryClient, ...view };
}

type DuRows = Awaited<ReturnType<InMemoryWorkspaceRepository["diskUsage"]>>;

/** One panel section, by its title. */
function section(title: string) {
  const trigger = screen.getByRole("button", { name: title });
  const root = trigger.closest<HTMLElement>('[data-slot="collapsible"]');
  if (!root) throw new Error(`No section ${title}`);
  return root;
}

/** The value cell beside a row's label (in the Details section unless `container` says). */
function rowValue(label: string, container: HTMLElement = section("Details")) {
  const term = within(container).getByText(label, { selector: "dt span" });
  const value = term.closest("dt")?.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`No value for ${label}`);
  return value;
}

describe("WorkspacePanel", () => {
  it("reads folder usage only when that section opens", async () => {
    const repository = new InMemoryWorkspaceRepository();
    const diskUsage = vi
      .spyOn(repository, "diskUsage")
      .mockResolvedValue([["/alice@bvbrc/home/Data", 1536, 1234, 5, ""]]);
    renderPanel([folderItem], { repository });
    await settleBackgroundWork();
    expect(diskUsage).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Folder usage" }));

    await waitFor(() => {
      expect(diskUsage).toHaveBeenCalledTimes(1);
    });
    expect(diskUsage).toHaveBeenCalledWith(["/alice@bvbrc/home/Data"], true, {
      silent: true,
    });
    expect(await screen.findByText("1.5 KB")).toBeInTheDocument();
    expect(rowValue("Files", section("Folder usage"))).toHaveTextContent(
      "1,234",
    );
    expect(rowValue("Folders", section("Folder usage"))).toHaveTextContent("5");
  });

  it("says why folder usage could not be read, with the Workspace's own message, and Retry reads it again", async () => {
    const repository = new InMemoryWorkspaceRepository();
    const diskUsage = vi
      .spyOn(repository, "diskUsage")
      .mockRejectedValueOnce(new Error("Workspace du timed out after 30 s"))
      .mockResolvedValueOnce([["/alice@bvbrc/home/Data", 2048, 7, 1, ""]]);
    renderPanel([folderItem], { repository });

    await userEvent.click(screen.getByRole("button", { name: "Folder usage" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Folder usage could not be read");
    expect(alert).toHaveTextContent("Workspace du timed out after 30 s");
    const usage = section("Folder usage");
    expect(within(usage).queryByText("Disk usage")).toBeNull();
    expect(within(usage).queryByText("Files")).toBeNull();
    expect(within(usage).queryByText("Folders")).toBeNull();
    expect(within(usage).queryByText(/\b0 B\b/)).toBeNull();

    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("2.0 KB")).toBeInTheDocument();
    expect(rowValue("Files", usage)).toHaveTextContent("7");
    expect(rowValue("Folders", usage)).toHaveTextContent("1");
    expect(diskUsage).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a Workspace error without its _ERROR_ markers", async () => {
    const repository = new InMemoryWorkspaceRepository();
    const reply = "_ERROR_Object /alice@bvbrc/home/Data not found_ERROR_";
    vi.spyOn(repository, "diskUsage").mockRejectedValue(
      new WorkspaceApiError(
        reply,
        "Workspace.du",
        { code: -32603, message: reply },
        500,
      ),
    );
    renderPanel([folderItem], { repository });

    await userEvent.click(screen.getByRole("button", { name: "Folder usage" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Object /alice@bvbrc/home/Data not found");
    expect(alert).not.toHaveTextContent("_ERROR_");
  });

  it("reports an error the Workspace carries in its reply instead of reading zeros", async () => {
    const repository = new InMemoryWorkspaceRepository();
    vi.spyOn(repository, "diskUsage").mockResolvedValue([
      ["/alice@bvbrc/home/Data", 0, 0, 0, "Workspace du timed out after 30 s"],
    ]);
    renderPanel([folderItem], { repository });

    await userEvent.click(screen.getByRole("button", { name: "Folder usage" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Workspace du timed out after 30 s");
    expect(within(section("Folder usage")).queryByText(/\b0 B\b/)).toBeNull();
  });

  it("keeps the error up, with Retry busy, while a retry is running", async () => {
    const repository = new InMemoryWorkspaceRepository();
    let answerRetry: (rows: DuRows) => void = () => undefined;
    const retryAnswer = new Promise<DuRows>((resolve) => {
      answerRetry = resolve;
    });
    vi.spyOn(repository, "diskUsage")
      .mockRejectedValueOnce(new Error("Workspace du timed out after 30 s"))
      .mockReturnValueOnce(retryAnswer);
    renderPanel([folderItem], { repository });
    await userEvent.click(screen.getByRole("button", { name: "Folder usage" }));
    const alert = await screen.findByRole("alert");

    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("button", { name: "Retrying…" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Workspace du timed out after 30 s",
    );

    answerRetry([["/alice@bvbrc/home/Data", 2048, 7, 1, ""]]);

    expect(await screen.findByText("2.0 KB")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the error up, with Retry busy, while a retry waits offline", async () => {
    const repository = new InMemoryWorkspaceRepository();
    const diskUsage = vi
      .spyOn(repository, "diskUsage")
      .mockRejectedValueOnce(new Error("Workspace du timed out after 30 s"))
      .mockResolvedValueOnce([["/alice@bvbrc/home/Data", 2048, 7, 1, ""]]);
    renderPanel([folderItem], { repository });
    await userEvent.click(screen.getByRole("button", { name: "Folder usage" }));
    const alert = await screen.findByRole("alert");

    onlineManager.setOnline(false);
    try {
      await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));

      expect(await screen.findByRole("button", { name: "Retrying…" })).toBeDisabled();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Workspace du timed out after 30 s",
      );
      expect(
        section("Folder usage").querySelector('[data-slot="skeleton"]'),
      ).toBeNull();
      expect(diskUsage).toHaveBeenCalledTimes(1);

      act(() => {
        onlineManager.setOnline(true);
      });

      expect(await screen.findByText("2.0 KB")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(diskUsage).toHaveBeenCalledTimes(2);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("lets an open Preview grow into the panel's free height, never under 24rem", async () => {
    renderPanel([textItem]);
    await screen.findByText("Preview of notes.txt");
    const frame = document.querySelector('[data-slot="workspace-preview-frame"]');
    expect(frame).toHaveClass("min-h-96", "flex-1");
    // Every box from the panel's scroller down to the frame is a growing column.
    expect(section("Preview").parentElement).toHaveClass("flex-1", "flex-col");
    expect(section("Preview").parentElement?.parentElement).toHaveClass(
      "flex",
      "flex-col",
    );

    // Closed, the section keeps only its header's height.
    await userEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(section("Preview").parentElement).not.toHaveClass("flex-1");
  });

  it("Preview is open first for a viewable file", async () => {
    renderPanel([textItem]);
    expect(screen.getByRole("button", { name: "Preview" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(await screen.findByText("Preview of notes.txt")).toBeInTheDocument();
    // The sections follow in the plan's order; a file has no Folder usage.
    const sections = screen
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-expanded"))
      .map((button) => button.textContent);
    expect(sections).toEqual(["Preview", "Details", "Sharing"]);
  });

  it("opens a collapsed Preview again when the file is opened again", async () => {
    const { rerender } = renderPanel([textItem], { previewRequest: 0 });
    const trigger = screen.getByRole("button", { name: "Preview" });
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    rerender(<WorkspacePanel selection={[textItem]} previewRequest={1} />);
    expect(screen.getByRole("button", { name: "Preview" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("draws no Preview for a folder, and keeps Folder usage closed", () => {
    renderPanel([folderItem]);
    expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Folder usage" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("names the item in its band: the type's plain name, the owner, the name and its status chips", () => {
    renderPanel([folderItem], {
      memberCountByPath: { [folderItem.path]: 3 },
      favoritePaths: [folderItem.path],
    });
    const band = screen.getByTestId("panel-band");
    expect(band).toHaveAttribute("data-tone", "info");
    expect(within(band).getByText("Folder · alice")).toBeInTheDocument();
    expect(
      within(band).getByRole("heading", { name: "Data" }),
    ).toBeInTheDocument();
    expect(within(band).getByText("Shared")).toBeInTheDocument();
    expect(within(band).getByText("Favorite")).toBeInTheDocument();
    expect(within(band).queryByText("Public")).toBeNull();
  });

  it("marks a public item and tones a job result teal", () => {
    renderPanel([{ ...jobItem, permissions: { user: "o", global: "r" } }]);
    const band = screen.getByTestId("panel-band");
    expect(band).toHaveAttribute("data-tone", "teal");
    expect(within(band).getByText("Public")).toBeInTheDocument();
  });

  it("reads an aligned_protein_fasta item's Details Type row as Protein alignment, with the raw id in its title", () => {
    renderPanel([alignmentItem]);
    const type = rowValue("Type");
    expect(type).toHaveTextContent("Protein alignment");
    expect(within(type).getByText("Protein alignment")).toHaveAttribute(
      "title",
      "aligned_protein_fasta",
    );
    // Not writable by this user: no Select.
    expect(within(type).queryByRole("combobox")).toBeNull();
    expect(
      within(screen.getByTestId("panel-band")).getByText(
        "Protein alignment · bob",
      ),
    ).toBeInTheDocument();
  });

  it("changes a writable item's type from the inline Select, whose options read plain names and send the raw id", async () => {
    const user = userEvent.setup();
    const { repository } = renderPanel([
      { ...alignmentItem, permissions: { user: "w" } },
    ]);
    const select = within(rowValue("Type")).getByRole("combobox", {
      name: "Type",
    });
    expect(select).toHaveTextContent("Protein alignment");

    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "Contigs" }));

    await waitFor(() => {
      expect(repository.calls).toContainEqual({
        method: "updateObjectType",
        path: alignmentItem.path,
        newType: "contigs",
      });
    });
    await waitFor(() => {
      expect(vi.mocked(toast.success)).toHaveBeenCalledWith(
        "Object type updated",
        expect.objectContaining({ description: "spike.aln.fasta is now Contigs." }),
      );
    });
  });

  it("lists the item's own type in the Select even when it is not an editable one, and tells apart types that share a name", async () => {
    const user = userEvent.setup();
    renderPanel([{ ...textItem, type: "mystery_kind" }]);
    const select = within(rowValue("Type")).getByRole("combobox", {
      name: "Type",
    });
    expect(select).toHaveTextContent("Mystery kind");
    await user.click(select);
    expect(
      await screen.findByRole("option", { name: "Mystery kind" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Word document (doc)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Word document (docx)" }),
    ).toBeInTheDocument();
    // Beside the editable types, once, in order of their plain names.
    const labels = screen
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(labels).toEqual(labels.toSorted((a, b) => a.localeCompare(b)));
    expect(labels).toHaveLength(editTypeOptions.length + 1);
    expect(labels.filter((label) => label === "Mystery kind")).toHaveLength(1);
  });

  it("does not repeat the item's own type when it is already an editable one", async () => {
    const user = userEvent.setup();
    renderPanel([textItem]);
    await user.click(
      within(rowValue("Type")).getByRole("combobox", { name: "Type" }),
    );
    expect(await screen.findAllByRole("option")).toHaveLength(
      editTypeOptions.length,
    );
  });

  it("says why a type change failed, with the Workspace's own message", async () => {
    const user = userEvent.setup();
    const repository = new InMemoryWorkspaceRepository({
      errors: { updateObjectType: new Error("Object is locked by another job") },
    });
    renderPanel([{ ...alignmentItem, permissions: { user: "o" } }], {
      repository,
    });
    await user.click(
      within(rowValue("Type")).getByRole("combobox", { name: "Type" }),
    );
    await user.click(await screen.findByRole("option", { name: "Contigs" }));
    await waitFor(() => {
      expect(vi.mocked(toast.error)).toHaveBeenCalledWith(
        "Failed to update object type",
        expect.objectContaining({
          description: "Object is locked by another job",
        }),
      );
    });
  });

  it("keeps a job result's type, and a public workspace's items read only", () => {
    renderPanel([jobItem]);
    const type = rowValue("Type");
    expect(type).toHaveTextContent("Job result");
    expect(type).toHaveTextContent("A job result keeps its type.");
    expect(within(type).queryByRole("combobox")).toBeNull();
  });

  it("offers no Select in a public workspace", () => {
    renderPanel([textItem], { readOnly: true });
    expect(within(rowValue("Type")).queryByRole("combobox")).toBeNull();
    expect(rowValue("Type")).toHaveTextContent("Text document");
  });

  it("lists the path with a copy button, the size, owner and creation date", () => {
    renderPanel([textItem]);
    expect(rowValue("Path")).toHaveTextContent("/alice@bvbrc/home/notes.txt");
    expect(
      screen.getByRole("button", { name: "Copy Path" }),
    ).toBeInTheDocument();
    expect(rowValue("Size")).toHaveTextContent("12 B");
    expect(rowValue("Owner")).toHaveTextContent("alice");
    expect(rowValue("Created")).not.toBeEmptyDOMElement();
  });

  it("names the owner and the members under Sharing, and says sharing comes later", () => {
    renderPanel([folderItem], { memberCountByPath: { [folderItem.path]: 3 } });
    const sharing = screen.getByText("Sharing will be available later.");
    expect(sharing).toBeInTheDocument();
    expect(screen.getByText("alice (me) – Owner")).toBeInTheDocument();
    expect(screen.getByText("3 members")).toBeInTheDocument();
  });

  it("names another owner under Sharing without marking them as you", () => {
    renderPanel([alignmentItem]);
    expect(screen.getByText("bob – Owner")).toBeInTheDocument();
    expect(screen.queryByText(/\(me\)/)).toBeNull();
  });

  it.each([
    [
      "an HTML report in the in-app report page, with the browsed page as back",
      "Job_report.html",
      "/viewer/report/alice@bvbrc/home/Job_report.html?back=/workspace/public/owner@bvbrc/Data/job",
    ],
    [
      "a PDF as the file itself",
      "result.pdf",
      "/api/workspace/view/alice@bvbrc/home/result.pdf",
    ],
  ])("Open in new tab opens %s", (_case, name, url) => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    renderPanel([
      { ...textItem, name, path: `/alice@bvbrc/home/${name}`, type: "unspecified" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Open in new tab" }));
    expect(open).toHaveBeenCalledWith(url, "_blank", "noopener,noreferrer");
    open.mockRestore();
  });

  it("sums up a multiple selection: how many, their types and their size, without reading folder usage", async () => {
    const { repository } = renderPanel([
      folderItem,
      textItem,
      { ...textItem, id: "b", name: "b.txt", path: "/alice@bvbrc/home/b.txt", size: 2036 },
    ]);
    const band = screen.getByTestId("panel-band");
    expect(
      within(band).getByRole("heading", { name: "3 items selected" }),
    ).toBeInTheDocument();
    expect(within(band).getByText("Text document · 2")).toBeInTheDocument();
    expect(within(band).getByText("Folder · 1")).toBeInTheDocument();
    expect(rowValue("Size", section("Summary"))).toHaveTextContent(
      "2.0 KB in files, plus 1 folder",
    );
    await settleBackgroundWork();
    expect(repository.calls).toEqual([]);
  });

  it("draws nothing with nothing selected (the shell shows its own prompt)", () => {
    renderPanel([]);
    expect(screen.queryByText("Select an item to view details")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
