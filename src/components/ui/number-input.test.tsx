import { createRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { NumberInput } from "./number-input";

function getInput(name: string) {
  return screen.getByRole("textbox", { name });
}

describe("NumberInput", () => {
  describe("refs and keyboard routing", () => {
    it("forwards the input element to an object ref and clears it on unmount", () => {
      const ref = createRef<HTMLInputElement>();
      const { unmount } = render(
        <NumberInput ref={ref} aria-label="Quantity" />,
      );

      expect(ref.current).toBe(getInput("Quantity"));

      unmount();
      expect(ref.current).toBeNull();
    });

    it("forwards mount and unmount to a callback ref", () => {
      const ref = vi.fn<(node: HTMLInputElement | null) => void>();
      const { unmount } = render(
        <NumberInput ref={ref} aria-label="Quantity" />,
      );
      const input = getInput("Quantity");

      expect(ref).toHaveBeenCalledWith(input);

      unmount();
      expect(ref).toHaveBeenLastCalledWith(null);
    });

    it("only changes the focused NumberInput", () => {
      render(
        <>
          <NumberInput aria-label="First quantity" defaultValue={1} />
          <NumberInput aria-label="Second quantity" defaultValue={10} />
        </>,
      );
      const first = getInput("First quantity");
      const second = getInput("Second quantity");

      second.focus();
      fireEvent.keyDown(window, { key: "ArrowUp" });

      expect(first).toHaveValue("1");
      expect(second).toHaveValue("11");
    });

    it("ignores keys other than ArrowUp and ArrowDown", () => {
      render(<NumberInput aria-label="Quantity" defaultValue={1} />);
      const input = getInput("Quantity");
      input.focus();

      fireEvent.keyDown(window, { key: "Enter" });

      expect(input).toHaveValue("1");
    });

    it("removes the same global keyboard listener it added when unmounted", () => {
      const addEventListener = vi.spyOn(window, "addEventListener");
      const removeEventListener = vi.spyOn(window, "removeEventListener");
      const keydownHandlers = (spy: typeof addEventListener) =>
        spy.mock.calls
          .filter(([type]) => type === "keydown")
          .map(([, handler]) => handler);
      const { unmount } = render(
        <NumberInput aria-label="Quantity" defaultValue={1} />,
      );
      const added = keydownHandlers(addEventListener);
      expect(added).toHaveLength(1);

      unmount();

      expect(keydownHandlers(removeEventListener)).toEqual(added);
    });
  });

  describe("stepping and limits", () => {
    it("uses the configured step for keyboard and button controls", () => {
      render(
        <NumberInput aria-label="Coverage" defaultValue={100} stepper={50} />,
      );
      const input = getInput("Coverage");
      input.focus();

      fireEvent.keyDown(window, { key: "ArrowUp" });
      expect(input).toHaveValue("150");

      fireEvent.mouseDown(screen.getByRole("button", { name: "Increase value" }));
      fireEvent.mouseUp(screen.getByRole("button", { name: "Increase value" }));
      expect(input).toHaveValue("200");

      fireEvent.mouseDown(screen.getByRole("button", { name: "Decrease value" }));
      fireEvent.mouseUp(screen.getByRole("button", { name: "Decrease value" }));
      expect(input).toHaveValue("150");
    });

    it("starts an empty value at one positive or negative step", () => {
      const { rerender } = render(
        <NumberInput aria-label="Quantity" stepper={5} />,
      );
      const input = getInput("Quantity");
      input.focus();

      fireEvent.keyDown(window, { key: "ArrowUp" });
      expect(input).toHaveValue("5");

      rerender(<NumberInput aria-label="Quantity" stepper={5} />);
      fireEvent.change(input, { target: { value: "" } });
      fireEvent.keyDown(window, { key: "ArrowDown" });
      expect(input).toHaveValue("-5");
    });

    it("repeats while a step button is held and stops on release", async () => {
      vi.useFakeTimers();
      try {
        render(<NumberInput aria-label="Quantity" defaultValue={1} />);
        const input = getInput("Quantity");
        const increase = screen.getByRole("button", { name: "Increase value" });

        fireEvent.mouseDown(increase);
        await act(() => vi.advanceTimersByTime(600));
        const heldValue = Number(input.getAttribute("value"));
        expect(heldValue).toBeGreaterThan(2);

        fireEvent.mouseUp(increase);
        await act(() => vi.advanceTimersByTime(1000));
        expect(input).toHaveValue(String(heldValue));
      } finally {
        vi.useRealTimers();
      }
    });

    it("clamps keyboard stepping and disables controls at min and max", () => {
      render(
        <NumberInput
          aria-label="Iterations"
          defaultValue={3}
          min={0}
          max={4}
          stepper={2}
        />,
      );
      const input = getInput("Iterations");
      const increase = screen.getByRole("button", { name: "Increase value" });
      const decrease = screen.getByRole("button", { name: "Decrease value" });
      input.focus();

      fireEvent.keyDown(window, { key: "ArrowUp" });
      expect(input).toHaveValue("4");
      expect(increase).toBeDisabled();

      fireEvent.keyDown(window, { key: "ArrowDown" });
      fireEvent.keyDown(window, { key: "ArrowDown" });
      expect(input).toHaveValue("0");
      expect(decrease).toBeDisabled();
    });

    it("clamps typed values to min and max on blur without a forwarded ref", () => {
      render(
        <NumberInput aria-label="Iterations" min={-2} max={4} defaultValue={2} />,
      );
      const input = getInput("Iterations");

      fireEvent.change(input, { target: { value: "9" } });
      fireEvent.blur(input);
      expect(input).toHaveValue("4");

      fireEvent.change(input, { target: { value: "-3" } });
      fireEvent.blur(input);
      expect(input).toHaveValue("-2");
    });
  });

  describe("values and formatting", () => {
    it("reports keyboard and button stepping in order", () => {
      const onValueChange = vi.fn();
      render(
        <NumberInput
          aria-label="Quantity"
          defaultValue={1}
          onValueChange={onValueChange}
        />,
      );
      const input = getInput("Quantity");
      input.focus();

      fireEvent.keyDown(window, { key: "ArrowUp" });
      fireEvent.mouseDown(
        screen.getByRole("button", { name: "Increase value" }),
      );
      fireEvent.mouseUp(screen.getByRole("button", { name: "Increase value" }));

      expect(input).toHaveValue("3");
      expect(onValueChange.mock.calls).toEqual([[2], [3]]);
    });

    it("reports typed numbers and empty values", () => {
      const onValueChange = vi.fn();
      render(
        <NumberInput aria-label="Quantity" onValueChange={onValueChange} />,
      );
      const input = getInput("Quantity");

      fireEvent.change(input, { target: { value: "42" } });
      expect(input).toHaveValue("42");
      expect(onValueChange).toHaveBeenLastCalledWith(42);

      fireEvent.change(input, { target: { value: "" } });
      expect(input).toHaveValue("");
      expect(onValueChange).toHaveBeenLastCalledWith(undefined);
    });

    it("updates when its controlled value changes", () => {
      const { rerender } = render(
        <NumberInput aria-label="Quantity" value={1} />,
      );

      rerender(<NumberInput aria-label="Quantity" value={7} />);

      expect(getInput("Quantity")).toHaveValue("7");
    });

    it("shows the parent's value again on blur when the parent ignored a cleared box", () => {
      // The pages' `if (value !== undefined) field.handleChange(value)` guard.
      render(
        <NumberInput
          aria-label="Quantity"
          value={5}
          onValueChange={() => undefined}
        />,
      );
      const input = getInput("Quantity");

      fireEvent.change(input, { target: { value: "" } });
      expect(input).toHaveValue("");

      fireEvent.blur(input);
      expect(input).toHaveValue("5");
    });

    it("restores but leaves clamping to the caller when it passes its own onBlur", () => {
      const onBlur = vi.fn();
      const { rerender } = render(
        <NumberInput aria-label="Quantity" min={0} max={9} onBlur={onBlur} />,
      );
      const input = getInput("Quantity");

      // The caller's own range check shows a message for this, so it must stay.
      fireEvent.change(input, { target: { value: "12" } });
      fireEvent.blur(input);
      expect(input).toHaveValue("12");
      expect(onBlur).toHaveBeenCalledTimes(1);

      rerender(
        <NumberInput
          aria-label="Quantity"
          min={0}
          max={9}
          value={3}
          onBlur={onBlur}
          onValueChange={() => undefined}
        />,
      );
      fireEvent.change(input, { target: { value: "" } });
      fireEvent.blur(input);
      expect(input).toHaveValue("3");
      expect(onBlur).toHaveBeenCalledTimes(2);
    });

    it("keeps a cleared box blank on blur when the parent accepted the clear", () => {
      const { rerender } = render(
        <NumberInput aria-label="Quantity" value={5} />,
      );
      const input = getInput("Quantity");

      fireEvent.change(input, { target: { value: "" } });
      rerender(<NumberInput aria-label="Quantity" value={undefined} />);
      fireEvent.blur(input);

      expect(input).toHaveValue("");
    });

    it("keeps an uncontrolled cleared box blank on blur", () => {
      render(<NumberInput aria-label="Quantity" defaultValue={5} />);
      const input = getInput("Quantity");

      fireEvent.change(input, { target: { value: "" } });
      fireEvent.blur(input);

      expect(input).toHaveValue("");
    });

    it("shows whole numbers by default, cutting off typed decimals", () => {
      render(<NumberInput aria-label="Quantity" />);
      const input = getInput("Quantity");

      fireEvent.change(input, { target: { value: "12.7" } });

      expect(input).toHaveValue("12");
    });

    it("keeps as many decimals as decimalScale allows, and no more", () => {
      const onValueChange = vi.fn();
      render(
        <NumberInput
          aria-label="Ratio"
          decimalScale={2}
          onValueChange={onValueChange}
        />,
      );
      const input = getInput("Ratio");

      fireEvent.change(input, { target: { value: "1.234" } });

      expect(input).toHaveValue("1.23");
      expect(onValueChange).toHaveBeenLastCalledWith(1.23);
    });
  });
});

describe("NumberInput stepper arrows", () => {
  it("wraps the input and both arrows in one number-input slot", () => {
    // globals.css hovers the whole field from this slot, so the input and
    // arrows must stay inside it.
    const { container } = render(
      <NumberInput aria-label="Iterations" defaultValue={2} min={0} max={4} />,
    );
    const slot = container.querySelector('[data-slot="number-input"]');

    expect(slot).toContainElement(getInput("Iterations"));
    expect(slot).toContainElement(
      screen.getByRole("button", { name: "Increase value" }),
    );
    expect(slot).toContainElement(
      screen.getByRole("button", { name: "Decrease value" }),
    );
  });

  it("draws each arrow as a stepper button, disabled at its limit", () => {
    render(<NumberInput aria-label="Iterations" value={4} min={0} max={4} />);
    const up = screen.getByRole("button", { name: "Increase value" });
    const down = screen.getByRole("button", { name: "Decrease value" });

    expect(up).toHaveAttribute("data-variant", "stepper");
    expect(down).toHaveAttribute("data-variant", "stepper");
    expect(up).toBeDisabled();
    expect(down).toBeEnabled();
  });
});
