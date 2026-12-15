import { render, screen } from "@testing-library/react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"

describe("Avatar xs size and tone fallback", () => {
  it("xs avatar with a tone fallback", () => {
    render(
      <Avatar size="xs" data-testid="avatar">
        <AvatarFallback variant="tone" data-tone="teal">
          B
        </AvatarFallback>
      </Avatar>,
    )
    expect(screen.getByTestId("avatar")).toHaveAttribute("data-size", "xs")
    expect(screen.getByTestId("avatar").className).toContain(
      "data-[size=xs]:size-5.5",
    )
    const fallback = screen.getByText("B")
    expect(fallback).toHaveAttribute("data-tone", "teal")
    expect(fallback.className.split(" ")).toEqual(
      expect.arrayContaining([
        "data-[tone=teal]:bg-tone-teal/12",
        "text-foreground",
        "group-data-[size=xs]/avatar:text-2xs",
        "group-data-[size=xs]/avatar:font-semibold",
      ]),
    )
    expect(fallback.className).not.toContain("text-muted-foreground")
    expect(fallback.className.split(" ")).not.toContain("bg-muted")
  })

  it("keeps the default fallback muted", () => {
    render(
      <Avatar>
        <AvatarFallback>C</AvatarFallback>
      </Avatar>,
    )
    const fallback = screen.getByText("C")
    expect(fallback.className.split(" ")).toEqual(
      expect.arrayContaining(["bg-muted", "text-muted-foreground"]),
    )
    expect(fallback.className).not.toContain("data-[tone=")
  })
})
