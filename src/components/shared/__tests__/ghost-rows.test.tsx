import { render, screen } from "@testing-library/react";
import { GhostRows } from "../grid/ghost-rows";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});

describe("GhostRows", () => {
  it("lays its children over a hidden silhouette of rows", () => {
    const { container } = render(
      <GhostRows>
        <p>Overlay</p>
      </GhostRows>,
    );
    expect(screen.getByText("Overlay")).toBeInTheDocument();
    const ghost = container.querySelector("[aria-hidden='true']");
    expect(ghost).not.toBeNull();
    expect(ghost?.querySelectorAll(".group\\/ghost")).toHaveLength(28);
  });

  it("draws a disabled checkbox in the first column when there is no table around it", () => {
    const { container } = render(
      <GhostRows>
        <p>Overlay</p>
      </GhostRows>,
    );
    const first = container.querySelector(".group\\/ghost");
    expect(first?.children).toHaveLength(8);
    expect(first?.querySelectorAll("[role=checkbox]")).toHaveLength(1);
    expect(first?.querySelector("[role=checkbox]")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("takes its columns from the real header row", () => {
    const { container } = render(
      <div data-grid-region="">
        <table>
          <thead>
            <tr>
              <th>
                <span role="checkbox" aria-checked="false" />
              </th>
              <th>Title</th>
              <th>Organism</th>
            </tr>
          </thead>
        </table>
        <GhostRows>
          <p>Overlay</p>
        </GhostRows>
      </div>,
    );
    const first = container.querySelector(".group\\/ghost");
    expect(first?.children).toHaveLength(3);
    expect(first?.querySelectorAll("[role=checkbox]")).toHaveLength(1);
  });
});
