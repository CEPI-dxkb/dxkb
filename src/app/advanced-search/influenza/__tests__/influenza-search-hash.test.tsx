import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";

import { fluHashDebounceMs, useInfluenzaHash } from "@/hooks/views/use-influenza-hash";
import {
  fluHashTooLargeNotice,
  fluSegmentBookmarkNotice,
  fluStateNotice,
  parseFluHash,
} from "@/lib/influenza-search/url-state";
import { defaultFluSearchState, type FluSearchState } from "@/lib/influenza-search/types";
import { settleBackgroundWork } from "@/test-helpers/settle";

import { InfluenzaSearch } from "../influenza-search";
import { chip, distinctOptions, searchButton } from "./form-test-utils";

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

// The option lists have their own MSW tests; none of these tests reads one, and every list here is settled.
vi.mock("@/hooks/views/use-influenza-options", () => ({
  useInfluenzaOptions: () => distinctOptions(),
}));

/** The state the ticket quotes (H5N1 Outbreak 2024), exactly as its JSON reads. */
const ticketJson =
  '{"version":1,"dataType":"genome","virusTypes":["A"],"fields":{"excludeDeprecated":true,"collectionDateFrom":"2024-01-01","collectionDateTo":"2026-12-31","completeGenome":true,"fullSubtype":["H5N1"]},"accessions":"","advanced":[],"showAdvanced":false}';
/** As a browser sends it: every reserved character percent-encoded. */
const ticketHash = `#fluSearch=${encodeURIComponent(ticketJson)}`;
/** As the ticket text shows it, quotes and braces bare (the address bar tolerates them). */
const ticketHashBare = `#fluSearch=${ticketJson}`;

const formPath = "/advanced-search/influenza";

function visit(hash: string) {
  window.history.replaceState(null, "", `${formPath}${hash}`);
}

/** The form state the address holds now, read back through the bookmark parser. */
function bookmarked(): FluSearchState | undefined {
  return parseFluHash(window.location.hash)?.state;
}

/** Unlike `renderForm` in form-test-utils, leaves the address as the test set it with `visit`. */
function renderAtCurrentAddress() {
  const user = userEvent.setup();
  render(<InfluenzaSearch />);
  return user;
}

/** The form's own status region: its chip lists carry live regions of their own. */
function noticeRegion() {
  const region = screen.getAllByRole("status").find((element) => element.id === "flu-search-notice");
  if (!region) throw new Error("The form has no notice status region");
  return region;
}

/** Past the debounce, so a write that should have happened has. */
async function waitOutDebounce() {
  await new Promise((resolve) => setTimeout(resolve, fluHashDebounceMs + 100));
}

/** Another search, to move the address to: influenza B only, a strain name and no dates. */
const otherJson = JSON.stringify({
  version: 1,
  dataType: "genome",
  virusTypes: ["B"],
  fields: { excludeDeprecated: true, strainName: "B/Victoria/2/87" },
  accessions: "",
  advanced: [],
  showAdvanced: false,
});
const otherHash = `#fluSearch=${encodeURIComponent(otherJson)}`;

/**
 * Moves the address to `hash` as the address bar or a Back between hash entries does: jsdom
 * fires `hashchange` for the assignment, after it, so the act waits for the event.
 */
async function navigateToHash(hash: string) {
  await act(async () => {
    const changed = new Promise<void>((resolve) => {
      window.addEventListener(
        "hashchange",
        () => {
          resolve();
        },
        { once: true },
      );
    });
    window.location.hash = hash;
    await changed;
  });
}

function expectOtherForm() {
  expect(screen.getByLabelText("Strain Name")).toHaveValue("B/Victoria/2/87");
  expect(chip("Virus Type", "Influenza B")).toHaveAttribute("aria-checked", "true");
  expect(chip("Virus Type", "Influenza A")).toHaveAttribute("aria-checked", "false");
  expect(screen.getByLabelText("Collected From")).toHaveValue("");
}

function expectTicketForm() {
  expect(screen.getByLabelText("Collected From")).toHaveValue("2024-01-01");
  expect(screen.getByLabelText("Collected To")).toHaveValue("2026-12-31");
  expect(screen.getByRole("checkbox", { name: "Complete genome only" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Exclude deprecated" })).toBeChecked();
  // H5N1 is in no option list here (the mocked lists hold one value of their own), and is kept.
  expect(screen.getByRole("button", { name: "Remove H5N1" })).toBeInTheDocument();
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("InfluenzaSearch bookmark: reading #fluSearch=", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  it("does not read the address while rendering: the server markup is the default form", () => {
    visit(ticketHash);

    const html = renderToString(<InfluenzaSearch />);

    expect(html).toContain("Search Influenza Data");
    expect(html).not.toContain("2024-01-01");
    expect(html).not.toContain("Remove H5N1");
  });

  it("restores the ticket's hash after mount: H5N1, both dates and Complete genome", () => {
    visit(ticketHash);

    renderAtCurrentAddress();

    expectTicketForm();
    expect(noticeRegion()).toBeEmptyDOMElement();
  });

  it("restores the same hash typed with bare quotes and braces", () => {
    visit(ticketHashBare);

    renderAtCurrentAddress();

    expectTicketForm();
  });

  it("restores a bookmark that turns Exclude deprecated off and asks for a protein search of two virus types", () => {
    const json = JSON.stringify({
      version: 1,
      dataType: "protein",
      virusTypes: ["A", "B"],
      fields: { strainName: "A/Texas 37" },
      accessions: "",
      advanced: [],
      showAdvanced: false,
    });
    visit(`#fluSearch=${encodeURIComponent(json)}`);

    renderAtCurrentAddress();

    expect(screen.getByRole("checkbox", { name: "Exclude deprecated" })).not.toBeChecked();
    expect(chip("Data Type", "Protein")).toHaveAttribute("aria-checked", "true");
    expect(chip("Virus Type", "Influenza A")).toHaveAttribute("aria-checked", "true");
    expect(chip("Virus Type", "Influenza B")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Strain Name")).toHaveValue("A/Texas 37");
  });

  it("applies the bookmark once: a later edit is not undone by it", async () => {
    visit(ticketHash);
    const user = renderAtCurrentAddress();

    await user.clear(screen.getByLabelText("Collected From"));

    expect(screen.getByLabelText("Collected From")).toHaveValue("");
    await waitOutDebounce();
    expect(screen.getByLabelText("Collected From")).toHaveValue("");
  });

  it("restores under StrictMode, whose effects run twice", () => {
    visit(ticketHash);

    render(
      <StrictMode>
        <InfluenzaSearch />
      </StrictMode>,
    );

    expectTicketForm();
  });

  it("leaves the address alone until the form is edited", async () => {
    visit(`${ticketHash}&other=1`);
    const replaceState = vi.spyOn(window.history, "replaceState");
    const before = window.location.href;

    renderAtCurrentAddress();
    await waitOutDebounce();

    expectTicketForm();
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.href).toBe(before);
  });

  it.each([
    ["no hash", ""],
    ["another hash", "#section=3"],
    ["a malformed fluSearch", "#fluSearch=%7Bnot-json"],
    ["a bookmark of another version", `#fluSearch=${encodeURIComponent('{"version":2,"fields":{}}')}`],
  ])("shows the default form and touches nothing for %s", async (_name, hash) => {
    visit(hash);
    const replaceState = vi.spyOn(window.history, "replaceState");
    const before = window.location.href;

    renderAtCurrentAddress();
    await waitOutDebounce();

    expect(screen.getByLabelText("Collected From")).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Exclude deprecated" })).toBeChecked();
    expect(noticeRegion()).toBeEmptyDOMElement();
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.href).toBe(before);
  });

  describe("a legacy Segment bookmark", () => {
    const segmentHash = `#fluSearch=${encodeURIComponent(
      JSON.stringify({
        version: 1,
        dataType: "segment",
        virusTypes: ["A"],
        fields: { excludeDeprecated: true, strainName: "A/Texas/50/2012" },
        accessions: "",
        advanced: [],
        showAdvanced: false,
      }),
    )}`;

    it("restores as a genome search and says so in the status region", async () => {
      visit(segmentHash);

      renderAtCurrentAddress();

      expect(noticeRegion()).toHaveTextContent(fluSegmentBookmarkNotice);
      expect(chip("Data Type", "Genome / Strain")).toHaveAttribute("aria-checked", "true");
      expect(screen.getByLabelText("Strain Name")).toHaveValue("A/Texas/50/2012");
      // The restore writes nothing, so nothing clears the notice by itself.
      await waitOutDebounce();
      expect(noticeRegion()).toHaveTextContent(fluSegmentBookmarkNotice);
    });

    it("is a polite status, not an alert", () => {
      visit(segmentHash);

      renderAtCurrentAddress();

      expect(noticeRegion()).toHaveTextContent(fluSegmentBookmarkNotice);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("drops the notice with the next edit", async () => {
      visit(segmentHash);
      const user = renderAtCurrentAddress();

      await user.type(screen.getByLabelText("Strain Name"), "x");

      await waitFor(() => {
        expect(noticeRegion()).toBeEmptyDOMElement();
      });
      expect(bookmarked()?.strainName).toBe("A/Texas/50/2012x");
      expect(bookmarked()?.dataType).toBe("genome");
    });
  });

  describe("a bookmark with a State but no United States", () => {
    function stateHash(fields: Record<string, unknown>): string {
      return `#fluSearch=${encodeURIComponent(
        JSON.stringify({
          version: 1,
          dataType: "genome",
          virusTypes: ["A"],
          fields: { excludeDeprecated: true, strainName: "A/Texas/50/2012", ...fields },
          accessions: "",
          advanced: [],
          showAdvanced: false,
        }),
      )}`;
    }

    it("restores without the State, which the form no longer shows, and says so in the status region", async () => {
      visit(stateHash({ stateProvince: "Texas" }));

      renderAtCurrentAddress();

      expect(noticeRegion()).toHaveTextContent(fluStateNotice);
      expect(screen.queryByLabelText("State")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Strain Name")).toHaveValue("A/Texas/50/2012");
      // The restore writes nothing, so nothing clears the notice by itself.
      await waitOutDebounce();
      expect(noticeRegion()).toHaveTextContent(fluStateNotice);
    });

    it("restores the State, with no notice, when the United States is a chosen country", () => {
      visit(stateHash({ isolationCountry: ["USA"], stateProvince: "Texas" }));

      renderAtCurrentAddress();

      expect(noticeRegion()).toBeEmptyDOMElement();
      expect(screen.getByLabelText("State")).toHaveValue("Texas");
    });
  });
});

describe("InfluenzaSearch bookmark: following the address while mounted", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  it("shows another bookmark pasted into the address bar, writing nothing back, and writes the next edit on top of it", async () => {
    visit(ticketHash);
    const replaceState = vi.spyOn(window.history, "replaceState");
    const user = renderAtCurrentAddress();
    expectTicketForm();

    await navigateToHash(otherHash);

    expectOtherForm();
    await waitOutDebounce();
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(otherHash);

    await user.type(screen.getByLabelText("Strain Name"), "x");

    await waitFor(() => {
      expect(bookmarked()?.strainName).toBe("B/Victoria/2/87x");
    });
    expect(bookmarked()).toEqual(expect.objectContaining({ virusTypes: ["B"], collectionDateFrom: "" }));
  });

  it("follows Back and Forward between hash entries, which fire popstate", async () => {
    visit(ticketHash);
    renderAtCurrentAddress();
    expectTicketForm();

    // An entry change that fires no hashchange here, as a Back between pushed entries reports it.
    window.history.replaceState(null, "", `${formPath}${otherHash}`);
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
      await Promise.resolve();
    });

    expectOtherForm();
  });

  it("drops the edit pending when the address changes, so it cannot overwrite the entry Back reached", async () => {
    visit(ticketHash);
    const replaceState = vi.spyOn(window.history, "replaceState");
    const user = renderAtCurrentAddress();
    await user.type(screen.getByLabelText("Strain Name"), "A/late");

    await navigateToHash(otherHash);
    await waitOutDebounce();

    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(otherHash);
    expectOtherForm();
  });

  it("clears the lit preset chip and the Search errors of the state it replaces", async () => {
    visit("");
    const user = renderAtCurrentAddress();
    await user.click(chip("Presets", "H5N1 Outbreak 2024"));
    await user.type(screen.getByLabelText("Strain Name"), "*");
    await user.click(searchButton());
    expect(chip("Presets", "H5N1 Outbreak 2024")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Strain name cannot contain");

    await navigateToHash(otherHash);

    expect(chip("Presets", "H5N1 Outbreak 2024")).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expectOtherForm();
  });

  it("leaves the form alone for an address with no search, yet still drops the pending write", async () => {
    visit(ticketHash);
    const replaceState = vi.spyOn(window.history, "replaceState");
    const user = renderAtCurrentAddress();
    await user.type(screen.getByLabelText("Strain Name"), "A/kept");

    await navigateToHash("#section=3");
    await waitOutDebounce();

    expect(screen.getByLabelText("Strain Name")).toHaveValue("A/kept");
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#section=3");

    // The next edit writes, beside the anchor.
    await user.type(screen.getByLabelText("Strain Name"), "!");
    await waitFor(() => {
      expect(bookmarked()?.strainName).toBe("A/kept!");
    });
    expect(new URLSearchParams(window.location.hash.slice(1)).get("section")).toBe("3");
  });

  describe("an address that no longer holds the form's search", () => {
    /** Search without an edit, returning the address the form had written when it navigated. */
    async function searchAndReadAddress() {
      let addressAtPush = "";
      mockPush.mockImplementation(() => {
        addressAtPush = window.location.hash;
      });
      const user = userEvent.setup();
      await user.click(searchButton());
      expect(mockPush).toHaveBeenCalledTimes(1);
      return addressAtPush;
    }

    it("writes the restored search beside an unrelated anchor when Search is pressed with no edit", async () => {
      visit("");
      renderAtCurrentAddress();
      await navigateToHash(otherHash);
      expectOtherForm();

      await navigateToHash("#section=3");
      const address = await searchAndReadAddress();

      // Back returns to the form, not a blank one.
      expect(parseFluHash(address)?.state).toEqual(expect.objectContaining({ virusTypes: ["B"], strainName: "B/Victoria/2/87" }));
      expect(new URLSearchParams(address.slice(1)).get("section")).toBe("3");
    });

    it("writes the restored search over a bookmark that does not parse when Search is pressed with no edit", async () => {
      visit("");
      renderAtCurrentAddress();
      await navigateToHash(otherHash);
      expectOtherForm();

      await navigateToHash(`#section=3&fluSearch=${encodeURIComponent("{not json")}`);
      expect(parseFluHash(window.location.hash)).toBeNull();
      const address = await searchAndReadAddress();

      expect(parseFluHash(address)?.state).toEqual(expect.objectContaining({ virusTypes: ["B"], strainName: "B/Victoria/2/87" }));
      expect(new URLSearchParams(address.slice(1)).get("section")).toBe("3");
    });

    it("still writes nothing by itself: an unedited form after the move leaves the address alone", async () => {
      visit(ticketHash);
      const replaceState = vi.spyOn(window.history, "replaceState");
      renderAtCurrentAddress();
      expectTicketForm();

      await navigateToHash("#section=3");
      await waitOutDebounce();

      expectTicketForm();
      expect(replaceState).not.toHaveBeenCalled();
      expect(window.location.hash).toBe("#section=3");
    });
  });

  it("stops following the address once the form unmounts", async () => {
    visit("");
    const onRestore = vi.fn();
    const onNotice = vi.fn();
    const { unmount } = renderHook(() => useInfluenzaHash(defaultFluSearchState, { onRestore, onNotice }));

    // While mounted it follows the address: this is what unmounting must end.
    await navigateToHash(otherHash);
    expect(onRestore).toHaveBeenCalled();
    expect(onNotice).toHaveBeenCalled();
    const restored = onRestore.mock.calls.length;
    const noticed = onNotice.mock.calls.length;

    unmount();
    const replaceState = vi.spyOn(window.history, "replaceState");
    await navigateToHash(ticketHash);
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitOutDebounce();

    // The form's callbacks are not called again, and the address stays as the user set it.
    expect(onRestore).toHaveBeenCalledTimes(restored);
    expect(onNotice).toHaveBeenCalledTimes(noticed);
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(ticketHash);
  });
});

describe("InfluenzaSearch bookmark: writing #fluSearch=", () => {
  beforeEach(() => {
    mockPush.mockReset();
  });

  it("writes an edit after the debounce, not before, keeping the restored fields", async () => {
    visit(ticketHash);
    const replaceState = vi.spyOn(window.history, "replaceState");
    const user = renderAtCurrentAddress();

    await user.type(screen.getByLabelText("Strain Name"), "A/cattle");

    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(ticketHash);
    await waitFor(() => {
      expect(bookmarked()?.strainName).toBe("A/cattle");
    });
    expect(bookmarked()).toEqual(
      expect.objectContaining({
        dataType: "genome",
        collectionDateFrom: "2024-01-01",
        collectionDateTo: "2026-12-31",
        completeGenome: true,
        fullSubtype: ["H5N1"],
      }),
    );
  });

  it("writes one entry for a burst of edits, by replaceState (no history entry)", async () => {
    visit("");
    const replaceState = vi.spyOn(window.history, "replaceState");
    const pushState = vi.spyOn(window.history, "pushState");
    const user = renderAtCurrentAddress();

    await user.type(screen.getByLabelText("Strain Name"), "A/swine/Iowa");
    await waitFor(() => {
      expect(bookmarked()?.strainName).toBe("A/swine/Iowa");
    });
    await waitOutDebounce();

    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(pushState).not.toHaveBeenCalled();
  });

  it("keeps the other hash params and the path and query", async () => {
    window.history.replaceState(null, "", `${formPath}?from=menu#section=3&other=a%20b`);
    const user = renderAtCurrentAddress();

    await user.click(screen.getByRole("checkbox", { name: "Complete genome only" }));

    await waitFor(() => {
      expect(window.location.hash).toContain("fluSearch=");
    });
    const params = new URLSearchParams(window.location.hash.slice(1));
    expect(params.get("section")).toBe("3");
    expect(params.get("other")).toBe("a b");
    expect(bookmarked()?.completeGenome).toBe(true);
    expect(window.location.pathname).toBe(formPath);
    expect(window.location.search).toBe("?from=menu");
  });

  it("clears fluSearch, and only it, when Reset brings the default state back", async () => {
    visit(`${ticketHash}&other=1`);
    const user = renderAtCurrentAddress();

    await user.click(screen.getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(window.location.hash).toBe("#other=1");
    });
    expect(screen.getByLabelText("Collected From")).toHaveValue("");
  });

  it("leaves no hash at all when the default state is the only thing it held", async () => {
    visit(ticketHash);
    const user = renderAtCurrentAddress();

    await user.click(screen.getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(window.location.href).not.toContain("#");
    });
    expect(window.location.pathname).toBe(formPath);
  });

  it("writes the lit preset's state, and clears it again when the preset is turned off", async () => {
    visit("");
    const user = renderAtCurrentAddress();

    await user.click(chip("Presets", "H5N1 Outbreak 2024"));
    await waitFor(() => {
      expect(bookmarked()?.fullSubtype).toEqual(["H5N1"]);
    });
    await user.click(chip("Presets", "H5N1 Outbreak 2024"));

    await waitFor(() => {
      expect(window.location.href).not.toContain("fluSearch");
    });
  });

  it("writes the pending edit before Search navigates, so Back restores the form", async () => {
    visit("");
    let addressAtPush = "";
    mockPush.mockImplementation(() => {
      addressAtPush = window.location.hash;
    });
    const replaceState = vi.spyOn(window.history, "replaceState");
    const user = renderAtCurrentAddress();

    await user.type(screen.getByLabelText("Strain Name"), "A/duck");
    await user.click(searchButton());

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(parseFluHash(addressAtPush)?.state.strainName).toBe("A/duck");
    // That write is the only one: the debounce has nothing left to write.
    await waitOutDebounce();
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it("writes nothing for an edit still pending when the form unmounts", async () => {
    visit("");
    const replaceState = vi.spyOn(window.history, "replaceState");
    const user = userEvent.setup();
    const { unmount } = render(<InfluenzaSearch />);

    await user.type(screen.getByLabelText("Strain Name"), "A/goose");
    unmount();
    await waitOutDebounce();

    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.href).not.toContain("fluSearch");
  });

  describe("a search too large for the address", () => {
    const oversize = `CY${"0".repeat(4100)}`;

    it("shows a notice in the status region and leaves fluSearch out of the address", async () => {
      visit(`${ticketHash}&other=1`);
      const user = renderAtCurrentAddress();

      await user.click(screen.getByLabelText("Accessions"));
      await user.paste(oversize);

      await waitFor(() => {
        expect(noticeRegion()).toHaveTextContent(fluHashTooLargeNotice);
      });
      // The stale, smaller bookmark goes too, so the address never names a different search.
      expect(window.location.hash).toBe("#other=1");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Accessions")).toHaveValue(oversize);
    });

    it("writes again, and drops the notice, once the search fits", async () => {
      visit("");
      const user = renderAtCurrentAddress();
      await user.click(screen.getByLabelText("Accessions"));
      await user.paste(oversize);
      await waitFor(() => {
        expect(noticeRegion()).toHaveTextContent(fluHashTooLargeNotice);
      });

      await user.clear(screen.getByLabelText("Accessions"));
      await user.type(screen.getByLabelText("Accessions"), "CY098641");

      await waitFor(() => {
        expect(noticeRegion()).toBeEmptyDOMElement();
      });
      expect(bookmarked()?.accessions).toBe("CY098641");
    });
  });

  it("says why when the browser refuses the write, with the browser's own message", async () => {
    visit("");
    vi.spyOn(window.history, "replaceState").mockImplementation(() => {
      // What a browser throws is a DOMException (an Error there) named SecurityError.
      throw Object.assign(new Error("The operation is insecure."), { name: "SecurityError" });
    });
    const user = renderAtCurrentAddress();

    await user.type(screen.getByLabelText("Strain Name"), "A/x");

    await waitFor(() => {
      expect(noticeRegion()).toHaveTextContent(
        "Unable to save these selections in browser history (The operation is insecure.). Back and bookmarks may not restore this search.",
      );
    });
    // The form itself carries on.
    expect(screen.getByLabelText("Strain Name")).toHaveValue("A/x");
  });

  it("writes the edit at Search when the browser refused the debounced write, so Back restores it", async () => {
    visit("");
    let addressAtPush = "";
    mockPush.mockImplementation(() => {
      addressAtPush = window.location.hash;
    });
    // Safari throttles replaceState: the first write is refused, the next is allowed.
    const replaceState = vi.spyOn(window.history, "replaceState").mockImplementationOnce(() => {
      throw Object.assign(new Error("Attempt to use history.replaceState() more than 100 times per 10 seconds"), {
        name: "SecurityError",
      });
    });
    const user = renderAtCurrentAddress();

    await user.type(screen.getByLabelText("Strain Name"), "A/duck");
    await waitFor(() => {
      expect(noticeRegion()).toHaveTextContent("Unable to save these selections in browser history");
    });
    expect(window.location.hash).toBe("");

    // No further edit: Search itself writes the state the refused write left out of the address.
    await user.click(searchButton());

    expect(replaceState).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(parseFluHash(addressAtPush)?.state.strainName).toBe("A/duck");
    expect(String(mockPush.mock.calls[0][0])).toContain("duck");
    expect(noticeRegion()).toBeEmptyDOMElement();
  });

  it("does not write the same state twice once a write went through", async () => {
    visit("");
    const replaceState = vi.spyOn(window.history, "replaceState");
    const user = renderAtCurrentAddress();

    await user.type(screen.getByLabelText("Strain Name"), "A/duck");
    await waitFor(() => {
      expect(bookmarked()?.strainName).toBe("A/duck");
    });
    await user.click(searchButton());

    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it("debounces by the exported delay", () => {
    expect(fluHashDebounceMs).toBe(200);
  });
});

describe("InfluenzaSearch bookmark: a round trip", () => {
  it("restores what a previous visit wrote", async () => {
    visit("");
    const user = userEvent.setup();
    const first = render(<InfluenzaSearch />);
    await user.click(chip("Presets", "H5N1 Outbreak 2024"));
    await user.type(screen.getByLabelText("Strain Name"), "A/cattle");
    await waitFor(() => {
      expect(bookmarked()?.strainName).toBe("A/cattle");
    });
    const written = window.location.hash;
    await settleBackgroundWork();

    // A fresh page load at that address, as a bookmark or Back would give.
    first.unmount();
    render(<InfluenzaSearch />);

    expect(window.location.hash).toBe(written);
    expect(screen.getByLabelText("Strain Name")).toHaveValue("A/cattle");
    expect(screen.getByLabelText("Collected From")).toHaveValue("2024-01-01");
    expect(screen.getByRole("checkbox", { name: "Complete genome only" })).toBeChecked();
  });
});
