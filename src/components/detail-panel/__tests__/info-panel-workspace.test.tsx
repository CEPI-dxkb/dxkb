import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import {
  InMemoryWorkspaceRepository,
  type InMemoryFixtures,
} from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { InfoPanel } from "../info-panel";

const projectPath = "/alice@bvbrc/home/project";

function makeItem(overrides: Partial<WorkspaceItem> = {}): WorkspaceItem {
  return {
    id: "item-1",
    path: projectPath,
    name: "project",
    type: "folder",
    size: 0,
    createdAt: "2024-01-01T00:00:00Z",
    ownerId: "alice@bvbrc",
    permissions: { user: "o", global: "n" },
    ...overrides,
  };
}

function renderPanel(
  selection: WorkspaceItem[],
  fixtures: InMemoryFixtures = {},
) {
  const repository = new InMemoryWorkspaceRepository(fixtures);
  const QueryWrapper = createQueryClientWrapper();
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryWrapper>
        <WorkspaceRepositoryProvider
          value={{ authenticated: repository, public: repository }}
        >
          {children}
        </WorkspaceRepositoryProvider>
      </QueryWrapper>
    );
  }
  render(<InfoPanel variant="workspace" selection={selection} />, {
    wrapper: Wrapper,
  });
  return repository;
}

/** The value shown beside a details label. */
function detailValue(label: string): HTMLElement | null {
  const term = screen.queryByText(label, { selector: "dt" });
  return term?.nextElementSibling instanceof HTMLElement
    ? term.nextElementSibling
    : null;
}

describe("InfoPanel — workspace variant", () => {
  it("asks for a single item when several are selected, without reading disk usage", () => {
    const repository = renderPanel([
      makeItem(),
      makeItem({ id: "item-2", name: "reads.fq", type: "reads" }),
    ]);

    expect(screen.getByText("2 items selected")).toBeInTheDocument();
    expect(
      screen.getByText("Select a single item to view details"),
    ).toBeInTheDocument();
    expect(repository.calls).toEqual([]);
  });

  it("asks for an item when nothing is selected", () => {
    renderPanel([]);

    expect(screen.getByText("Select an item to view details")).toBeInTheDocument();
  });

  it("marks the item's owner as you when you own it", () => {
    renderPanel([makeItem()]);

    expect(detailValue("Workspace Members")).toHaveTextContent(
      "alice (me) – Owner",
    );
  });

  it("names another owner without marking them as you", () => {
    renderPanel([
      makeItem({ ownerId: "bob@bvbrc", permissions: { user: "r", global: "n" } }),
    ]);

    expect(detailValue("Workspace Members")).toHaveTextContent("bob – Owner");
    expect(detailValue("Workspace Members")).not.toHaveTextContent("(me)");
  });

  it("shows the folder's disk usage and counts once they load", async () => {
    const repository = renderPanel([makeItem()], {
      diskUsage: { [projectPath]: [1572864, 1200, 3, ""] },
    });

    expect(detailValue("Disk Usage")).toHaveTextContent("Loading…");
    expect(detailValue("Files")).toBeNull();

    expect(await screen.findByText("1.5 MB")).toBeInTheDocument();
    expect(detailValue("Files")).toHaveTextContent("1,200");
    expect(detailValue("Folders")).toHaveTextContent("3");
    expect(repository.calls).toContainEqual({
      method: "diskUsage",
      paths: [projectPath],
      recursive: true,
    });
  });

  // Today's behaviour, which drops the error message; DXKBCORE-472 replaces the
  // dash with the message and a Retry, and updates this test.
  it("shows a dash, and no counts, when disk usage cannot be read", async () => {
    renderPanel([makeItem()], {
      errors: { diskUsage: new Error("The workspace service did not respond.") },
    });

    expect(await screen.findByText("—")).toBeInTheDocument();
    expect(detailValue("Disk Usage")).toHaveTextContent("—");
    expect(detailValue("Files")).toBeNull();
    expect(detailValue("Folders")).toBeNull();
  });
});
