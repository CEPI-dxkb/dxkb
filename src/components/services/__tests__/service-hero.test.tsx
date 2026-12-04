import { render, screen } from "@testing-library/react";

import { FullBleed, ServiceHeroBand } from "../service-hero";

describe("ServiceHeroBand", () => {
  it("draws the title as the page's h1 with its description and aside", () => {
    render(
      <ServiceHeroBand
        title="Vaxpipe"
        description="Design stabilising mutations."
        aside={<p>2 of 5 steps complete</p>}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Vaxpipe" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Design stabilising mutations."),
    ).toBeInTheDocument();
    expect(screen.getByText("2 of 5 steps complete")).toBeInTheDocument();
  });
});

describe("FullBleed", () => {
  it("clips the body's horizontal overflow only while it is mounted", () => {
    const { unmount } = render(
      <FullBleed>
        <p>content</p>
      </FullBleed>,
    );

    expect(screen.getByText("content").parentElement).toHaveClass(
      "full-bleed",
    );
    expect(document.body).toHaveClass("overflow-x-clip");

    unmount();

    expect(document.body).not.toHaveClass("overflow-x-clip");
  });
});
