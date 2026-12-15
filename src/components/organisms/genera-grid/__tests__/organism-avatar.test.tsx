import { render } from "@testing-library/react";

import { organismAvatarColors } from "../avatar-colors";
import { OrganismAvatar } from "../organism-avatar";

describe("OrganismAvatar", () => {
  it("renders identical decorative SVG markup for the same name", () => {
    const first = render(<OrganismAvatar name="SARS-CoV-2" size={28} />);
    const second = render(<OrganismAvatar name="SARS-CoV-2" size={28} />);

    const svg1 = first.container.querySelector("svg");
    const svg2 = second.container.querySelector("svg");
    expect(svg1).not.toBeNull();
    expect(svg1?.getAttribute("width")).toBe("28");
    expect(svg1?.getAttribute("height")).toBe("28");
    expect(svg1?.getAttribute("aria-hidden")).toBe("true");
    expect(svg1?.innerHTML).toBe(svg2?.innerHTML);
  });

  it("varies geometry and palette colors across distinct names", () => {
    const first = render(
      <OrganismAvatar
        name="Coronaviridae"
        size={20}
        colors={organismAvatarColors}
      />,
    );
    const second = render(
      <OrganismAvatar
        name="Flaviviridae"
        size={20}
        colors={organismAvatarColors}
      />,
    );

    expect(first.container.querySelector("svg")?.innerHTML).not.toBe(
      second.container.querySelector("svg")?.innerHTML,
    );
  });

  it("falls back to organismAvatarColors when given an empty palette", () => {
    const { container } = render(
      <OrganismAvatar name="Ebolavirus" size={16} colors={[]} />,
    );
    const background = container.querySelector("svg > rect");
    expect(organismAvatarColors).toContain(background?.getAttribute("fill"));
  });
});
