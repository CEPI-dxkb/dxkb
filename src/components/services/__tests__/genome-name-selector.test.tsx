import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";

import { GenomeNameSelector } from "@/components/services/genome-name-selector";
import { server } from "@/test-helpers/msw-server";

// jsdom's HTMLElement.scrollIntoView is undefined; the typeahead calls it when
// the pointer highlights a suggestion.
Element.prototype.scrollIntoView = vi.fn();

const genomes = [
  {
    genome_id: "55951.466",
    genome_name: "Grapevine leafroll-associated virus 3",
  },
  { genome_id: "83332.12", genome_name: "Mycobacterium tuberculosis H37Rv" },
];

describe("GenomeNameSelector suggestions toggle", () => {
  it("lists genomes for an empty query and closes again", async () => {
    const queries: (string | null)[] = [];
    server.use(
      http.get("*/api/services/genome/search", ({ request }) => {
        queries.push(new URL(request.url).searchParams.get("q"));
        return HttpResponse.json({ results: genomes });
      }),
    );
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    expect(
      await screen.findByRole("button", { name: /Mycobacterium tuberculosis/ }),
    ).toBeInTheDocument();
    expect(queries).toEqual([""]);

    await user.click(screen.getByRole("button", { name: "Hide suggestions" }));

    expect(
      screen.queryByRole("button", { name: /Mycobacterium tuberculosis/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Show suggestions" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("searches the text already typed, even below the typing threshold", async () => {
    const queries: (string | null)[] = [];
    server.use(
      http.get("*/api/services/genome/search", ({ request }) => {
        queries.push(new URL(request.url).searchParams.get("q"));
        return HttpResponse.json({ results: [genomes[0]] });
      }),
    );
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={vi.fn()} />);

    await user.type(screen.getByPlaceholderText("Genome..."), "Gr");
    await user.click(screen.getByRole("button", { name: "Show suggestions" }));

    expect(
      await screen.findByRole("button", { name: /Grapevine leafroll/ }),
    ).toBeInTheDocument();
    expect(queries).toEqual(["Gr"]);
  });

  it("adds a genome picked from the opened list", async () => {
    server.use(
      http.get("*/api/services/genome/search", () =>
        HttpResponse.json({ results: genomes }),
      ),
    );
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={onSelect} />);

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));
    await user.click(
      await screen.findByRole("button", { name: /Grapevine leafroll/ }),
    );
    await user.click(screen.getByRole("button", { name: "Add genome" }));

    expect(onSelect).toHaveBeenCalledWith(genomes[0]);
  });

  it("finishes a reopened search before the typing debounce fires", async () => {
    const queries: (string | null)[] = [];
    server.use(
      http.get("*/api/services/genome/search", ({ request }) => {
        queries.push(new URL(request.url).searchParams.get("q"));
        return HttpResponse.json({ results: [genomes[1]] });
      }),
    );
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={vi.fn()} />);

    // Closing and reopening the list searches at once, and that answer arrives
    // before the scheduled typing search.
    await user.type(screen.getByPlaceholderText("Genome..."), "Myco");
    await user.click(screen.getByRole("button", { name: "Hide suggestions" }));
    await user.click(screen.getByRole("button", { name: "Show suggestions" }));
    expect(
      await screen.findByRole("button", { name: /Mycobacterium tuberculosis/ }),
    ).toBeInTheDocument();
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));

    expect(screen.queryByText("Searching...")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Mycobacterium tuberculosis/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add genome" })).toBeEnabled();
    expect(queries).toEqual(["Myco"]);
  });

  it("disables the toggle once the selection limit is reached", () => {
    render(
      <GenomeNameSelector
        onSelect={vi.fn()}
        selectedGenomeIds={["55951.466"]}
        maxSelections={1}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Show suggestions" }),
    ).toBeDisabled();
  });
});

describe("GenomeNameSelector overlapping searches", () => {
  it("stops searching when a genome is picked while a search is running", async () => {
    const held = Promise.withResolvers<undefined>();
    server.use(
      http.get("*/api/services/genome/search", async ({ request }) => {
        const query = new URL(request.url).searchParams.get("q");
        if (query === "Myco") await held.promise;
        return HttpResponse.json({ results: [genomes[1]] });
      }),
    );
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={onSelect} />);
    const input = screen.getByPlaceholderText("Genome...");

    await user.type(input, "Myc");
    await screen.findByRole("button", { name: /Mycobacterium tuberculosis/ });
    await user.type(input, "o");
    await screen.findByText("Searching...");
    await user.keyboard("{ArrowDown}{Enter}");

    expect(input).toHaveValue(genomes[1].genome_name);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Add genome" })).toBeEnabled();
    });
    await user.click(screen.getByRole("button", { name: "Add genome" }));
    expect(onSelect).toHaveBeenCalledWith(genomes[1]);
    held.resolve(undefined);
  });

  it("drops the opened list's answer once the user types", async () => {
    const held = Promise.withResolvers<undefined>();
    server.use(
      http.get("*/api/services/genome/search", async ({ request }) => {
        const query = new URL(request.url).searchParams.get("q");
        if (query === "") {
          await held.promise;
          return HttpResponse.json({ results: genomes });
        }
        return HttpResponse.json({ results: [genomes[1]] });
      }),
    );
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));
    await screen.findByText("Searching...");
    await user.type(screen.getByPlaceholderText("Genome..."), "Myco");
    held.resolve(undefined);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(
      screen.queryByRole("button", { name: /Grapevine leafroll/ }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: /Mycobacterium tuberculosis/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Grapevine leafroll/ }),
    ).not.toBeInTheDocument();
  });
});

describe("GenomeNameSelector failed search", () => {
  it("offers a Retry that runs the search again", async () => {
    let attempts = 0;
    server.use(
      http.get("*/api/services/genome/search", () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json(
              { error: "Genome search unavailable: BV-BRC genome search failed: 503" },
              { status: 503 },
            )
          : HttpResponse.json({ results: genomes });
      }),
    );
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Show suggestions" }));
    await user.click(await screen.findByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("button", { name: /Mycobacterium tuberculosis/ }),
    ).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});

describe("GenomeNameSelector adding a typed name or ID", () => {
  let lookups: unknown[];

  function answerLookup(response: () => Response) {
    server.use(
      http.post("*/api/services/genome/by-ids", async ({ request }) => {
        lookups.push(await request.json());
        return response();
      }),
    );
  }

  async function addTyped(
    text: string,
    props: { selectedGenomeIds?: string[] } = {},
  ) {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(<GenomeNameSelector onSelect={onSelect} {...props} />);
    if (text) await user.type(screen.getByPlaceholderText("Genome..."), text);
    await user.click(screen.getByRole("button", { name: "Add genome" }));
    return onSelect;
  }

  beforeEach(() => {
    lookups = [];
    vi.spyOn(toast, "error");
    server.use(
      http.get("*/api/services/genome/search", () =>
        HttpResponse.json({ results: [] }),
      ),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks for a name or ID when nothing is typed, without a lookup", async () => {
    answerLookup(() => HttpResponse.json({ results: genomes }));

    const onSelect = await addTyped("");

    expect(toast.error).toHaveBeenCalledWith("Enter a genome name or ID first");
    expect(onSelect).not.toHaveBeenCalled();
    expect(lookups).toEqual([]);
  });

  it("says a typed ID is already in the list, without a lookup", async () => {
    answerLookup(() => HttpResponse.json({ results: genomes }));

    const onSelect = await addTyped(" 83332.12 ", {
      selectedGenomeIds: ["83332.12"],
    });

    expect(toast.error).toHaveBeenCalledWith("Genome already added", {
      description: "83332.12 is already in the list",
    });
    expect(onSelect).not.toHaveBeenCalled();
    expect(lookups).toEqual([]);
  });

  it("says a typed ID that matches no genome was not found", async () => {
    answerLookup(() => HttpResponse.json({ results: [] }));

    const onSelect = await addTyped("1.1");

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Genome not found", {
        description: "1.1 was not found in BV-BRC",
      });
    });
    expect(lookups).toEqual([{ genome_ids: ["1.1"] }]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the lookup's own error message when it fails", async () => {
    answerLookup(() =>
      HttpResponse.json(
        {
          error: "The BV-BRC data service did not respond (timed out after 20 s).",
          code: "upstream",
        },
        { status: 504 },
      ),
    );

    const onSelect = await addTyped("83332.12");

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        "The BV-BRC data service did not respond (timed out after 20 s).",
      );
    });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add genome" })).toBeEnabled();
  });
});
