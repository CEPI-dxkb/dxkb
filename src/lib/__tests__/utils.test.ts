import {
  capitalize,
  clientRowId,
  downloadBlob,
  errorMessageOf,
  formatUserFacingErrorMessage,
  getFirstDefined,
  isRecord,
  maxUserFacingErrorMessageLength,
  property,
  truncateMiddle,
} from "@/lib/utils";

describe("isRecord", () => {
  it("accepts plain and null-prototype objects", () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord({ a: 1 })).toBe(true);
    expect(isRecord(Object.create(null))).toBe(true);
  });

  it("rejects null, arrays and primitives", () => {
    for (const value of [null, undefined, [], [1], "x", 0, true, () => undefined]) {
      expect(isRecord(value)).toBe(false);
    }
  });
});

describe("capitalize", () => {
  it("upper-cases only the first character", () => {
    expect(capitalize("workspace")).toBe("Workspace");
    expect(capitalize("data API")).toBe("Data API");
    expect(capitalize("Already")).toBe("Already");
  });

  it("leaves an empty string empty", () => {
    expect(capitalize("")).toBe("");
  });
});

describe("clientRowId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers a fresh UUID each call", () => {
    const first = clientRowId();
    expect(first).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(clientRowId()).not.toBe(first);
  });

  it("falls back to a timestamped id where randomUUID is missing, as outside a secure context", () => {
    vi.stubGlobal("crypto", {});
    const first = clientRowId();
    expect(first).toMatch(/^\d+-[0-9a-f]+$/);
    expect(clientRowId()).not.toBe(first);
  });
});

describe("property", () => {
  it("reads an own or inherited key of an object", () => {
    expect(property({ a: 1 }, "a")).toBe(1);
    expect(property([1, 2], "length")).toBe(2);
  });

  it("answers undefined for a missing key or a non-object", () => {
    expect(property({ a: 1 }, "b")).toBeUndefined();
    for (const value of [null, undefined, "abc", 5]) {
      expect(property(value, "length")).toBeUndefined();
    }
  });
});

describe("truncateMiddle", () => {
  it("returns names at the limit unchanged", () => {
    const exactName = "a".repeat(36);
    expect(truncateMiddle(exactName)).toBe(exactName);
  });

  it("keeps the first and last 16 characters around an ellipsis", () => {
    const longName =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const result = truncateMiddle(longName);
    expect(result).toBe("ABCDEFGHIJKLMNOP...uvwxyz0123456789");
    expect(result.length).toBeLessThanOrEqual(36);
  });

  it("scales the kept edges with a custom limit", () => {
    expect(truncateMiddle("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 10)).toBe("ABC...XYZ");
  });
});

describe("getFirstDefined", () => {
  it("returns the first non-null/undefined value", () => {
    const obj = { a: undefined, b: null, c: "found" };
    expect(getFirstDefined(obj, "a", "b", "c")).toBe("found");
  });

  it("returns undefined when no match exists", () => {
    const obj = { a: undefined, b: null };
    expect(getFirstDefined(obj, "a", "b", "missing")).toBeUndefined();
  });

  it("returns the first key if it has a value", () => {
    const obj = { a: "first", b: "second" };
    expect(getFirstDefined(obj, "a", "b")).toBe("first");
  });

  it("returns 0 and false as valid values", () => {
    const obj = { a: 0, b: false };
    expect(getFirstDefined(obj, "a")).toBe(0);
    expect(getFirstDefined(obj, "b")).toBe(false);
  });
});

describe("formatUserFacingErrorMessage", () => {
  it("keeps a real message intact", () => {
    expect(
      formatUserFacingErrorMessage(
        new Error("Upstream failure: connection reset by peer"),
        "fallback",
      ),
    ).toBe("Upstream failure: connection reset by peer");
  });

  it("falls back for a non-Error rejection", () => {
    expect(formatUserFacingErrorMessage({ status: 502 }, "fallback")).toBe(
      "fallback",
    );
    expect(formatUserFacingErrorMessage("socket reset", "fallback")).toBe(
      "fallback",
    );
    expect(formatUserFacingErrorMessage(undefined, "fallback")).toBe(
      "fallback",
    );
  });

  it("falls back for an empty or whitespace-only Error message", () => {
    // An empty string is falsy and can suppress a `{message && …}` guard, leaving an alert with no text.
    expect(formatUserFacingErrorMessage(new Error(), "fallback")).toBe(
      "fallback",
    );
    expect(formatUserFacingErrorMessage(new Error("   \n"), "fallback")).toBe(
      "fallback",
    );
  });

  it("trims surrounding whitespace off a real message", () => {
    expect(
      formatUserFacingErrorMessage(new Error("  upstream reset  "), "fallback"),
    ).toBe("upstream reset");
  });

  it("leaves a message exactly at the presentation limit untouched", () => {
    const boundary = "x".repeat(maxUserFacingErrorMessageLength);
    expect(formatUserFacingErrorMessage(new Error(boundary), "fallback")).toBe(
      boundary,
    );
  });

  it("truncates past the presentation limit instead of replacing the message", () => {
    const long = `Upstream failure: ${"x".repeat(400)}`;
    const formatted = formatUserFacingErrorMessage(
      new Error(long),
      "fallback",
    );
    expect(formatted).toBe(`${long.slice(0, maxUserFacingErrorMessageLength)}…`);
    expect(formatted).toContain("Upstream failure:");
  });
});

describe("errorMessageOf", () => {
  it("returns an Error's message untouched, however long or empty", () => {
    expect(errorMessageOf(new Error("connection reset"))).toBe("connection reset");
    expect(errorMessageOf(new Error(""))).toBe("");
    const long = "x".repeat(maxUserFacingErrorMessageLength + 100);
    expect(errorMessageOf(new Error(long))).toBe(long);
  });

  it("writes any other thrown value as text", () => {
    expect(errorMessageOf("socket reset")).toBe("socket reset");
    expect(errorMessageOf(502)).toBe("502");
    expect(errorMessageOf(undefined)).toBe("undefined");
    expect(errorMessageOf({ status: 502 })).toBe("[object Object]");
  });
});

describe("downloadBlob", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clicks a detached download anchor for the blob and releases its URL afterwards", () => {
    vi.useFakeTimers();
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:fasta");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    const clicked: { href: string; download: string; attached: boolean }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        clicked.push({
          href: this.href,
          download: this.download,
          attached: this.isConnected,
        });
      },
    );
    const blob = new Blob([">a\nACGT\n"]);

    downloadBlob(blob, "fig_1.1.peg.1.dna.fasta");

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([
      {
        href: "blob:fasta",
        download: "fig_1.1.peg.1.dna.fasta",
        attached: true,
      },
    ]);
    expect(document.querySelector("a[download]")).toBeNull();
    // Not synchronously: WebKit may still be reading the URL.
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:fasta");
  });
});
