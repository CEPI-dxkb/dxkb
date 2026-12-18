import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";

import type { MsaControls } from "../msa-controls";
import { schemesFor } from "../msa-schemes";
import { MsaToolbar } from "../msa-toolbar";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function fakeControls() {
  return {
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    fit: vi.fn(),
    setScheme: vi.fn(),
    setTrackShown: vi.fn(),
    exportSvg: vi.fn(() => Promise.resolve()),
    clearSelection: vi.fn(),
    rowNames: vi.fn(() => ["a", "b"]),
  } satisfies MsaControls;
}

async function openSchemes(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("combobox", { name: "Color scheme" }));
  return screen.findByRole("listbox");
}

async function openExport(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Export SVG" }));
  return screen.findByRole("menu");
}

describe("MsaToolbar", () => {
  it.each([
    ["Zoom out", "zoomOut"],
    ["Zoom in", "zoomIn"],
    ["Fit to window", "fit"],
  ] as const)("%s calls controls.%s", async (name, method) => {
    const user = userEvent.setup();
    const controls = fakeControls();
    render(<MsaToolbar controls={controls} nucleotide={false} />);

    await user.click(screen.getByRole("button", { name }));

    expect(controls[method]).toHaveBeenCalledTimes(1);
  });

  it("starts on the protein default and switches the scheme from the list", async () => {
    const user = userEvent.setup();
    const controls = fakeControls();
    render(<MsaToolbar controls={controls} nucleotide={false} />);
    const trigger = screen.getByRole("combobox", { name: "Color scheme" });
    expect(trigger).toHaveTextContent("MAEditor");

    const list = await openSchemes(user);
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(schemesFor(false).map(({ label }) => label));
    await user.click(within(list).getByRole("option", { name: "Zappo" }));

    expect(controls.setScheme).toHaveBeenCalledWith("jalview_zappo");
    await waitFor(() => {
      expect(trigger).toHaveTextContent("Zappo");
    });
  });

  it("offers the nucleotide schemes for a DNA or RNA alignment", async () => {
    const user = userEvent.setup();
    const controls = fakeControls();
    render(<MsaToolbar controls={controls} nucleotide />);
    expect(
      screen.getByRole("combobox", { name: "Color scheme" }),
    ).toHaveTextContent("Nucleotide");

    const list = await openSchemes(user);
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(schemesFor(true).map(({ label }) => label));
    await user.click(within(list).getByRole("option", { name: "Rainbow" }));

    expect(controls.setScheme).toHaveBeenCalledWith("rainbow_dna");
  });

  it.each([
    ["Conservation", "conservation", true],
    ["Sequence logo", "sequence-logo", false],
    ["Ruler", "position-ruler", true],
  ] as const)(
    "%s toggles the %s track, starting pressed=%s",
    async (name, track, initiallyShown) => {
      const user = userEvent.setup();
      const controls = fakeControls();
      render(<MsaToolbar controls={controls} nucleotide={false} />);
      const toggle = screen.getByRole("button", { name });
      expect(toggle).toHaveAttribute("aria-pressed", String(initiallyShown));

      await user.click(toggle);

      expect(toggle).toHaveAttribute("aria-pressed", String(!initiallyShown));
      expect(controls.setTrackShown).toHaveBeenLastCalledWith(
        track,
        !initiallyShown,
      );

      await user.click(toggle);

      expect(toggle).toHaveAttribute("aria-pressed", String(initiallyShown));
      expect(controls.setTrackShown).toHaveBeenLastCalledWith(
        track,
        initiallyShown,
      );
    },
  );

  it.each([
    ["Current view", "viewport"],
    ["Entire alignment", "entire"],
  ] as const)("Export SVG > %s exports the %s", async (item, scope) => {
    const user = userEvent.setup();
    const controls = fakeControls();
    render(<MsaToolbar controls={controls} nucleotide={false} />);

    const menu = await openExport(user);
    await user.click(within(menu).getByRole("menuitem", { name: item }));

    expect(controls.exportSvg).toHaveBeenCalledWith(scope);
  });

  it("disables Entire alignment and says why when the alignment is too large, leaving Current view available", async () => {
    const user = userEvent.setup();
    const controls = fakeControls();
    const reason =
      "Too large to export as one SVG (600,000 cells). Export the current view instead.";
    render(
      <MsaToolbar
        controls={controls}
        nucleotide={false}
        entireExportDisabledReason={reason}
      />,
    );

    const menu = await openExport(user);
    const entire = within(menu).getByRole("menuitem", {
      name: /^Entire alignment/,
    });
    expect(entire).toHaveAttribute("aria-disabled", "true");
    expect(entire).toHaveTextContent(reason);
    expect(entire).toHaveClass("flex-col");

    await user.click(entire);
    expect(controls.exportSvg).not.toHaveBeenCalled();

    await user.click(
      within(menu).getByRole("menuitem", { name: "Current view" }),
    );
    expect(controls.exportSvg).toHaveBeenCalledWith("viewport");
  });

  it("keeps Entire alignment enabled, with no extra text, when no reason is given", async () => {
    const user = userEvent.setup();
    render(
      <MsaToolbar
        controls={fakeControls()}
        nucleotide={false}
        entireExportDisabledReason={null}
      />,
    );

    const menu = await openExport(user);
    const entire = within(menu).getByRole("menuitem", {
      name: "Entire alignment",
    });
    expect(entire).not.toHaveAttribute("aria-disabled", "true");
    expect(entire).toHaveTextContent(/^Entire alignment$/);
    // The stacked layout is only for an item that carries a description.
    expect(entire).not.toHaveClass("flex-col");
  });

  it("shows the export's own error when it fails", async () => {
    const user = userEvent.setup();
    const controls = fakeControls();
    controls.exportSvg.mockRejectedValueOnce(new Error("canvas lost"));
    render(<MsaToolbar controls={controls} nucleotide={false} />);

    const menu = await openExport(user);
    await user.click(
      within(menu).getByRole("menuitem", { name: "Entire alignment" }),
    );

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Could not export the SVG", {
        description: "canvas lost",
      });
    });
  });

  it("condenses a very long export error and still shows a rejection that is not an Error", async () => {
    const user = userEvent.setup();
    const controls = fakeControls();
    controls.exportSvg
      .mockRejectedValueOnce(new Error("x".repeat(500)))
      .mockRejectedValueOnce("canvas lost");
    render(<MsaToolbar controls={controls} nucleotide={false} />);

    for (const description of [`${"x".repeat(300)}…`, "canvas lost"]) {
      const menu = await openExport(user);
      await user.click(
        within(menu).getByRole("menuitem", { name: "Entire alignment" }),
      );
      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith("Could not export the SVG", {
          description,
        });
      });
    }
  });

  it("disables every control until the viewer is ready", () => {
    render(<MsaToolbar controls={null} nucleotide={false} />);

    for (const name of [
      "Zoom out",
      "Zoom in",
      "Fit to window",
      "Conservation",
      "Sequence logo",
      "Ruler",
      "Export SVG",
    ]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    expect(screen.getByRole("combobox", { name: "Color scheme" })).toBeDisabled();
  });

  it("tells the reader how to select sequences", () => {
    render(<MsaToolbar controls={null} nucleotide={false} />);

    expect(
      screen.getByText("Shift + drag to select sequences"),
    ).toBeInTheDocument();
  });
});
