import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { MobileSheetNavigation } from "../mobile-sheet-navigation";
import {
  browseOrganismItems,
  dataTypeItems,
  featuredVirusItems,
} from "../navbar-links";

const props = {
  favoritePaths: ["/alice@bvbrc/home/Favorite Folder"],
  isAuthenticated: true,
  recentFolders: [
    {
      path: "/alice@bvbrc/home/Recent Folder",
      visitedAt: 1,
    },
  ],
  wsUsername: "alice@bvbrc",
};

const outbreakTitles = [
  "Measles 2025",
  "Influenza H5N1 2024",
  "Mpox 2024",
  "SARS-CoV-2",
];

describe("MobileSheetNavigation", () => {
  it("preserves the navigation landmark and section controls", () => {
    render(<MobileSheetNavigation {...props} />);

    expect(screen.getByRole("navigation")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Browse19" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: /Services\d+/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: "Workspace10" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: "Resources4" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("groups the CEPI taxa, the organism links and the data types in the Browse section", async () => {
    const user = userEvent.setup();
    render(<MobileSheetNavigation {...props} />);

    await user.click(screen.getByRole("button", { name: "Browse19" }));

    // Every other section is collapsed, so the navigation's visible links are the Browse items.
    const expectedItems = [
      ...featuredVirusItems,
      ...browseOrganismItems,
      ...dataTypeItems,
    ];
    const links = within(screen.getByRole("navigation")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      expectedItems.map((item) => item.href),
    );
    expect(links.map((link) => link.textContent)).toEqual(
      expectedItems.map((item) => item.title),
    );
    for (const label of ["Viruses", "Organisms", "Data types"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("retains external-link behavior for sheet destinations", async () => {
    const user = userEvent.setup();
    render(<MobileSheetNavigation {...props} />);

    await user.click(screen.getByRole("button", { name: "Resources4" }));

    const docs = screen.getByRole("link", { name: /Documentation/ });
    expect(docs).toHaveAccessibleName(/Documentation \(opens in a new tab\)/);
    expect(docs).toHaveAttribute("target", "_blank");
    expect(docs).toHaveAttribute("rel", "noopener noreferrer");
  });

  it.each([
    {
      name: "marks the Services outbreak links as external",
      section: "BV-BRC Outbreak Tracker",
      links: outbreakTitles.map((title) => ({ title, href: undefined })),
    },
    {
      name: "lists the legacy structure prediction services as external links",
      section: "Structure Prediction",
      links: [
        ["Protein Structure Prediction", "PredictStructure"],
      ].map(([title, appId]) => ({
        title,
        href: `https://www.dxkb.org/app/${appId}`,
      })),
    },
  ])("$name", async ({ section, links }) => {
    const user = userEvent.setup();
    render(<MobileSheetNavigation {...props} />);

    await user.click(screen.getByRole("button", { name: /Services\d+/ }));
    await user.click(screen.getByRole("button", { name: section }));

    for (const { title, href } of links) {
      const link = screen.getByRole("link", {
        name: `${title} (opens in a new tab)`,
      });
      expect(link).toHaveAccessibleName(`${title} (opens in a new tab)`);
      if (href !== undefined) {
        expect(link).toHaveAttribute("href", href);
      }
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expectIconAfterLabel(link, title);
    }
  });

  it.each([
    ["StabiliNNator", "/services/stabilinnator"],
    ["FrustraMPNN", "/services/frustrampnn"],
    ["ProteinMPNN", "/services/proteinmpnn"],
    ["ThermoMPNN", "/services/stability-prediction"],
  ])("lists %s under Structure Prediction as an in-app link", async (title, href) => {
    const user = userEvent.setup();
    render(<MobileSheetNavigation {...props} />);

    await user.click(screen.getByRole("button", { name: /Services\d+/ }));
    await user.click(screen.getByRole("button", { name: "Structure Prediction" }));

    const link = screen.getByRole("link", { name: title });
    expect(link).toHaveAccessibleName(title);
    expect(link).toHaveAttribute("href", href);
    expect(link).not.toHaveAttribute("target", "_blank");
    expect(link).not.toHaveAttribute("rel");
    expect(link.querySelector("svg.lucide-external-link")).toBeNull();
    expect(
      screen.queryByRole("link", { name: `${title} (opens in a new tab)` }),
    ).toBeNull();
  });

  it("marks sign-in-required services with a lock while signed out", async () => {
    const user = userEvent.setup();
    render(<MobileSheetNavigation {...props} isAuthenticated={false} />);

    await user.click(screen.getByRole("button", { name: /Services\d+/ }));
    await user.click(screen.getByRole("button", { name: "Genomics" }));
    await user.click(
      screen.getByRole("button", { name: "BV-BRC Outbreak Tracker" }),
    );

    const blast = screen.getByRole("link", { name: "BLAST (sign-in required)" });
    expect(blast.querySelector("svg.lucide-lock")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    const measles = screen.getByRole("link", {
      name: "Measles 2025 (opens in a new tab)",
    });
    expect(measles.querySelector("svg.lucide-lock")).toBeNull();
  });

  it("opens Mobile Element Detection in the app, locked while signed out", async () => {
    const user = userEvent.setup();
    render(<MobileSheetNavigation {...props} isAuthenticated={false} />);

    await user.click(screen.getByRole("button", { name: /Services\d+/ }));
    await user.click(screen.getByRole("button", { name: "Metagenomics" }));

    const link = screen.getByRole("link", {
      name: "Mobile Element Detection (sign-in required)",
    });
    expect(link).toHaveAttribute("href", "/services/mobile-element-detection");
    expect(link).not.toHaveAttribute("target", "_blank");
    expect(link.querySelector("svg.lucide-external-link")).toBeNull();
    expect(link.querySelector("svg.lucide-lock")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("shows no service locks once signed in", async () => {
    const user = userEvent.setup();
    render(<MobileSheetNavigation {...props} />);

    await user.click(screen.getByRole("button", { name: /Services\d+/ }));
    await user.click(screen.getByRole("button", { name: "Genomics" }));

    expect(screen.getByRole("link", { name: "BLAST" })).toBeInTheDocument();
    expect(screen.queryByTestId("sign-in-required-icon")).toBeNull();
  });
});

function expectIconAfterLabel(link: HTMLElement, label: string) {
  const icon = link.querySelector("svg.lucide-external-link");
  expect(icon).toHaveAttribute("aria-hidden", "true");
  const children = Array.from(link.childNodes);
  const labelIndex = children.findIndex((node) => node.textContent === label);
  expect(labelIndex).toBeGreaterThanOrEqual(0);
  expect(children.findIndex((node) => node === icon)).toBeGreaterThan(
    labelIndex,
  );
}
