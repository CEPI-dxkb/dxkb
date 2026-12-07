import { render, screen } from "@testing-library/react";

import Footer from "../footer";

describe("Footer social links", () => {
  it.each([
    ["Argonne National Laboratory on X", "https://x.com/argonne"],
    [
      "Argonne National Laboratory on Facebook",
      "https://www.facebook.com/argonne",
    ],
    [
      "Argonne National Laboratory on Instagram",
      "https://www.instagram.com/argonne/",
    ],
    ["DXKB on GitHub", "https://github.com/CEPI-dxkb"],
    [
      "Argonne National Laboratory on YouTube",
      "https://www.youtube.com/@ArgonneLab",
    ],
  ])("links %s to %s", (name, href) => {
    render(<Footer />);
    expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
  });

  it("never links a platform's bare home page", () => {
    render(<Footer />);
    const bareHomePage =
      /^https?:\/\/(www\.)?(twitter|x|facebook|instagram|youtube|github)\.com\/?$/;
    const hrefs = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href") ?? "");
    expect(hrefs.filter((href) => bareHomePage.test(href))).toEqual([]);
  });
});
