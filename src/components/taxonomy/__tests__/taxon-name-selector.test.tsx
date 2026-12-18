import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";

import { TaxonNameSelector } from "@/components/taxonomy/taxon-name-selector";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import type { TaxonomyItem } from "@/types";

// `value` is always passed: the selector syncs `prevValue` (null) against the prop
// during render, so an omitted value never settles.
describe("TaxonNameSelector required", () => {
  it("keeps the default border until the required field is touched", async () => {
    const user = userEvent.setup();
    render(<TaxonNameSelector value={null} required />, {
      wrapper: createQueryClientWrapper(),
    });
    const input = screen.getByRole("textbox");

    expect(input).not.toHaveClass("border-destructive");

    await user.click(input);
    await user.tab();

    expect(input).toHaveClass("border-destructive");
    expect(screen.getByText("Taxonomy Name must be provided.")).toBeVisible();
  });
});

describe("TaxonNameSelector blur", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("leaves no timer behind when it unmounts with the close pending", () => {
    // An infinite gcTime keeps TanStack Query from scheduling a cache timeout on unmount.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity, retry: false } },
    });
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <TaxonNameSelector value={null} />
      </QueryClientProvider>,
    );
    const input = screen.getByRole("textbox");

    act(() => {
      input.focus();
    });
    act(() => {
      input.blur();
    });
    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("TaxonNameSelector suggestions", () => {
  it("puts one space on each side of the dot between the ID and the division", async () => {
    server.use(
      http.get("*/api/services/taxonomy", () =>
        HttpResponse.json([
          {
            taxon_id: 1392,
            taxon_name: "Bacillus anthracis",
            taxon_rank: "species",
            division: "Bacteria",
          },
          { taxon_id: 7, taxon_name: "Bacillus divisionless", taxon_rank: "species" },
        ]),
      ),
    );
    const user = userEvent.setup();
    render(<TaxonNameSelector value={null} />, {
      wrapper: createQueryClientWrapper(),
    });

    await user.type(screen.getByRole("textbox"), "Bacillus");

    expect(await screen.findByText("ID: 1392 • Bacteria")).toBeVisible();
    expect(screen.getByText("ID: 7")).toBeVisible();
  });
});

describe("TaxonNameSelector external value changes", () => {
  function Harness({ initial }: { initial: TaxonomyItem | null }) {
    const [value, setValue] = useState<TaxonomyItem | null>(initial);
    return (
      <>
        <TaxonNameSelector value={value} onChange={setValue} />
        <button type="button" onClick={() => { setValue(null); }}>
          Clear from outside
        </button>
      </>
    );
  }

  it("drops the shown name when the value is cleared from outside", async () => {
    const user = userEvent.setup();
    render(
      <Harness initial={{ taxon_id: 1392, taxon_name: "Bacillus anthracis" }} />,
      { wrapper: createQueryClientWrapper() },
    );
    const input = screen.getByRole("textbox");
    expect(input).toHaveValue("Bacillus anthracis");

    await user.click(screen.getByRole("button", { name: "Clear from outside" }));

    expect(input).toHaveValue("");
  });

  it("keeps text the user is typing when that clears the selection", async () => {
    server.use(
      http.get("*/api/services/taxonomy", () => HttpResponse.json([])),
    );
    const user = userEvent.setup();
    render(
      <Harness initial={{ taxon_id: 1392, taxon_name: "Bacillus anthracis" }} />,
      { wrapper: createQueryClientWrapper() },
    );
    const input = screen.getByRole("textbox");

    await user.type(input, "x");

    expect(input).toHaveValue("Bacillus anthracisx");
  });
});

describe("TaxonNameSelector failed search", () => {
  const outage = "BV-BRC Taxonomy API error: 503 Service Unavailable";
  const shownOutage = `Taxonomy search unavailable: ${outage}`;

  /** The proxy's 503 until `recover()`, then one Mycobacterium match. */
  function failUntilRecovered() {
    let down = true;
    server.use(
      http.get("*/api/services/taxonomy", () =>
        down
          ? HttpResponse.json(
              { error: outage, code: "upstream" },
              { status: 503 },
            )
          : HttpResponse.json([
              {
                taxon_id: 1763,
                taxon_name: "Mycobacterium",
                taxon_rank: "genus",
              },
            ]),
      ),
    );
    return {
      recover: () => {
        down = false;
      },
    };
  }

  it("announces the proxy's reason with a Retry that searches again", async () => {
    const { recover } = failUntilRecovered();
    const user = userEvent.setup();
    render(<TaxonNameSelector value={null} />, {
      wrapper: createQueryClientWrapper(),
    });

    await user.type(screen.getByRole("textbox"), "Mycobacterium");

    expect(await screen.findByRole("alert")).toHaveTextContent(shownOutage);
    expect(screen.queryByText(/HTTP error/)).not.toBeInTheDocument();

    recover();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText("[genus] Mycobacterium"),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the failure, not the required message, once the list closes, and retries from there", async () => {
    const { recover } = failUntilRecovered();
    const user = userEvent.setup();
    render(<TaxonNameSelector value={null} required />, {
      wrapper: createQueryClientWrapper(),
    });

    await user.type(screen.getByRole("textbox"), "Mycobacterium");
    await screen.findByRole("alert");
    await user.tab();

    expect(
      await screen.findByRole("button", { name: "Show suggestions" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(shownOutage);
    expect(screen.queryByText("Taxonomy Name must be provided.")).toBeNull();

    recover();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(
      await screen.findByText("[genus] Mycobacterium"),
    ).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveFocus();
  });

  it("shows the form's field error under the input, replaced by a failed search", async () => {
    failUntilRecovered();
    const user = userEvent.setup();
    render(
      <TaxonNameSelector value={null} fieldError="Taxonomy Name is required" />,
      { wrapper: createQueryClientWrapper() },
    );

    expect(screen.getByText("Taxonomy Name is required")).toBeVisible();
    expect(screen.getByRole("textbox")).toHaveClass("border-destructive");

    await user.type(screen.getByRole("textbox"), "Mycobacterium");
    await screen.findByRole("alert");

    expect(screen.queryByText("Taxonomy Name is required")).toBeNull();
  });

  it("keeps a picked value's field clear of a failed search", async () => {
    failUntilRecovered();
    const user = userEvent.setup();
    render(
      <TaxonNameSelector
        value={{ taxon_id: 1763, taxon_name: "Mycobacterium" }}
      />,
      { wrapper: createQueryClientWrapper() },
    );

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(shownOutage);

    await user.click(screen.getByRole("button", { name: "Hide suggestions" }));
    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});

describe("TaxonNameSelector request", () => {
  it("sends a name with reserved characters as one q value", async () => {
    let captured: URL | undefined;
    server.use(
      http.get("*/api/services/taxonomy", ({ request }) => {
        captured = new URL(request.url);
        return HttpResponse.json([]);
      }),
    );
    const user = userEvent.setup();
    render(<TaxonNameSelector value={null} />, {
      wrapper: createQueryClientWrapper(),
    });

    await user.type(screen.getByRole("textbox"), "A&B#C+D");

    await waitFor(() => {
      expect(captured?.searchParams.get("q")).toContain("A&B#C+D");
    });
    expect(captured?.searchParams.getAll("q")).toHaveLength(1);
    expect(captured?.searchParams.get("fl")).toBe(
      "taxon_name,taxon_id,taxon_rank,lineage_names,division",
    );
  });
});
