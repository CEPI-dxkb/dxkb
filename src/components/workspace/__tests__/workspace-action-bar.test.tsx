import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WorkspaceActionBar } from "../workspace-action-bar";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onClick,
    ...rest
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onClick?: () => void;
    [key: string]: unknown;
  }) => (
    <button disabled={disabled} onClick={onClick} {...rest}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/ui/spinner", () => ({
  Spinner: () => <span data-testid="spinner" />,
}));

vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  Tooltip: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tooltip-wrapper">{children}</div>
  ),
  TooltipTrigger: ({ render }: { render: React.ReactNode }) => (
    <div data-testid="tooltip-trigger">{render}</div>
  ),
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="tooltip-content">{children}</div>
  ),
}));

vi.mock("lucide-react", () => {
  const icon = ({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) => (
    <svg {...props}>{children}</svg>
  );
  return {
    Box: icon,
    Download: icon,
    Trash2: icon,
    Pencil: icon,
    Copy: icon,
    Move: icon,
    Star: icon,
    BookOpen: icon,
    Type: icon,
    Share2: icon,
    Eye: icon,
    Rows3: icon,
  };
});

const makeItem = (
  overrides?: Partial<WorkspaceItem>,
): WorkspaceItem =>
  ({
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

const defaultProps = {
  workspaceGuideUrl: "https://example.com/guide",
  onAction: vi.fn(),
};

describe("WorkspaceActionBar", () => {
  describe("job_result type restrictions", () => {
    it("disables the EDIT TYPE button when a job_result is selected", () => {
      const jobResultItem = makeItem({ type: "job_result" });
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[jobResultItem]}
        />,
      );
      const editTypeButton = screen.getByRole("button", { name: /edit type/i });
      expect(editTypeButton).toBeDisabled();
    });

    it("shows a tooltip on the disabled EDIT TYPE button for job_result", () => {
      const jobResultItem = makeItem({ type: "job_result" });
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[jobResultItem]}
        />,
      );
      const tooltipContent = screen.getAllByTestId("tooltip-content");
      const editTypeTooltip = tooltipContent.find((el) =>
        el.textContent.includes('Cannot change "job_result" type'),
      );
      expect(editTypeTooltip).toBeDefined();
    });

    it("does not disable the EDIT TYPE button for non-job_result items", () => {
      const regularItem = makeItem({ type: "contigs" });
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[regularItem]}
        />,
      );
      const editTypeButton = screen.getByRole("button", { name: /edit type/i });
      expect(editTypeButton).not.toBeDisabled();
    });
  });

  describe("protected folder restrictions", () => {
    it("disables the DELETE button when the selection contains the home folder", () => {
      const homeItem = makeItem({
        type: "folder",
        name: "home",
        path: "/alice@bvbrc/home",
      });
      render(<WorkspaceActionBar {...defaultProps} selection={[homeItem]} />);
      const deleteButton = screen.getByRole("button", { name: /delete/i });
      expect(deleteButton).toBeDisabled();
    });

    it("disables the DELETE button when the selection contains a protected sub-folder", () => {
      const genomeGroups = makeItem({
        type: "folder",
        name: "Genome Groups",
        path: "/alice@bvbrc/home/Genome Groups",
      });
      render(<WorkspaceActionBar {...defaultProps} selection={[genomeGroups]} />);
      const deleteButton = screen.getByRole("button", { name: /delete/i });
      expect(deleteButton).toBeDisabled();
    });

    it("shows the protected-folder tooltip on the disabled DELETE button", () => {
      const genomeGroups = makeItem({
        type: "folder",
        name: "Genome Groups",
        path: "/alice@bvbrc/home/Genome Groups",
      });
      render(<WorkspaceActionBar {...defaultProps} selection={[genomeGroups]} />);
      const tooltips = screen.getAllByTestId("tooltip-content");
      const protectedTooltip = tooltips.find((el) =>
        el.textContent.includes("essential"),
      );
      expect(protectedTooltip).toBeDefined();
    });

    it("disables DELETE when a protected folder is in a multi-selection alongside deletable items", () => {
      const protectedItem = makeItem({
        type: "folder",
        name: "Genome Groups",
        path: "/alice@bvbrc/home/Genome Groups",
      });
      const ordinaryItem = makeItem({
        type: "folder",
        name: "My Project",
        path: "/alice@bvbrc/home/My Project",
      });
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[ordinaryItem, protectedItem]}
        />,
      );
      const deleteButton = screen.getByRole("button", { name: /delete/i });
      expect(deleteButton).toBeDisabled();
    });

    it("does not disable DELETE for a non-protected folder inside home", () => {
      const ordinaryItem = makeItem({
        type: "folder",
        name: "My Project",
        path: "/alice@bvbrc/home/My Project",
      });
      render(<WorkspaceActionBar {...defaultProps} selection={[ordinaryItem]} />);
      const deleteButton = screen.getByRole("button", { name: /delete/i });
      expect(deleteButton).not.toBeDisabled();
    });
  });

  describe("VIEW action", () => {
    const group = makeItem({
      path: "/user/home/Genome Groups/Brucella Group",
      name: "Brucella Group",
      type: "genome_group",
    });

    it("shows VIEW for a single genome group and passes it to onAction", async () => {
      const onAction = vi.fn();
      render(
        <WorkspaceActionBar {...defaultProps} onAction={onAction} selection={[group]} />,
      );
      await userEvent.click(screen.getByRole("button", { name: /view/i }));
      expect(onAction).toHaveBeenCalledWith("view", [group]);
    });

    it("hides VIEW for other types", () => {
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[makeItem({ type: "feature_group" })]}
        />,
      );
      expect(screen.queryByRole("button", { name: /^view$/i })).not.toBeInTheDocument();
    });

    it("hides VIEW when more than one genome group is selected", () => {
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[group, makeItem({ id: "id-2", type: "genome_group" })]}
        />,
      );
      expect(screen.queryByRole("button", { name: /^view$/i })).not.toBeInTheDocument();
    });

    it("keeps VIEW in a read-only (public) workspace", () => {
      render(<WorkspaceActionBar {...defaultProps} readOnly selection={[group]} />);
      expect(screen.getByRole("button", { name: /^view$/i })).toBeInTheDocument();
    });
  });

  describe("MSA VIEWER action", () => {
    const alignment = makeItem({
      path: "/user/home/.msa1/msa1.afa",
      name: "msa1.afa",
      type: "aligned_protein_fasta",
    });

    it("offers MSA VIEWER for one aligned protein or DNA FASTA and passes it to onAction", async () => {
      const onAction = vi.fn();
      const dna = makeItem({
        id: "id-2",
        path: "/user/home/.msa2/msa2.afa",
        name: "msa2.afa",
        type: "aligned_dna_fasta",
      });
      const { unmount } = render(
        <WorkspaceActionBar
          {...defaultProps}
          onAction={onAction}
          selection={[alignment]}
        />,
      );
      const button = screen.getByRole("button", { name: "MSA VIEWER" });
      expect(button).toBeEnabled();
      await userEvent.click(button);
      expect(onAction).toHaveBeenCalledWith("msaViewer", [alignment]);
      unmount();

      render(
        <WorkspaceActionBar
          {...defaultProps}
          onAction={onAction}
          selection={[dna]}
        />,
      );
      expect(screen.getByRole("button", { name: "MSA VIEWER" })).toBeEnabled();
    });

    it("hides MSA VIEWER for a file that is not an alignment", () => {
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[makeItem({ type: "txt" })]}
        />,
      );
      expect(
        screen.queryByRole("button", { name: "MSA VIEWER" }),
      ).not.toBeInTheDocument();
    });

    it("hides MSA VIEWER when two alignments are selected", () => {
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[alignment, makeItem({ ...alignment, id: "id-2" })]}
        />,
      );
      expect(
        screen.queryByRole("button", { name: "MSA VIEWER" }),
      ).not.toBeInTheDocument();
    });

    it("keeps MSA VIEWER in a read-only (public) workspace, which it only reads", () => {
      render(
        <WorkspaceActionBar {...defaultProps} readOnly selection={[alignment]} />,
      );
      expect(
        screen.getByRole("button", { name: "MSA VIEWER" }),
      ).toBeInTheDocument();
    });

    it("keeps MSA VIEWER for an alignment the user cannot write to", () => {
      render(
        <WorkspaceActionBar
          {...defaultProps}
          selection={[
            makeItem({ ...alignment, permissions: { user: "r", global: "n" } }),
          ]}
        />,
      );
      expect(screen.getByRole("button", { name: "MSA VIEWER" })).toBeEnabled();
    });
  });

  describe("readOnly (public workspace)", () => {
    const writeActions = [
      /^delete$/i,
      /^move$/i,
      /edit type/i,
      /^copy$/i,
      /^rename$/i,
    ];

    it("offers the write actions on a writable item when the workspace is not read-only", () => {
      render(<WorkspaceActionBar {...defaultProps} selection={[makeItem()]} />);
      for (const name of writeActions) {
        expect(screen.getByRole("button", { name })).toBeInTheDocument();
      }
    });

    it("hides every write action even for an item the user owns, and keeps DOWNLOAD", () => {
      render(<WorkspaceActionBar {...defaultProps} readOnly selection={[makeItem()]} />);
      for (const name of writeActions) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
      expect(screen.getByRole("button", { name: "DOWNLOAD" })).toBeInTheDocument();
    });

    it("hides SHARE on a folder when read-only, and offers it otherwise", () => {
      const folder = makeItem({ type: "folder" });
      const { unmount } = render(
        <WorkspaceActionBar {...defaultProps} selection={[folder]} />,
      );
      expect(screen.getByRole("button", { name: /^share$/i })).toBeInTheDocument();
      unmount();
      render(<WorkspaceActionBar {...defaultProps} readOnly selection={[folder]} />);
      expect(screen.queryByRole("button", { name: /^share$/i })).not.toBeInTheDocument();
    });

    it("hides FAVORITE on a folder, which a read-only visitor cannot save", () => {
      render(
        <WorkspaceActionBar
          {...defaultProps}
          readOnly
          selection={[makeItem({ type: "folder" })]}
        />,
      );
      expect(screen.queryByRole("button", { name: /favorite/i })).not.toBeInTheDocument();
    });
  });

  describe("read-only permission restrictions", () => {
    it.each([
      ["DELETE", /delete/i],
      ["MOVE", /move/i],
      ["EDIT TYPE", /edit type/i],
    ])("hides %s when user has read-only permission", (_label, name) => {
      const readOnlyItem = makeItem({
        permissions: { user: "r", global: "n" },
      });
      render(<WorkspaceActionBar {...defaultProps} selection={[readOnlyItem]} />);
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    });

    it("hides DELETE when permissions.user is read-only even if global is writable", () => {
      const globalWriteItem = makeItem({
        permissions: { user: "r", global: "w" },
      });
      render(<WorkspaceActionBar {...defaultProps} selection={[globalWriteItem]} />);
      expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
    });
  });

  describe("Download label (DXKBCORE-410)", () => {
    it("spells out DOWNLOAD, like the data grid rail's Download tile", () => {
      render(
        <WorkspaceActionBar {...defaultProps} selection={[makeItem({ type: "contigs" })]} />,
      );
      expect(screen.getByRole("button", { name: "DOWNLOAD" })).toBeInTheDocument();
      expect(screen.queryByText("DWNLD")).not.toBeInTheDocument();
    });
  });
});
