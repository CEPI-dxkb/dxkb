import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { WorkspaceCrumbs } from "../workspace-breadcrumbs";

vi.mock("next/link", () => ({
  default: ({
    prefetch,
    children,
    ...props
  }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a data-prefetch={String(prefetch)} {...props}>
      {children}
    </a>
  ),
}));

describe("WorkspaceCrumbs", () => {
  it("disables viewport prefetching on breadcrumb ancestor links", () => {
    render(
      <WorkspaceCrumbs
        username="alice"
        path="project/results/run1"
        mode="home"
        currentUsername="alice"
      />,
    );

    const links = screen.getAllByRole("link");
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const link of links) {
      expect(link).toHaveAttribute("data-prefetch", "false");
    }
  });
});
