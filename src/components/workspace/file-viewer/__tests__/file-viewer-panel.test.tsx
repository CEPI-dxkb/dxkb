import { fireEvent, render, screen } from "@testing-library/react";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { FileViewerPanel } from "../file-viewer-panel";

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace/public/owner@bvbrc/Data/job",
}));

// Only the panel's own "Open in new tab" choice is under test.
vi.mock("../file-viewer-content", () => ({
  FileViewerContent: () => <div data-testid="file-viewer-content" />,
}));
vi.mock("@/components/workspace/workspace-item-header", () => ({
  WorkspaceItemHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/workspace/workspace-item-details", () => ({
  WorkspaceItemDetails: ({ children }: { children: React.ReactNode }) => (
    <dl>{children}</dl>
  ),
}));

function item(name: string): WorkspaceItem {
  return {
    id: name,
    name,
    path: `/user@bvbrc/home/.job/${name}`,
    type: "unspecified",
    size: 10,
  };
}

function openInNewTab(name: string) {
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  render(<FileViewerPanel item={item(name)} onClose={vi.fn()} />);
  fireEvent.click(screen.getByTitle("Open in new tab"));
  const [url, target, features] = open.mock.calls[0] ?? [];
  open.mockRestore();
  return { url, target, features };
}

describe("FileViewerPanel Open in new tab", () => {
  it("opens an HTML report in the in-app report page, with the browsed page as back", () => {
    expect(openInNewTab("Job_report.html")).toEqual({
      url: "/viewer/report/user@bvbrc/home/.job/Job_report.html?back=/workspace/public/owner@bvbrc/Data/job",
      target: "_blank",
      features: "noopener,noreferrer",
    });
  });

  it.each(["result.pdf", "plot.png", "contigs.fasta"])(
    "opens %s as the file itself",
    (name) => {
      expect(openInNewTab(name).url).toBe(
        `/api/workspace/view/user@bvbrc/home/.job/${name}`,
      );
    },
  );
});
