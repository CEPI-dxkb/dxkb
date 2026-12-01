import { render, screen } from "@testing-library/react";

const { navigation } = vi.hoisted(() => ({
  navigation: { pathname: "/services/blast", search: "" },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

import { serviceCatalog } from "@/lib/services/catalog";
import { SignedOutServicePreview } from "../signed-out-service-preview";

describe("SignedOutServicePreview", () => {
  beforeEach(() => {
    navigation.pathname = "/services/blast";
    navigation.search = "";
  });

  it("shows the service's heading and description with a sign-in prompt", () => {
    render(<SignedOutServicePreview />);

    expect(
      screen.getByRole("heading", { level: 1, name: "BLAST" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(serviceCatalog.blast.description),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Sign in to use BLAST" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in?redirect=/services/blast",
    );
    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/sign-up?redirect=/services/blast");
  });

  it("returns to the same page, query included, after signing in", () => {
    navigation.pathname = "/services/genome-assembly";
    navigation.search = "rerun_key=abc";
    render(<SignedOutServicePreview />);

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in?redirect=/services/genome-assembly?rerun_key%3Dabc",
    );
  });

  it("renders a JSX description from the catalog", () => {
    navigation.pathname = "/services/genome-alignment";
    render(<SignedOutServicePreview />);

    expect(
      screen.getByRole("link", { name: /progressiveMauve/ }),
    ).toBeInTheDocument();
  });

  it("still offers sign-in for a path the catalog does not know", () => {
    navigation.pathname = "/services/not-a-service";
    render(<SignedOutServicePreview />);

    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(
      screen.getByText("Sign in to use this service"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in?redirect=/services/not-a-service",
    );
  });
});
