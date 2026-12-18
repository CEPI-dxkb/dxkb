import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";

import { server } from "@/test-helpers/msw-server";
import {
  genomeEmptyMessage,
  highlightedSuggestion,
  lookupTypedGenome,
  shouldSearch,
  useGenomeTypeahead,
} from "../use-genome-typeahead";

describe("shouldSearch", () => {
  it("returns false for whitespace-only", () => {
    expect(shouldSearch("   ", 0)).toBe(false);
  });

  it("returns true when trimmed length meets minLength", () => {
    expect(shouldSearch("abc", 3)).toBe(true);
  });

  it("returns false when trimmed length is below minLength", () => {
    expect(shouldSearch("ab", 3)).toBe(false);
  });

  it("requires >= 2 chars for numeric genome IDs regardless of minLength", () => {
    expect(shouldSearch("1", 0)).toBe(false);
    expect(shouldSearch("12", 0)).toBe(true);
    expect(shouldSearch("123.45", 0)).toBe(true);
  });

  it("treats dotted numeric as genome ID pattern", () => {
    expect(shouldSearch("1.1", 0)).toBe(true);
    expect(shouldSearch("1.", 5)).toBe(false);
  });
});

describe("useGenomeTypeahead failed search", () => {
  const outage = "BV-BRC genome search failed: 503 Service Unavailable";

  it("keeps the route's reason behind what failed, and retries the same query", async () => {
    let down = true;
    const queries: (string | null)[] = [];
    server.use(
      http.get("*/api/services/genome/search", ({ request }) => {
        queries.push(new URL(request.url).searchParams.get("q"));
        return down
          ? HttpResponse.json(
              { error: outage, code: "upstream" },
              { status: 503 },
            )
          : HttpResponse.json({
              results: [{ genome_id: "83332.12", genome_name: "M. tb H37Rv" }],
            });
      }),
    );
    const { result } = renderHook(() => useGenomeTypeahead({ minQueryLength: 3 }));

    act(() => {
      result.current.setQuery("Mycobacterium");
    });

    await waitFor(() => {
      expect(result.current.error).toBe(`Genome search unavailable: ${outage}`);
    });
    expect(result.current.isLoading).toBe(false);

    down = false;
    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.suggestions).toEqual([
        { genome_id: "83332.12", genome_name: "M. tb H37Rv" },
      ]);
    });
    expect(result.current.error).toBeNull();
    expect(queries).toEqual(["Mycobacterium", "Mycobacterium"]);
  });

  it("retries the all-genomes lookup that failed, not the typed text", async () => {
    let down = true;
    const queries: (string | null)[] = [];
    server.use(
      http.get("*/api/services/genome/search", ({ request }) => {
        queries.push(new URL(request.url).searchParams.get("q"));
        return down
          ? HttpResponse.json(
              { error: outage, code: "upstream" },
              { status: 503 },
            )
          : HttpResponse.json({ results: [] });
      }),
    );
    const { result } = renderHook(() => useGenomeTypeahead({ minQueryLength: 3 }));

    act(() => {
      result.current.setQuery("My");
    });
    act(() => {
      result.current.triggerSearch("");
    });
    await waitFor(() => {
      expect(result.current.error).toBe(`Genome search unavailable: ${outage}`);
    });

    down = false;
    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(queries).toEqual(["", ""]);
  });
});

describe("genomeEmptyMessage", () => {
  it("names the trimmed query, falls back without one, and is null when hidden", () => {
    expect(genomeEmptyMessage("  abc ", true)).toBe('No genomes found for "abc"');
    expect(genomeEmptyMessage("   ", true)).toBe("No genomes found");
    expect(genomeEmptyMessage("abc", false)).toBeNull();
  });
});

describe("highlightedSuggestion", () => {
  const genomes = [
    { genome_id: "1.1", genome_name: "One" },
    { genome_id: "2.2", genome_name: "Two" },
  ];

  it("returns the highlighted genome only while the list is shown", () => {
    expect(highlightedSuggestion(true, genomes, 1)).toEqual(genomes[1]);
    expect(highlightedSuggestion(false, genomes, 1)).toBeNull();
    expect(highlightedSuggestion(true, genomes, -1)).toBeNull();
    expect(highlightedSuggestion(true, genomes, 2)).toBeNull();
  });
});

describe("lookupTypedGenome", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function answerLookup(response: () => Response) {
    const lookups: unknown[] = [];
    server.use(
      http.post("*/api/services/genome/by-ids", async ({ request }) => {
        lookups.push(await request.json());
        return response();
      }),
    );
    return lookups;
  }

  it("asks for a name or ID without looking anything up", async () => {
    vi.spyOn(toast, "error");
    const setIsLoading = vi.fn();
    const onFound = vi.fn();

    await lookupTypedGenome("   ", { setIsLoading, onFound });

    expect(toast.error).toHaveBeenCalledWith("Enter a genome name or ID first");
    expect(setIsLoading).not.toHaveBeenCalled();
    expect(onFound).not.toHaveBeenCalled();
  });

  it("hands over the genome the trimmed query resolves to, then stops loading", async () => {
    const genome = { genome_id: "83332.12", genome_name: "M. tuberculosis" };
    const lookups = answerLookup(() => HttpResponse.json({ results: [genome] }));
    const calls: string[] = [];

    await lookupTypedGenome(" 83332.12 ", {
      setIsLoading: (loading) => calls.push(`loading:${String(loading)}`),
      onFound: (found) => calls.push(`found:${found.genome_id}`),
    });

    expect(lookups).toEqual([{ genome_ids: ["83332.12"] }]);
    expect(calls).toEqual(["loading:true", "found:83332.12", "loading:false"]);
  });

  it("reports a genome the lookup does not find", async () => {
    vi.spyOn(toast, "error");
    answerLookup(() => HttpResponse.json({ results: [] }));
    const onFound = vi.fn();

    await lookupTypedGenome("1.1", { setIsLoading: vi.fn(), onFound });

    expect(toast.error).toHaveBeenCalledWith("Genome not found", {
      description: "1.1 was not found in BV-BRC",
    });
    expect(onFound).not.toHaveBeenCalled();
  });

  it("condenses a long lookup error instead of showing it whole", async () => {
    vi.spyOn(toast, "error");
    const reason = "x".repeat(400);
    answerLookup(() =>
      HttpResponse.json({ error: reason, code: "upstream" }, { status: 504 }),
    );
    const setIsLoading = vi.fn();

    await lookupTypedGenome("1.1", { setIsLoading, onFound: vi.fn() });

    expect(toast.error).toHaveBeenCalledWith(`${"x".repeat(300)}…`);
    expect(setIsLoading).toHaveBeenLastCalledWith(false);
  });

  it("falls back to a named message when the lookup error has no text", async () => {
    vi.spyOn(toast, "error");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("  "));

    await lookupTypedGenome("1.1", { setIsLoading: vi.fn(), onFound: vi.fn() });

    expect(toast.error).toHaveBeenCalledWith("Failed to add genome");
  });
});
