const { preloadArchaeopteryx, useNextstrainInventory, useViralFamily, useViralTreeXml } =
  vi.hoisted(() => ({
    preloadArchaeopteryx: vi.fn(),
    useNextstrainInventory: vi.fn(),
    useViralFamily: vi.fn(),
    useViralTreeXml: vi.fn(),
  }));

vi.mock("@/lib/phylogeny/archaeopteryx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/phylogeny/archaeopteryx")>()),
  preloadArchaeopteryx,
}));

vi.mock("../use-phylogeny-data", () => ({
  useNextstrainInventory,
  useViralFamily,
  useViralTreeXml,
}));
vi.mock("../archaeopteryx-phylogeny", () => ({
  ArchaeopteryxPhylogeny: ({ title }: { title: string }) => (
    <div>Archaeopteryx: {title}</div>
  ),
}));

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

import { http, HttpResponse } from "msw";

import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";

import { ViralPhylogenyPanel } from "../viral-phylogeny-panel";

// A row's displayed name is its primary choice, so locate rows by "XML HA (HA)"
// and peer buttons within them by aria-label.
const family = {
  groups: [
    {
      key: "h3n2",
      title: "H3N2",
      archaeopteryx: [{ name: "XML HA (HA)", path: "/tree.xml" }],
      nextstrain: [
        { name: "Auspice HA (HA)", path: "Influenza-A-Virus/H3N2/HA" },
        { name: "Missing NA (NA)", path: "Influenza-A-Virus/H3N2/NA" },
      ],
    },
  ],
};

function row(name: string): HTMLElement {
  const element = screen
    .getByText(name)
    .closest<HTMLElement>("[data-slot=tree-row]");
  if (!element) throw new Error(`row '${name}' not found`);
  return element;
}

beforeEach(() => {
  useViralFamily.mockReturnValue({
    data: family,
    isPending: false,
    isError: false,
  });
  useNextstrainInventory.mockReturnValue({
    data: new Set(["Influenza-A-Virus/H3N2/HA"]),
    isPending: false,
    isError: false,
  });
  useViralTreeXml.mockReturnValue({
    data: "<phyloxml />",
    isPending: false,
    isError: false,
  });
});

describe("ViralPhylogenyPanel", () => {
  it("renders a same-origin Auspice iframe without fetching XML", () => {
    render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );

    fireEvent.click(
      within(row("XML HA (HA)")).getByRole("button", {
        name: "Open Auspice HA (HA) in Auspice",
      }),
    );

    expect(useViralTreeXml).toHaveBeenLastCalledWith(null);
    expect(
      screen.getByTitle("Auspice phylogeny viewer for Auspice HA (HA)"),
    ).toHaveAttribute("src", "/nextstrain-viewer/Influenza-A-Virus/H3N2/HA");
    expect(
      screen.getByTitle("Auspice phylogeny viewer for Auspice HA (HA)"),
    ).not.toHaveAttribute("sandbox");
    expect(
      screen.getByTitle("Auspice phylogeny viewer for Auspice HA (HA)"),
    ).toHaveClass("min-h-150");
  });

  it("returns focus to the exact button clicked and preserves the Archaeopteryx path", async () => {
    render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );

    const auspiceButton = within(row("XML HA (HA)")).getByRole("button", {
      name: "Open Auspice HA (HA) in Auspice",
    });
    fireEvent.click(auspiceButton);
    fireEvent.click(screen.getByRole("button", { name: /back to trees/i }));
    expect(
      screen.queryByTitle(/Auspice phylogeny viewer/),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(
        within(row("XML HA (HA)")).getByRole("button", {
          name: "Open Auspice HA (HA) in Auspice",
        }),
      ).toHaveFocus();
    });

    fireEvent.click(
      within(row("XML HA (HA)")).getByRole("button", {
        name: "Open XML HA (HA) in Archaeopteryx",
      }),
    );
    expect(useViralTreeXml).toHaveBeenLastCalledWith(
      "https://www.bv-brc.org/tree.xml",
    );
    expect(screen.getByText("Archaeopteryx: XML HA (HA)")).toBeInTheDocument();
  });

  it("starts loading Archaeopteryx when an Archaeopteryx tree opens, and not for Auspice", () => {
    render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );

    fireEvent.click(
      within(row("XML HA (HA)")).getByRole("button", {
        name: "Open Auspice HA (HA) in Auspice",
      }),
    );
    expect(preloadArchaeopteryx).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /back to trees/i }));
    fireEvent.click(
      within(row("XML HA (HA)")).getByRole("button", {
        name: "Open XML HA (HA) in Archaeopteryx",
      }),
    );
    expect(preloadArchaeopteryx).toHaveBeenCalledTimes(1);
  });

  it("shows a defensive dead state for an invalid inventoried identifier", () => {
    useViralFamily.mockReturnValue({
      data: {
        groups: [
          {
            key: "invalid",
            title: "Invalid",
            nextstrain: [
              { name: "Invalid dataset", path: "//example.org/tree" },
            ],
          },
        ],
      },
      isPending: false,
      isError: false,
    });
    useNextstrainInventory.mockReturnValue({
      data: new Set(["//example.org/tree"]),
      isPending: false,
      isError: false,
    });

    render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );

    const invalid = within(row("Invalid dataset")).getByTitle(
      "Auspice dataset is not available",
    );
    expect(invalid).toHaveTextContent("Not Available");
    expect(
      screen.queryByTitle(/Auspice phylogeny viewer/),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["an off-origin", "https://example.org/tree.xml"],
    ["a plain-http", "http://www.bv-brc.org/tree.xml"],
  ])(
    "says the tree reference is invalid, without fetching it, for %s XML URL",
    (_name, path) => {
      useViralFamily.mockReturnValue({
        data: {
          groups: [
            {
              key: "h3n2",
              title: "H3N2",
              archaeopteryx: [{ name: "Foreign HA (HA)", path }],
            },
          ],
        },
        isPending: false,
        isError: false,
      });

      render(
        <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
      );

      fireEvent.click(
        within(row("Foreign HA (HA)")).getByRole("button", {
          name: "Open Foreign HA (HA) in Archaeopteryx",
        }),
      );

      expect(
        screen.getByText("The tree reference contains an invalid URL."),
      ).toBeInTheDocument();
      expect(useViralTreeXml).toHaveBeenLastCalledWith(null);
      expect(preloadArchaeopteryx).not.toHaveBeenCalled();
      expect(screen.queryByText(/^Archaeopteryx:/)).toBeNull();
    },
  );

  it("renders family loading, error, and empty states", () => {
    useViralFamily.mockReturnValue({ isPending: true, isError: false });
    const { rerender } = render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );
    expect(
      document.querySelector('[data-slot="skeleton"]'),
    ).toBeInTheDocument();

    useViralFamily.mockReturnValue({
      isPending: false,
      isError: true,
      error: new Error("family failed"),
    });
    rerender(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );
    expect(screen.getByText("Viral trees could not be loaded")).toBeInTheDocument();

    useViralFamily.mockReturnValue({
      isPending: false,
      isError: false,
      data: { groups: [] },
    });
    rerender(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );
    expect(screen.getByText("No published trees")).toBeInTheDocument();
  });

  // TanStack resets a query without data to pending the moment it refetches;
  // these run the real queries against MSW so that reset happens for real.
  describe("retrying a failure", () => {
    const familyUrl =
      "https://www.bv-brc.org/api/content/phyloxml_trees/families/2955291/2955291.json";
    const treeUrl = "https://www.bv-brc.org/tree.xml";
    const inventoryUrl = "/api/phylogeny/nextstrain-datasets";

    async function useRealQueries() {
      const actual = await vi.importActual<
        typeof import("../use-phylogeny-data")
      >("../use-phylogeny-data");
      useViralFamily.mockImplementation(actual.useViralFamily);
      useNextstrainInventory.mockImplementation(actual.useNextstrainInventory);
      useViralTreeXml.mockImplementation(actual.useViralTreeXml);
    }

    function renderPanel() {
      return render(
        <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
        { wrapper: createQueryClientWrapper() },
      );
    }

    it("keeps a family failure up, retrying, until Retry answers", async () => {
      await useRealQueries();
      server.use(
        http.get(inventoryUrl, () => HttpResponse.json({ ids: [] })),
        http.get(familyUrl, () =>
          HttpResponse.json({ error: "gone" }, { status: 503 }),
        ),
      );
      renderPanel();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "The BV-BRC phylogeny tree service is unavailable (HTTP 503",
      );

      let release: () => void = () => undefined;
      server.use(
        http.get(familyUrl, async () => {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
          return HttpResponse.json(family);
        }),
      );
      fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));

      expect(
        await within(alert).findByRole("button", { name: "Retrying…" }),
      ).toBeDisabled();
      expect(alert).toHaveTextContent("phylogeny tree service is unavailable");
      expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();

      act(() => {
        release();
      });

      expect(await screen.findByText("XML HA (HA)")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("keeps a tree failure up, retrying, until Retry answers", async () => {
      await useRealQueries();
      server.use(
        http.get(inventoryUrl, () => HttpResponse.json({ ids: [] })),
        http.get(familyUrl, () => HttpResponse.json(family)),
        http.get(treeUrl, () =>
          HttpResponse.json({ error: "gone" }, { status: 503 }),
        ),
      );
      renderPanel();
      fireEvent.click(
        await screen.findByRole("button", {
          name: "Open XML HA (HA) in Archaeopteryx",
        }),
      );

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("This tree could not be loaded");
      expect(alert).toHaveTextContent(
        "The BV-BRC phylogeny tree service is unavailable (HTTP 503",
      );

      let release: () => void = () => undefined;
      server.use(
        http.get(treeUrl, async () => {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
          return new Response("<phyloxml />");
        }),
      );
      fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));

      expect(
        await within(alert).findByRole("button", { name: "Retrying…" }),
      ).toBeDisabled();
      expect(alert).toHaveTextContent("phylogeny tree service is unavailable");
      expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();

      act(() => {
        release();
      });

      expect(
        await screen.findByText("Archaeopteryx: XML HA (HA)"),
      ).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  it.each([
    [
      "pending",
      { data: undefined, isPending: true, isError: false },
      "Checking Auspice dataset availability...",
      "Auspice dataset availability has not been confirmed",
      "Checking Availability",
    ],
    [
      "failed",
      {
        data: undefined,
        isPending: false,
        isError: true,
        error: new Error("inventory failed"),
      },
      "Auspice dataset availability could not be checked: inventory failed",
      "Auspice dataset availability could not be confirmed",
      "Availability Unconfirmed",
    ],
  ])(
    "keeps Archaeopteryx usable while inventory is %s",
    (_name, inventory, message, title, availability) => {
      useNextstrainInventory.mockReturnValue(inventory);

      render(
        <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
      );

      expect(screen.getByText(message)).toBeInTheDocument();
      const haRow = row("XML HA (HA)");
      expect(within(haRow).getByTitle(title)).toHaveTextContent(availability);
      expect(
        within(haRow).getByRole("button", {
          name: "Open XML HA (HA) in Archaeopteryx",
        }),
      ).toBeInTheDocument();
    },
  );

  it("condenses a long inventory failure message in the picker", () => {
    useNextstrainInventory.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error: new Error("x".repeat(400)),
    });

    render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );

    const prefix = "Auspice dataset availability could not be checked: ";
    const text = screen.getByText(
      (content) => content.startsWith(prefix),
      { selector: "[role=status]" },
    ).textContent;
    expect(text).toMatch(/…$/);
    expect(text.length).toBeLessThanOrEqual(prefix.length + 301);
  });

  it("falls back to a neutral reason when the inventory failure has no message", () => {
    useNextstrainInventory.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error: new Error(""),
    });

    render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );

    expect(
      screen.getByText(
        "Auspice dataset availability could not be checked: The dataset inventory request failed.",
      ),
    ).toBeInTheDocument();
  });

  it("shows confirmed absence only after an empty successful inventory", () => {
    useNextstrainInventory.mockReturnValue({
      data: new Set(),
      isPending: false,
      isError: false,
    });

    render(
      <ViralPhylogenyPanel taxonId={2955291} taxonName="Influenza A virus" />,
    );

    expect(
      within(row("XML HA (HA)")).getByTitle("Auspice dataset is not available"),
    ).toHaveTextContent("Not Available");
  });
});
