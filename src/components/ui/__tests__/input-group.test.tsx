import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createPortal } from "react-dom";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

function Field({ popup }: { popup?: boolean }) {
  return (
    <InputGroup>
      <InputGroupAddon>
        <span>Search addon</span>
        <InputGroupButton aria-label="Clear">x</InputGroupButton>
        {/* A popup opened from the addon: portaled out of the group in the DOM, but still its React child. */}
        {popup && createPortal(<div role="dialog" aria-label="Popup"><span>Popup text</span></div>, document.body)}
      </InputGroupAddon>
      <InputGroupInput aria-label="Query" />
    </InputGroup>
  );
}

describe("InputGroupAddon", () => {
  it("focuses the group's input when its own box is clicked", async () => {
    const user = userEvent.setup();
    render(<Field />);

    await user.click(screen.getByText("Search addon"));

    expect(screen.getByRole("textbox", { name: "Query" })).toHaveFocus();
  });

  it("leaves focus on a button inside it", async () => {
    const user = userEvent.setup();
    render(<Field />);

    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(screen.getByRole("button", { name: "Clear" })).toHaveFocus();
  });

  it("does not take focus for a click inside a portaled popup, which bubbles to it through React", async () => {
    const user = userEvent.setup();
    const { container } = render(<Field popup />);
    const popupText = screen.getByText("Popup text");
    // The popup is not in the addon's box, though it is the addon's React child.
    expect(container.contains(popupText)).toBe(false);

    await user.click(popupText);

    expect(screen.getByRole("textbox", { name: "Query" })).not.toHaveFocus();
  });
});
