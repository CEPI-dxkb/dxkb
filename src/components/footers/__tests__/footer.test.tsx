import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";

import Footer from "../footer";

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

describe("Footer", () => {
  it("has no social media or GitHub links", () => {
    render(<Footer />);
    const socialHost =
      /^https?:\/\/(www\.)?(twitter|x|facebook|instagram|youtube|github)\.com(\/|$)/;
    const hrefs = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href") ?? "");
    expect(hrefs.filter((href) => socialHost.test(href))).toEqual([]);
  });

  it("keeps the section links", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Contact Us" })).toHaveAttribute(
      "href",
      "/contact",
    );
    expect(screen.getByRole("link", { name: "ABOUT" })).toHaveAttribute(
      "href",
      "/about",
    );
  });

  it("links Documentation to a real docs page, not the docs site root", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Documentation" })).toHaveAttribute(
      "href",
      "https://docs.dxkb.org/docs/help/about",
    );
  });

  it("disables viewport prefetching on every footer link", () => {
    render(<Footer />);
    const links = screen.getAllByRole("link");
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute("data-prefetch", "false");
    }
  });
});
