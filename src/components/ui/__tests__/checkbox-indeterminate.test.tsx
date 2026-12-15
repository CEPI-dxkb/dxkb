import { render, screen } from "@testing-library/react"

import { Checkbox } from "@/components/ui/checkbox"

describe("Checkbox indeterminate", () => {
  it("announces mixed and draws a minus", () => {
    render(
      <Checkbox
        aria-label="Select all rows on this page"
        checked={false}
        indeterminate
      />,
    )
    const box = screen.getByRole("checkbox", {
      name: "Select all rows on this page",
    })
    expect(box).toHaveAttribute("aria-checked", "mixed")
    expect(box.querySelector("svg.lucide-minus")).not.toBeNull()
  })
})
