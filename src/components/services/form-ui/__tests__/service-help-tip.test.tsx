import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ServiceHelpTip } from "@/components/services/form-ui/service-help-tip";

describe("ServiceHelpTip", () => {
  it("names its button after the label and puts the caller's class on the icon", () => {
    render(
      <form onSubmit={(event) => { event.preventDefault(); }}>
        <ServiceHelpTip label="Chains" className="ml-1">
          Leave blank to design all chains.
        </ServiceHelpTip>
      </form>,
    );

    const button = screen.getByRole("button", { name: "Chains help" });
    expect(button).toHaveAttribute("type", "button");
    const icon = button.querySelector("svg");
    expect(icon).toHaveClass("service-card-tooltip-icon", "ml-1");
    expect(icon).toHaveAttribute("aria-hidden", "true");
  });

  it("describes its button with the help text, which the tooltip popup alone would not give", () => {
    render(<ServiceHelpTip label="Taxonomy Name">Taxon must be genus level or below.</ServiceHelpTip>);

    const button = screen.getByRole("button", { name: "Taxonomy Name help" });
    expect(button).toHaveAccessibleDescription("Taxon must be genus level or below.");
    expect(screen.queryByText("Taxon must be genus level or below.", { selector: '[data-slot="tooltip-content"]' })).not.toBeInTheDocument();
  });

  it("keeps its help out of the name of a control whose label holds the tip", () => {
    render(
      <>
        <label htmlFor="taxon">
          Taxonomy Name
          <ServiceHelpTip label="Taxonomy Name">Taxon must be genus level or below.</ServiceHelpTip>
        </label>
        <input id="taxon" />
      </>,
    );

    const input = screen.getByRole("textbox");
    expect(input).toHaveAccessibleName(/Taxonomy Name/);
    expect(input).not.toHaveAccessibleName(/genus level/);
  });

  it("shows its help in a tooltip on keyboard focus, and not before", async () => {
    const user = userEvent.setup();
    render(<ServiceHelpTip label="Host">Pick the host group.</ServiceHelpTip>);
    const tooltip = { selector: '[data-slot="tooltip-content"]' };

    expect(screen.queryByText("Pick the host group.", tooltip)).not.toBeInTheDocument();

    await user.tab();

    expect(screen.getByRole("button", { name: "Host help" })).toHaveFocus();
    expect(await screen.findByText("Pick the host group.", tooltip)).toBeVisible();
  });
});
