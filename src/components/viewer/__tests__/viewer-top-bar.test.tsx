import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Cuboid } from "lucide-react";
import Link from "next/link";

import { noop } from "@/lib/utils";

import { ViewerTopBar } from "../viewer-top-bar";

function renderBar(props: Partial<Parameters<typeof ViewerTopBar>[0]> = {}) {
  return render(
    <ViewerTopBar
      icon={<Cuboid aria-hidden="true" />}
      title="model.cif"
      {...props}
    />,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ViewerTopBar", () => {
  it("names the page with an h1 holding the title, hover text and summary", () => {
    renderBar({ titleAttr: "u@bvbrc/home/model.cif", summary: "3 chains" });

    const heading = screen.getByRole("heading", { level: 1, name: "model.cif" });
    expect(heading).toHaveAttribute("title", "u@bvbrc/home/model.cif");
    expect(screen.getByText("3 chains")).toBeVisible();
  });

  it("gives the default back button an accessible name and a divider", () => {
    const { container } = renderBar();

    expect(screen.getByRole("button", { name: "Go back" })).toHaveAttribute(
      "title",
      "Go back",
    );
    expect(
      container.querySelector('[data-orientation="vertical"]'),
    ).toBeInTheDocument();
  });

  it("goes back through history when the tab has any", async () => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(3);
    const back = vi.spyOn(window.history, "back").mockImplementation(noop);
    const close = vi.spyOn(window, "close").mockImplementation(noop);
    renderBar();

    await userEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(back).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });

  it("closes the tab when it was opened with no history behind it", async () => {
    vi.spyOn(window.history, "length", "get").mockReturnValue(1);
    const back = vi.spyOn(window.history, "back").mockImplementation(noop);
    const close = vi.spyOn(window, "close").mockImplementation(noop);
    renderBar();

    await userEvent.click(screen.getByRole("button", { name: "Go back" }));

    expect(close).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it("swaps the default button for a given control", () => {
    renderBar({ back: <Link href="/jobs">Back to jobs</Link> });

    expect(screen.getByRole("link", { name: "Back to jobs" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Go back" }),
    ).not.toBeInTheDocument();
  });

  it("draws no back control and no divider beside it for null", () => {
    const { container } = renderBar({ back: null });

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(
      container.querySelector('[data-orientation="vertical"]'),
    ).not.toBeInTheDocument();
  });
});
