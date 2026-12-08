import { render, screen } from "@testing-library/react";

import Footer from "../footer";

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
});
