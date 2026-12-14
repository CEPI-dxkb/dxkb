import { render, screen } from "@testing-library/react";
import HelpTopics from "../help-topics";

describe("HelpTopics", () => {
  it("links to the public workspaces under their name", () => {
    render(<HelpTopics />);

    expect(
      screen.getByRole("link", { name: "Explore Public Workspaces" }),
    ).toHaveAttribute("href", "/workspace/public");
  });
});
