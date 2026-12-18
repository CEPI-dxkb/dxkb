import { cleanup, render, screen } from "@testing-library/react";

import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";

function triggerClasses(variant: "default" | "inverse") {
  render(
    <NavigationMenu>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger variant={variant}>Services</NavigationMenuTrigger>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>,
  );
  return screen.getByRole("button", { name: "Services" }).className.split(/\s+/);
}

describe("NavigationMenuTrigger", () => {
  it("paints the inverse trigger's hover, focus and open states with black overlays, never muted", () => {
    const classes = triggerClasses("inverse");
    expect(classes).toEqual(
      expect.arrayContaining([
        "bg-primary",
        "hover:bg-black/30",
        "focus:bg-black/30",
        "data-popup-open:bg-black/40",
        "data-popup-open:hover:bg-black/40",
      ]),
    );
    expect(classes.filter((name) => name.includes("bg-muted"))).toEqual([]);
    expect(classes.filter((name) => name.includes("bg-background"))).toEqual([]);
  });

  it("keeps the muted states on the default trigger", () => {
    const classes = triggerClasses("default");
    expect(classes).toEqual(
      expect.arrayContaining([
        "bg-background",
        "hover:bg-muted",
        "focus:bg-muted",
        "data-popup-open:bg-muted/50",
        "data-popup-open:hover:bg-muted",
      ]),
    );
  });

  it("uses no data-open: class, which Base UI never sets on a trigger", () => {
    for (const variant of ["default", "inverse"] as const) {
      expect(
        triggerClasses(variant).filter((name) => name.startsWith("data-open:")),
      ).toEqual([]);
      cleanup();
    }
  });
});
