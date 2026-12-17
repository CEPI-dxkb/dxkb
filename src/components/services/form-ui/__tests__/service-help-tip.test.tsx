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
