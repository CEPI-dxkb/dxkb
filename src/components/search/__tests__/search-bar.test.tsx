import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { valueImportsMatching } from "@/test-helpers/static-imports";

const { mockPathname, mockPush, mockSearchParams } = vi.hoisted(() => ({
  mockPathname: { current: "/search" },
  mockPush: vi.fn(),
  mockSearchParams: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname.current,
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => mockSearchParams.current,
}));

import { SearchBar } from "../search-bar";

function renderSearchBar(props: Record<string, unknown> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SearchBar {...props} />
    </QueryClientProvider>,
  );
}

function getForm(): HTMLFormElement {
  const input = screen.getByRole("textbox");
  const form = input.closest("form");
  if (!form) throw new Error("Expected input to be inside a <form>");
  return form;
}

describe("SearchBar", () => {
  beforeEach(() => {
    mockPathname.current = "/search";
    mockPush.mockClear();
    mockSearchParams.current = new URLSearchParams();
  });

  describe("rendering", () => {
    it("gives multiple search type controls unique ids", () => {
      const queryClient = new QueryClient();
      render(
        <QueryClientProvider client={queryClient}>
          <SearchBar />
          <SearchBar />
        </QueryClientProvider>,
      );

      const ids = screen
        .getAllByRole("combobox", { name: /search type/i })
        .map((element) => element.id);
      expect(ids.every(Boolean)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it("omits the Advanced Search button unless showAdvanced is set", () => {
      const { unmount } = renderSearchBar();
      expect(
        screen.queryByRole("button", { name: /advanced search/i }),
      ).not.toBeInTheDocument();
      unmount();

      renderSearchBar({ showAdvanced: true });
      expect(
        screen.getByRole("button", { name: /advanced search/i }),
      ).toBeInTheDocument();
    });
  });

  describe("Advanced Search collapse", () => {
    it("keeps the plain label unless the bar asks to collapse", () => {
      renderSearchBar({ showAdvanced: true });
      const trigger = screen.getByRole("button", { name: "Advanced Search" });
      expect(trigger).not.toHaveAttribute("title");
      // With no collapse the label is a bare text node of the button, and the
      // chevron is the only icon: no SlidersHorizontal to swap in.
      expect(trigger.querySelectorAll("svg")).toHaveLength(1);
      expect(trigger.querySelector("svg.lucide-sliders-horizontal")).toBeNull();
      expect(trigger.querySelector(".sr-only")).toBeNull();
    });

    it("collapses the label to an icon by container width, and keeps the accessible name", () => {
      renderSearchBar({ showAdvanced: true, collapseAdvanced: true });
      const trigger = screen.getByRole("button", { name: "Advanced Search" });
      expect(trigger).toHaveAttribute("title", "Advanced Search");
      // jsdom evaluates no container query, so the classes are what is checked:
      // visually hidden below @md, shown from @md up.
      expect(screen.getByText("Advanced Search")).toHaveClass(
        "sr-only",
        "@md:not-sr-only",
      );
      // The icon takes the label's place below @md and goes away from @md up.
      const icon = trigger.querySelector("svg.lucide-sliders-horizontal");
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("aria-hidden", "true");
      expect(icon).toHaveClass("@md:hidden");
    });
  });

  describe("form submission", () => {
    it.each([
      ["does not navigate when input is empty", ""],
      ["does not navigate when input is only whitespace", "   "],
    ])("%s", async (_name, typed) => {
      const user = userEvent.setup();
      renderSearchBar();

      if (typed) {
        await user.type(screen.getByRole("textbox"), typed);
      }
      fireEvent.submit(getForm());

      expect(mockPush).not.toHaveBeenCalled();
    });

    it.each([
      [
        "navigates to /search with query and default type",
        "SARS-CoV-2",
        "/search?type=everything&q=SARS-CoV-2",
      ],
      [
        "URL-encodes special characters in the query",
        "test & more",
        "/search?type=everything&q=test+%26+more",
      ],
    ])("%s", async (_name, typed, expectedUrl) => {
      const user = userEvent.setup();
      renderSearchBar();

      await user.type(screen.getByRole("textbox"), typed);
      fireEvent.submit(getForm());

      expect(mockPush).toHaveBeenCalledWith(expectedUrl);
    });

    it("navigates Genome searches to the canonical list route", async () => {
      const user = userEvent.setup();
      mockSearchParams.current = new URLSearchParams({ type: "genome" });
      renderSearchBar();

      await user.type(screen.getByRole("textbox"), "E. coli & phage");
      fireEvent.submit(getForm());

      expect(mockPush).toHaveBeenCalledWith(
        "/genome?keyword=E.+coli+%26+phage",
      );
    });

    // `*` alone would list all genomes; legacy's search box also waits for a
    // letter or digit.
    it.each(["OR", ":/", '""', "*", "?"])(
      "does not navigate for %j, which has nothing to search for",
      async (typed) => {
        const user = userEvent.setup();
        mockSearchParams.current = new URLSearchParams({ type: "genome" });
        renderSearchBar();

        await user.type(screen.getByRole("textbox"), typed);
        fireEvent.submit(getForm());

        expect(mockPush).not.toHaveBeenCalled();
      },
    );

    it.each(["東京", "Ñandú", "٣٤"])(
      "navigates for %j, a query of only non-ASCII letters or digits",
      async (typed) => {
        const user = userEvent.setup();
        mockSearchParams.current = new URLSearchParams({ type: "genome" });
        renderSearchBar();

        await user.type(screen.getByRole("textbox"), typed);
        fireEvent.submit(getForm());

        expect(mockPush).toHaveBeenCalledTimes(1);
      },
    );
  });

  describe("SearchParamsSync", () => {
    it("keeps legacy Genome search URLs renderable in the search bar", async () => {
      mockSearchParams.current = new URLSearchParams({
        type: "genome",
        q: "keyword(E. coli)",
      });

      renderSearchBar();

      await waitFor(() => {
        expect(screen.getByRole("textbox")).toHaveValue("E. coli");
        expect(
          screen.getByRole("combobox", { name: /search type/i }),
        ).toHaveTextContent("Genomes");
      });
    });

    it("recognizes the canonical Strain route and keyword param", async () => {
      mockPathname.current = "/strain";
      mockSearchParams.current = new URLSearchParams({ keyword: "SARS-CoV-2" });

      renderSearchBar();

      await waitFor(() => {
        expect(screen.getByRole("textbox")).toHaveValue("SARS-CoV-2");
        expect(
          screen.getByRole("combobox", { name: /search type/i }),
        ).toHaveTextContent("Strains");
      });
    });

    it("joins multiple keyword matches from URL params", async () => {
      mockSearchParams.current = new URLSearchParams();
      mockSearchParams.current.set("q", "keyword(SARS) keyword(CoV)");

      renderSearchBar();

      await waitFor(() => {
        expect(screen.getByRole("textbox")).toHaveValue("SARS CoV");
      });
    });

    it("preserves plain text when q param has no keyword pattern", async () => {
      mockSearchParams.current = new URLSearchParams();
      mockSearchParams.current.set("q", "plain text");

      renderSearchBar();

      await waitFor(() => {
        expect(screen.getByRole("textbox")).toHaveValue("plain text");
      });
    });
  });

  describe("lazy scope selector", () => {
    it("opens the scope listbox on click and submits with the chosen scope", async () => {
      const user = userEvent.setup();
      renderSearchBar();

      const trigger = screen.getByRole("combobox", { name: "Search type" });
      expect(trigger).toHaveAttribute("aria-haspopup", "listbox");
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(trigger).toHaveTextContent("All Data Types");

      await user.click(trigger);
      const genomesOption = await screen.findByRole("option", {
        name: "Genomes",
      });
      await user.click(genomesOption);

      expect(
        screen.getByRole("combobox", { name: "Search type" }),
      ).toHaveTextContent("Genomes");

      await user.type(screen.getByRole("textbox"), "ebola");
      fireEvent.submit(getForm());

      expect(mockPush).toHaveBeenCalledWith("/genome?keyword=ebola");
    });

    it("opens the scope listbox on ArrowDown", async () => {
      const user = userEvent.setup();
      renderSearchBar();

      const trigger = screen.getByRole("combobox", { name: "Search type" });
      trigger.focus();
      await user.keyboard("{ArrowDown}");

      expect(
        await screen.findByRole("option", { name: "Genomes" }),
      ).toBeInTheDocument();
    });

    it("keeps Select out of search-bar static imports", () => {
      const file = resolve(__dirname, "../search-bar.tsx");
      const offenders = valueImportsMatching(
        readFileSync(file, "utf8"),
        dirname(file),
        /^@\/components\/(?:ui\/select|search\/search-scope-select)$/,
      );
      expect(offenders).toEqual([]);
    });
  });
});
