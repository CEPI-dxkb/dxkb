import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { WorkspaceMiniBrowser } from "@/components/workspace/workspace-mini-browser";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import {
  InMemoryWorkspaceRepository,
  type InMemoryFixtures,
} from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import { createQueryClientWrapper } from "@/test-helpers/react";

// jsdom does not implement scrollIntoView.
const scrollIntoViewMock = vi.fn();
Element.prototype.scrollIntoView = scrollIntoViewMock;

// Guard CSS.escape so a future jsdom downgrade fails loudly instead of skipping the scroll
// path.
if (typeof CSS === "undefined" || typeof CSS.escape !== "function") {
  throw new Error(
    "CSS.escape is unavailable in this jsdom build; add a polyfill before running these tests",
  );
}

// Controlled requestAnimationFrame so the focus-scroll effect is observable
// deterministically.
const pendingFrames = new Map<number, FrameRequestCallback>();
let nextFrameId = 0;

vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
  nextFrameId += 1;
  pendingFrames.set(nextFrameId, callback);
  return nextFrameId;
});
vi.stubGlobal("cancelAnimationFrame", (id: number) => {
  pendingFrames.delete(id);
});

function flushAnimationFrames() {
  const queued = [...pendingFrames.values()];
  pendingFrames.clear();
  for (const callback of queued) callback(0);
}

const homePath = "/alice@bvbrc/home";
const alphaPath = `${homePath}/alpha`;
const betaPath = `${homePath}/beta`;
const gammaPath = `${homePath}/gamma`;

function makeRepository(errors?: InMemoryFixtures["errors"]) {
  return new InMemoryWorkspaceRepository({
    directories: {
      "/alice@bvbrc": [{ name: "home", type: "folder" }],
      [homePath]: [
        { name: "gamma", type: "folder" },
        { name: "alpha", type: "folder" },
        { name: "beta", type: "folder" },
        { name: "notes.txt", type: "txt", size: 12 },
      ],
      [alphaPath]: [{ name: "alpha-child", type: "folder" }],
    },
    errors,
  });
}

function makeWrapper(repository: InMemoryWorkspaceRepository) {
  const QueryWrapper = createQueryClientWrapper();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryWrapper>
        <WorkspaceRepositoryProvider
          value={{ authenticated: repository, public: repository }}
        >
          {children}
        </WorkspaceRepositoryProvider>
      </QueryWrapper>
    );
  };
}

interface RenderOptions {
  initialPath?: string;
  selectedPath?: string | null;
  repository?: InMemoryWorkspaceRepository;
  mode?: "folders-only" | "all";
}

async function renderMiniBrowser({
  initialPath = homePath,
  selectedPath = null,
  repository = makeRepository(),
  mode,
}: RenderOptions = {}) {
  const onSelectPath = vi.fn();
  render(
    <WorkspaceMiniBrowser
      initialPath={initialPath}
      selectedPath={selectedPath}
      mode={mode}
      onSelectPath={onSelectPath}
    />,
    { wrapper: makeWrapper(repository) },
  );

  const region = await screen.findByRole("region", {
    name: "Workspace destination browser",
  });
  return { onSelectPath, region, repository };
}

function listDirectoryPaths(repository: InMemoryWorkspaceRepository) {
  return repository.calls
    .filter((call) => call.method === "listDirectory")
    .map((call) => call.input.path);
}

const arrowDown = (region: HTMLElement) => {
  fireEvent.keyDown(region, { key: "ArrowDown" });
};
const arrowUp = (region: HTMLElement) => {
  fireEvent.keyDown(region, { key: "ArrowUp" });
};
const shiftArrowDown = (region: HTMLElement) => {
  fireEvent.keyDown(region, { key: "ArrowDown", shiftKey: true });
};
const shiftArrowUp = (region: HTMLElement) => {
  fireEvent.keyDown(region, { key: "ArrowUp", shiftKey: true });
};
const enter = (region: HTMLElement) => {
  fireEvent.keyDown(region, { key: "Enter" });
};

describe("WorkspaceMiniBrowser keyboard navigation", () => {
  it("moves down through folders in sorted order, starting from the parent row", async () => {
    const { onSelectPath, region } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    arrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(alphaPath);
    arrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(betaPath);
    arrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(gammaPath);
    expect(onSelectPath.mock.calls).toEqual([
      [alphaPath],
      [betaPath],
      [gammaPath],
    ]);
  });

  it("moves back up and stops on the parent row without selecting it", async () => {
    const { onSelectPath, region } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    arrowDown(region);
    arrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(betaPath);

    arrowUp(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(alphaPath);

    onSelectPath.mockClear();
    arrowUp(region);
    expect(onSelectPath).not.toHaveBeenCalled();
  });

  it("jumps to the last target on Shift+ArrowDown and the first on Shift+ArrowUp", async () => {
    const { onSelectPath, region, repository } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    shiftArrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(gammaPath);

    onSelectPath.mockClear();
    shiftArrowUp(region);
    expect(onSelectPath).not.toHaveBeenCalled();

    enter(region);
    expect(onSelectPath).toHaveBeenLastCalledWith("/alice@bvbrc");
    await waitFor(() => {
      expect(listDirectoryPaths(repository)).toContain("/alice@bvbrc");
    });
  });

  it("clamps at the last target", async () => {
    const { onSelectPath, region } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    shiftArrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(gammaPath);

    onSelectPath.mockClear();
    arrowDown(region);
    arrowDown(region);
    expect(onSelectPath.mock.calls).toEqual([[gammaPath], [gammaPath]]);
  });

  it("clamps at the first target and keeps the parent row focused", async () => {
    const { onSelectPath, region, repository } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    shiftArrowUp(region);
    arrowUp(region);
    arrowUp(region);
    expect(onSelectPath).not.toHaveBeenCalled();

    enter(region);
    expect(onSelectPath).toHaveBeenCalledWith("/alice@bvbrc");
    await waitFor(() => {
      expect(listDirectoryPaths(repository)).toContain("/alice@bvbrc");
    });
  });

  it("starts from the first folder when there is no parent row", async () => {
    const repository = new InMemoryWorkspaceRepository({
      directories: {
        "/": [
          { name: "zeta", type: "folder" },
          { name: "alpha", type: "folder" },
        ],
      },
    });
    const { onSelectPath, region } = await renderMiniBrowser({
      initialPath: "/",
      repository,
    });
    await screen.findByRole("row", { name: /alpha/ });

    arrowUp(region);
    expect(onSelectPath).toHaveBeenLastCalledWith("/alpha");

    onSelectPath.mockClear();
    arrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith("/zeta");
  });

  it("seeds the starting index from an external selectedPath", async () => {
    const { onSelectPath, region } = await renderMiniBrowser({
      selectedPath: betaPath,
    });
    await screen.findByRole("row", { name: /alpha/ });

    arrowDown(region);
    expect(onSelectPath).toHaveBeenLastCalledWith(gammaPath);
  });

  it("ignores keys other than the arrows and Enter", async () => {
    const { onSelectPath, region, repository } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    fireEvent.keyDown(region, { key: "a" });
    fireEvent.keyDown(region, { key: "Tab" });
    fireEvent.keyDown(region, { key: " " });
    expect(onSelectPath).not.toHaveBeenCalled();
    expect(listDirectoryPaths(repository)).toEqual([homePath]);
  });
});

describe("WorkspaceMiniBrowser selecting versus navigating", () => {
  it("selects without navigating on arrow movement", async () => {
    const { onSelectPath, region, repository } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    arrowDown(region);
    arrowDown(region);

    expect(onSelectPath).toHaveBeenLastCalledWith(betaPath);
    expect(listDirectoryPaths(repository)).toEqual([homePath]);
    expect(screen.getByRole("row", { name: /gamma/ })).toBeInTheDocument();
  });

  it("navigates into the focused folder on Enter", async () => {
    const { onSelectPath, region, repository } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    arrowDown(region);
    onSelectPath.mockClear();
    enter(region);

    expect(onSelectPath).toHaveBeenCalledWith(alphaPath);
    await waitFor(() => {
      expect(listDirectoryPaths(repository)).toEqual([homePath, alphaPath]);
    });
    expect(
      await screen.findByRole("row", { name: /alpha-child/ }),
    ).toBeInTheDocument();
  });

  it("navigates using an external selectedPath when nothing is focused", async () => {
    const { onSelectPath, region, repository } = await renderMiniBrowser({
      selectedPath: alphaPath,
    });
    await screen.findByRole("row", { name: /alpha/ });

    enter(region);

    expect(onSelectPath).toHaveBeenCalledWith(alphaPath);
    await waitFor(() => {
      expect(listDirectoryPaths(repository)).toEqual([homePath, alphaPath]);
    });
  });

  it("does nothing on Enter when nothing is focused or selected", async () => {
    const { onSelectPath, region, repository } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    enter(region);

    expect(onSelectPath).not.toHaveBeenCalled();
    expect(listDirectoryPaths(repository)).toEqual([homePath]);
  });

  it("selects on single click and navigates on double click", async () => {
    const { onSelectPath, repository } = await renderMiniBrowser();
    const alphaRow = await screen.findByRole("row", { name: /alpha/ });

    fireEvent.click(alphaRow);
    expect(onSelectPath).toHaveBeenLastCalledWith(alphaPath);
    expect(listDirectoryPaths(repository)).toEqual([homePath]);

    fireEvent.doubleClick(alphaRow);
    await waitFor(() => {
      expect(listDirectoryPaths(repository)).toEqual([homePath, alphaPath]);
    });
  });
});

describe("WorkspaceMiniBrowser focus scrolling", () => {
  it("scrolls the focused row into view on the next animation frame", async () => {
    const { region } = await renderMiniBrowser();
    await screen.findByRole("row", { name: /alpha/ });

    pendingFrames.clear();
    scrollIntoViewMock.mockClear();

    arrowDown(region);
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
    expect(pendingFrames.size).toBe(1);

    flushAnimationFrames();
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      block: "center",
      inline: "start",
    });
    expect(scrollIntoViewMock.mock.instances[0]).toBe(
      document.querySelector(`[data-row-key="${CSS.escape(alphaPath)}"]`),
    );
  });
});

describe("when the folder listing fails", () => {
  const timedOut =
    "The BV-BRC workspace service did not respond (timed out after 30 s).";

  it("shows the real message in an alert with Retry, not the generic text", async () => {
    await renderMiniBrowser({
      repository: makeRepository({ listDirectory: new Error(timedOut) }),
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load this folder");
    expect(alert).toHaveTextContent(timedOut);
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(
      screen.queryByText("Failed to load folder contents."),
    ).not.toBeInTheDocument();
  });

  it("condenses a very long message", async () => {
    await renderMiniBrowser({
      repository: makeRepository({ listDirectory: new Error("x".repeat(500)) }),
    });

    const text = (await screen.findByRole("alert")).textContent;
    expect(text).toContain("x".repeat(300) + "…");
    expect(text).not.toContain("x".repeat(301));
  });

  it("keeps the parent row so the user can navigate up", async () => {
    await renderMiniBrowser({
      repository: makeRepository({ listDirectory: new Error(timedOut) }),
    });

    await screen.findByRole("alert");
    expect(screen.getByText("Parent folder")).toBeInTheDocument();
  });

  it("navigating to another folder clears the error and shows that folder's rows", async () => {
    await renderMiniBrowser({
      repository: makeRepository({ listDirectory: new Error(timedOut) }),
    });
    await screen.findByRole("alert");

    fireEvent.click(screen.getByText("Parent folder"));

    expect(await screen.findByText("home")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Retry lists the same folder again and shows its rows", async () => {
    const repository = makeRepository({ listDirectory: new Error(timedOut) });
    await renderMiniBrowser({ repository });

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

    expect(await screen.findByText("alpha")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(listDirectoryPaths(repository)).toEqual([homePath, homePath]);
  });

  it("keeps the alert, showing Retrying…, while the retry is in flight", async () => {
    const repository = makeRepository({ listDirectory: new Error(timedOut) });
    await renderMiniBrowser({ repository });
    const retryButton = await screen.findByRole("button", { name: "Retry" });

    // The retry's answer is held back so the in-flight state can be observed.
    const listDirectory = repository.listDirectory.bind(repository);
    const gate = Promise.withResolvers<undefined>();
    vi.spyOn(repository, "listDirectory").mockImplementation(async (input) => {
      await gate.promise;
      return listDirectory(input);
    });
    fireEvent.click(retryButton);

    expect(
      await screen.findByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(timedOut);

    gate.resolve(undefined);
    expect(await screen.findByText("alpha")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Enter on Retry does not navigate up from the parent row", async () => {
    const { onSelectPath, region } = await renderMiniBrowser({
      repository: makeRepository({ listDirectory: new Error(timedOut) }),
    });
    const retryButton = await screen.findByRole("button", { name: "Retry" });
    fireEvent.keyDown(region, { key: "ArrowUp" }); // focuses the parent row

    fireEvent.keyDown(retryButton, { key: "Enter" });

    expect(onSelectPath).not.toHaveBeenCalled();
  });
});

describe("WorkspaceMiniBrowser bare grid look", () => {
  it("stripes the rows, marks the one selected and draws no action rail", async () => {
    await renderMiniBrowser({ selectedPath: betaPath });
    const alpha = await screen.findByRole("row", { name: /alpha/ });
    const beta = screen.getByRole("row", { name: /beta/ });
    const gamma = screen.getByRole("row", { name: /gamma/ });

    for (const row of [alpha, beta, gamma]) {
      expect(row).toHaveAttribute("data-parity");
    }
    expect(alpha.getAttribute("data-parity")).not.toBe(
      beta.getAttribute("data-parity"),
    );
    expect(beta).toHaveAttribute("data-selected", "true");
    expect(alpha).not.toHaveAttribute("data-selected");
    expect(gamma).not.toHaveAttribute("data-selected");
    expect(
      screen.queryByRole("group", { name: "Actions" }),
    ).not.toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("continues the stripe past the parent row and marks only the selected folder", async () => {
    await renderMiniBrowser({ selectedPath: betaPath });
    // A loaded row, not the skeleton rows the first render draws.
    await screen.findByRole("row", { name: /beta/ });
    const rows = screen.getAllByRole("row").slice(1);
    const parity = rows.map((row) => row.getAttribute("data-parity"));
    // Header row first; the parent row is index 0 (even), so the first folder is odd.
    expect(parity.slice(0, 3)).toEqual(["even", "odd", "even"]);

    const beta = screen.getByRole("row", { name: /beta/ });
    expect(beta).toHaveAttribute("data-active", "true");
    expect(screen.getByRole("row", { name: /alpha/ })).not.toHaveAttribute(
      "data-active",
    );
  });

  it("never marks a file row and keeps the stripe across folders and files in all mode", async () => {
    await renderMiniBrowser({
      mode: "all",
      selectedPath: `${homePath}/notes.txt`,
    });
    const notes = await screen.findByRole("row", { name: /notes\.txt/ });
    fireEvent.click(notes);

    expect(notes).not.toHaveAttribute("data-selected");
    expect(notes).not.toHaveAttribute("data-active");

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(5);
    rows.forEach((row, position) => {
      expect(row.getAttribute("data-parity")).toBe(
        position % 2 === 0 ? "even" : "odd",
      );
      expect(row).not.toHaveAttribute("data-active");
    });
  });
});

describe("WorkspaceMiniBrowser at the workspace root", () => {
  const workspaceRoot = "/alice@bvbrc";
  const sharedProject = "/bob@bvbrc/project";

  function makeRootRepository() {
    return new InMemoryWorkspaceRepository({
      directories: {
        [workspaceRoot]: [
          { name: "home", type: "folder" },
          { name: "scratch", type: "folder" },
        ],
        // Workspaces shared with Alice; only one lets her write.
        "/": [
          { name: "team-project", type: "folder", userPermission: "w" },
          { name: "read-only", type: "folder", userPermission: "r" },
        ],
        [sharedProject]: [{ name: "data", type: "folder" }],
        [`${sharedProject}/data`]: [],
      },
    });
  }

  function renderAt(
    initialPath: string,
    repository = makeRootRepository(),
  ) {
    const onSelectPath = vi.fn();
    render(
      <WorkspaceMiniBrowser
        initialPath={initialPath}
        workspaceRoot={workspaceRoot}
        onSelectPath={onSelectPath}
      />,
      { wrapper: makeWrapper(repository) },
    );
    return { onSelectPath, repository };
  }

  it("lists your own workspaces and the shared ones you can write to, with no parent row", async () => {
    renderAt(workspaceRoot);

    expect(await screen.findByText("team-project")).toBeInTheDocument();
    expect(screen.getByText("home")).toBeInTheDocument();
    expect(screen.getByText("scratch")).toBeInTheDocument();
    expect(screen.queryByText("read-only")).not.toBeInTheDocument();
    expect(screen.queryByText("Parent folder")).not.toBeInTheDocument();
    expect(screen.queryByText("Back to my workspaces")).not.toBeInTheDocument();
  });

  it("goes back to your workspaces from the top of a shared workspace", async () => {
    const { onSelectPath } = renderAt(sharedProject);

    fireEvent.click(await screen.findByText("Back to my workspaces"));

    expect(onSelectPath).toHaveBeenLastCalledWith(workspaceRoot);
    expect(await screen.findByText("scratch")).toBeInTheDocument();
    expect(screen.getByText("team-project")).toBeInTheDocument();
  });

  it("goes up one folder from deeper inside a shared workspace", async () => {
    const { onSelectPath } = renderAt(`${sharedProject}/data`);

    fireEvent.click(await screen.findByText("Parent folder"));

    expect(onSelectPath).toHaveBeenLastCalledWith(sharedProject);
    expect(await screen.findByText("data")).toBeInTheDocument();
    expect(screen.getByText("Back to my workspaces")).toBeInTheDocument();
  });

  it("retries only the root listing that failed", async () => {
    const repository = makeRootRepository();
    const listDirectory = repository.listDirectory.bind(repository);
    let sharedFailures = 0;
    vi.spyOn(repository, "listDirectory").mockImplementation((input) => {
      if (input.path === "/" && sharedFailures === 0) {
        sharedFailures += 1;
        repository.calls.push({ method: "listDirectory", input });
        return Promise.reject(
          new Error("The BV-BRC workspace service did not respond."),
        );
      }
      return listDirectory(input);
    });
    renderAt(workspaceRoot, repository);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load your workspaces");
    expect(alert).toHaveTextContent(
      "The BV-BRC workspace service did not respond.",
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("team-project")).toBeInTheDocument();
    // Your own workspaces loaded and are not asked for again.
    expect(listDirectoryPaths(repository).sort()).toEqual([
      "/",
      "/",
      workspaceRoot,
    ]);
  });
});
