import { render, screen, within } from "@testing-library/react";

import {
  dxkbPublications,
  publicationsPerRow,
  type Publication,
} from "@/lib/publications";
import { stubMatchMedia } from "@/test-helpers/match-media";

import HomePublications from "../home-publications";

// Embla (the carousel) observes its slides; jsdom has neither observer.
class InertObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords = vi.fn(() => []);
}

beforeEach(() => {
  stubMatchMedia();
  vi.stubGlobal("IntersectionObserver", InertObserver);
  vi.stubGlobal("ResizeObserver", InertObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function publication(n: number): Publication {
  return {
    title: `Paper ${String(n)}`,
    url: `https://example.org/paper-${String(n)}`,
    image: "/images/publications/exaflops.png",
    description: `About paper ${String(n)}.`,
    authors: `Author ${String(n)}`,
    doi: `10.1000/paper-${String(n)}`,
    year: 2020 + n,
  };
}

describe("HomePublications", () => {
  it("shows the curated publications under a plain DXKB Publications heading", () => {
    render(<HomePublications />);

    const section = screen.getByRole("region", { name: "DXKB Publications" });
    const heading = within(section).getByRole("heading", {
      level: 2,
      name: "DXKB Publications",
    });
    expect(within(heading).queryByRole("link")).not.toBeInTheDocument();

    expect(dxkbPublications.length).toBeGreaterThan(0);
    for (const item of dxkbPublications) {
      const link = within(section).getByRole("link", { name: item.title });
      expect(link).toHaveAttribute("href", item.url);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(within(section).getByText(item.description)).toBeInTheDocument();
    }
  });

  it("links every curated publication over HTTPS to a local image", () => {
    for (const item of dxkbPublications) {
      expect(new URL(item.url).protocol).toBe("https:");
      expect(item.image).toMatch(/^\/images\/publications\//);
    }
  });

  it("has no dates and no buttons, only the title links", () => {
    render(<HomePublications />);
    const section = screen.getByRole("region", { name: "DXKB Publications" });
    expect(section.querySelector("time")).toBeNull();
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
    expect(within(section).getAllByRole("link")).toHaveLength(
      dxkbPublications.length,
    );
    expect(
      screen.queryByText("Featured Research & Updates"),
    ).not.toBeInTheDocument();
  });

  it(`lays up to ${String(publicationsPerRow)} publications out as one list`, () => {
    const items = Array.from({ length: publicationsPerRow }, (_, i) =>
      publication(i + 1),
    );
    render(<HomePublications items={items} />);
    const section = screen.getByRole("region", { name: "DXKB Publications" });
    expect(within(section).getAllByRole("listitem")).toHaveLength(
      publicationsPerRow,
    );
    expect(
      within(section).queryByRole("button", { name: /next slide/i }),
    ).not.toBeInTheDocument();
  });

  it(`scrolls more than ${String(publicationsPerRow)} publications as a carousel`, async () => {
    const items = Array.from({ length: publicationsPerRow + 1 }, (_, i) =>
      publication(i + 1),
    );
    render(<HomePublications items={items} />);
    const section = screen.getByRole("region", { name: "DXKB Publications" });
    expect(
      await within(section).findByRole("button", { name: /next slide/i }),
    ).toBeInTheDocument();
    for (const item of items) {
      expect(
        within(section).getByRole("link", { name: item.title }),
      ).toBeInTheDocument();
    }
  });

  it("renders nothing when there are no publications", () => {
    const { container } = render(<HomePublications items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
