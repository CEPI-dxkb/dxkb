import { render, screen } from "@testing-library/react";

import { ServiceHelpLabel } from "@/components/services/form-ui/service-label";

describe("ServiceHelpLabel", () => {
  it("names the control it is for, and sits on one row with its info", () => {
    render(
      <div>
        <ServiceHelpLabel htmlFor="host" info={<button type="button">Host help</button>}>
          Host
        </ServiceHelpLabel>
        <input id="host" />
      </div>,
    );

    expect(screen.getByLabelText("Host")).toBe(document.getElementById("host"));
    const label = screen.getByText("Host");
    expect(label.parentElement).toHaveClass("flex", "items-center", "gap-1");
    expect(label.parentElement).toContainElement(screen.getByRole("button", { name: "Host help" }));
  });

  it("drops the label's own bottom margin and keeps a class the caller adds", () => {
    render(
      <ServiceHelpLabel htmlFor="x" className="font-bold" info={null}>
        Name
      </ServiceHelpLabel>,
    );

    const label = screen.getByText("Name");
    expect(label).toHaveClass("service-card-label", "mb-0!", "font-bold");
  });
});
