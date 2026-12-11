import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { stubMenuLayout } from "@/test-helpers/menu-layout";
import { renderToString } from "react-dom/server";
import { renderToolbar, toolbarHarness } from "./fixtures/toolbar-harness";

const layout = stubMenuLayout();

const editButton = (name: string) =>
  screen.getByRole("button", { name: `${name}. Edit filter` });

describe("ActiveFilterPill", () => {
  it("shows a filter's first value and how many more", () => {
    renderToolbar({
      filters: { genome_status: ["WGS", "Complete"], host_name: [""] },
    });

    expect(editButton("Genome Status: WGS, Complete")).toHaveTextContent(
      "Genome Status WGS+1",
    );
    expect(editButton("Host Name: (empty)")).toHaveTextContent(
      "Host Name (empty)",
    );
    expect(
      screen.getByRole("button", { name: "Filters, 2 active" }),
    ).toBeInTheDocument();
  });

  it("clears its field from the ×", async () => {
    const user = userEvent.setup();
    const { spies } = renderToolbar({
      filters: { genome_status: ["WGS", "Complete"] },
    });

    await user.click(
      screen.getByRole("button", { name: "Clear Genome Status filter" }),
    );

    expect(spies.setFieldValues).toHaveBeenCalledWith("genome_status", []);
    expect(
      screen.queryByRole("button", { name: /Edit filter$/ }),
    ).not.toBeInTheDocument();
  });

  it("opens the facet's checklist and asks for the counts", async () => {
    const user = userEvent.setup();
    const { spies } = renderToolbar({
      filters: { isolation_country: ["Germany"] },
    });

    await user.click(editButton("Isolation Country: Germany"));

    const list = await screen.findByRole("listbox", {
      name: "Isolation Country values",
    });
    expect(spies.onFacetsWanted).toHaveBeenCalled();
    expect(
      within(list).getByRole("option", { selected: true }),
    ).toHaveTextContent("Germany7");

    await user.click(within(list).getByRole("option", { name: /^France/ }));

    expect(spies.toggleValue).toHaveBeenCalledWith(
      "isolation_country",
      "France",
    );
    expect(
      within(list).getAllByRole("option", { selected: true }),
    ).toHaveLength(2);
  });

  it("stays on the row while open after its last value is unticked", async () => {
    const user = userEvent.setup();
    renderToolbar({ filters: { genome_status: ["WGS"] } });

    await user.click(editButton("Genome Status: WGS"));
    const list = await screen.findByRole("listbox", {
      name: "Genome Status values",
    });
    await user.click(within(list).getByRole("option", { name: /^WGS/ }));

    const held = screen.getByRole("button", { name: "Filter by Genome Status" });
    expect(held).toHaveAttribute("aria-expanded", "true");
    expect(list).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Filters" }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: "Filter by Genome Status" }),
      ).not.toBeInTheDocument();
    });
  });

  it("keeps a link filter's pill open after its last value is unticked", async () => {
    const user = userEvent.setup();
    renderToolbar({ filters: { strain: ["K-12"] } });

    await user.click(editButton("strain: K-12"));
    const list = await screen.findByRole("listbox", { name: "strain values" });
    await user.click(within(list).getByRole("option", { name: /^K-12/ }));

    expect(
      screen.getByRole("button", { name: "Filter by strain" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(list).toBeInTheDocument();
    expect(within(list).getByText("No values picked")).toBeInTheDocument();
    expect(
      within(list).getByText("Without a list of values, only picked values are shown."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("None of the matching records has this field set."),
    ).not.toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: "Filter by strain" }),
      ).not.toBeInTheDocument();
    });
  });

  it("puts pills that do not fit behind +N, which opens the Filters menu on the first", async () => {
    layout.setClientWidth(0);
    const user = userEvent.setup();
    renderToolbar({
      filters: { genome_status: ["WGS"], isolation_country: ["Germany"] },
    });

    const more = await screen.findByRole("button", {
      name: "2 more filters: Genome Status, Isolation Country. Open in the Filters menu",
    });
    expect(more).toHaveTextContent("+2");
    expect(
      screen.queryByRole("button", { name: /Edit filter$/ }),
    ).not.toBeInTheDocument();

    await user.click(more);

    const search = await screen.findByRole("combobox", {
      name: "Filter Genome Status values",
    });
    await waitFor(() => {
      expect(search).toHaveFocus();
    });
    expect(
      screen.getByRole("listbox", { name: "Filters" }),
    ).toBeInTheDocument();
  });

  describe("the track's floor", () => {
    // jsdom lays nothing out: give the hidden "+N" face (the one the overflow count
    // measures) a width, and every other element none.
    let moreFaceWidth = 44;
    beforeEach(() => {
      moreFaceWidth = 44;
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
        function (this: HTMLElement) {
          return this.hasAttribute("data-measure-more") ? moreFaceWidth : 0;
        },
      );
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const track = () =>
      document.querySelector("[data-measure-more]")?.parentElement
        ?.parentElement;

    it('keeps room for "+N" alone (its padding, divider and gap included), so the track never cuts it off', async () => {
      layout.setClientWidth(0);
      renderToolbar({
        filters: { genome_status: ["WGS"], isolation_country: ["Germany"] },
      });

      const more = await screen.findByRole("button", {
        name: /^2 more filters: /,
      });
      expect(more.parentElement).toBe(track());
      expect(more.parentElement).toHaveClass("min-w-(--pill-track-min)");
      expect(more.parentElement).not.toHaveClass("min-w-0");
      expect(
        more.parentElement?.style.getPropertyValue("--pill-track-min"),
      ).toBe(`${String(moreFaceWidth + 17)}px`);
    });

    it("never measures below the floor it paints before measuring", async () => {
      moreFaceWidth = 30;
      layout.setClientWidth(0);
      renderToolbar({
        filters: { genome_status: ["WGS"], isolation_country: ["Germany"] },
      });

      const more = await screen.findByRole("button", {
        name: /^2 more filters: /,
      });
      expect(more.parentElement).toHaveClass("min-w-(--pill-track-min)");
      // `min-w-14`: 56px, more than 30 + 17.
      expect(
        more.parentElement?.style.getPropertyValue("--pill-track-min"),
      ).toBe("56px");
    });

    it("paints its floor before \"+N\" is measured: in the server HTML, and while unmeasured", () => {
      const filters = { genome_status: ["WGS"], isolation_country: ["Germany"] };
      const host = document.createElement("div");
      host.innerHTML = renderToString(toolbarHarness({ filters }).element);
      const serverTrack = host.querySelector("[data-measure-more]")
        ?.parentElement?.parentElement;
      expect(serverTrack).toHaveClass("min-w-14");
      expect(serverTrack).not.toHaveClass("min-w-0");

      // A face that measures 0 (not laid out yet) leaves the floor in place.
      moreFaceWidth = 0;
      renderToolbar({ filters });
      expect(track()).toHaveClass("min-w-14");
      expect(track()).not.toHaveClass("min-w-(--pill-track-min)");
    });

    it("has no floor without a pill", async () => {
      renderToolbar({ filters: {} });

      await waitFor(() => {
        expect(track()).toHaveClass("min-w-0");
      });
      expect(track()).not.toHaveClass("min-w-(--pill-track-min)");
    });

    it("measures the hidden face at the widest count the row can show", async () => {
      layout.setClientWidth(0);
      const fields = [
        "genome_status",
        "isolation_country",
        "host_name",
        "genus",
        "species",
        "strain",
        "serovar",
        "biovar",
        "pathovar",
        "mlst",
        "segment",
      ];
      renderToolbar({
        filters: Object.fromEntries(fields.map((field) => [field, ["x"]])),
      });

      await screen.findByRole("button", { name: /^11 more filters: / });
      expect(document.querySelector("[data-measure-more]")).toHaveTextContent(
        "+11",
      );
    });
  });
});
