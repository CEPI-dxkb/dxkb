import { render, screen, within } from "@testing-library/react";

import { FeaturedOrganismCategoriesGrid } from "../featured-organism-categories-grid";

const categories = [
  {
    title: "The Three Domains",
    organisms: [
      { name: "Bacteria", href: "/taxonomy/2" },
      { name: "Archaea", href: "/taxonomy/2157" },
    ],
  },
  {
    title: "Animals",
    organisms: [
      { name: "Mammalia", href: "/taxonomy/40674" },
    ],
  },
];

describe("FeaturedOrganismCategoriesGrid", () => {
  it("renders each category title as an h3", () => {
    render(<FeaturedOrganismCategoriesGrid categories={categories} />);

    expect(screen.getByRole("heading", { level: 3, name: "The Three Domains" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Animals" })).toBeInTheDocument();
  });

  it("renders organism links within their categories", () => {
    render(<FeaturedOrganismCategoriesGrid categories={categories} />);

    const inCategory = (title: string) => {
      const heading = screen.getByRole("heading", { level: 3, name: title });
      const group = heading.parentElement;
      if (!group) throw new Error(`no group for ${title}`);
      return within(group);
    };
    const domains = inCategory("The Three Domains");
    const animals = inCategory("Animals");

    expect(domains.getAllByRole("link")).toHaveLength(2);
    expect(
      domains.getByRole("link", { name: "View Bacteria overview" }),
    ).toHaveAttribute("href", "/taxonomy/2");
    expect(
      domains.getByRole("link", { name: "View Archaea overview" }),
    ).toHaveAttribute("href", "/taxonomy/2157");
    expect(animals.getAllByRole("link")).toHaveLength(1);
    expect(
      animals.getByRole("link", { name: "View Mammalia overview" }),
    ).toHaveAttribute("href", "/taxonomy/40674");
  });
});
