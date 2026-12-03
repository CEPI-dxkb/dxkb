import { render, screen } from "@testing-library/react";

import { TableCaption } from "@/components/ui/table";

function classes(element: Element): string[] {
  return (element.getAttribute("class") ?? "").split(/\s+/);
}

function renderCaption(props: Parameters<typeof TableCaption>[0]) {
  return render(
    <table>
      <TableCaption {...props} />
    </table>,
  );
}

describe("TableCaption", () => {
  it("is centred across the table, with no wrapper, without a variant", () => {
    renderCaption({ children: "Showing the top 3 of 9" });

    const caption = screen.getByText("Showing the top 3 of 9");

    expect(caption.tagName).toBe("CAPTION");
    expect(classes(caption)).toEqual(
      expect.arrayContaining(["mt-4", "text-sm", "text-muted-foreground"]),
    );
    expect(classes(caption)).not.toContain("text-left");
  });

  it("starts at the left edge and keeps its text in line with the cells and at the scroller's left edge with the sticky-start variant, and keeps the passed classes", () => {
    renderCaption({
      variant: "sticky-start",
      className: "font-medium",
      children: "Showing the top 3 of 9",
    });

    const text = screen.getByText("Showing the top 3 of 9");
    const caption = text.closest("caption");

    expect(caption).not.toBeNull();
    expect(classes(caption as Element)).toEqual(
      expect.arrayContaining([
        "text-left",
        "mt-4",
        "text-muted-foreground",
        "font-medium",
      ]),
    );
    // The caption is as wide as its table, so it is the text inside that sticks.
    expect(text.tagName).toBe("SPAN");
    expect(classes(text)).toEqual(
      expect.arrayContaining(["sticky", "left-2", "ml-2", "inline-block"]),
    );
    expect(caption).not.toHaveAttribute("variant");
  });
});
