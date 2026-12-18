import { render, screen, within } from "@testing-library/react";

import { dxkbPublications } from "@/lib/publications";

import PublicationsPage from "../page";

describe("/publications", () => {
  it("lists every paper the home page shows, under its year, newest year first", () => {
    render(<PublicationsPage />);

    const years = screen
      .getAllByText(/^20\d\d$/)
      .map((heading) => heading.textContent);
    expect(years).toEqual(["2025", "2024"]);

    for (const item of dxkbPublications) {
      const link = screen.getByRole("link", { name: item.title });
      expect(link).toHaveAttribute("href", item.url);
      const entry = link.parentElement;
      if (!entry) throw new Error("publication entry missing");
      expect(within(entry).getByText(item.authors)).toBeInTheDocument();
      expect(
        within(entry).getByRole("link", { name: item.doi }),
      ).toHaveAttribute("href", `https://doi.org/${item.doi}`);
    }
  });
});
