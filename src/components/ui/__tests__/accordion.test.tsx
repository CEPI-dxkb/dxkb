import { render, screen } from "@testing-library/react";

import { Accordion, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

function renderTrigger(headingLevel?: 2 | 3) {
  return render(
    <Accordion>
      <AccordionItem value="one">
        <AccordionTrigger headingLevel={headingLevel}>Section</AccordionTrigger>
      </AccordionItem>
    </Accordion>,
  );
}

describe("AccordionTrigger", () => {
  it("is headed by an h3 by default", () => {
    renderTrigger();

    expect(screen.getByRole("heading", { level: 3 }).tagName).toBe("H3");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("is headed by an h2 with headingLevel 2", () => {
    renderTrigger(2);

    expect(screen.getByRole("heading", { level: 2 }).tagName).toBe("H2");
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });
});
