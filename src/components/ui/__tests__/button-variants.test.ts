import { buttonVariants } from "@/components/ui/button-variants";

/** The variant's resting classes for dark themes, by property (`dark:hover:*` and other states left out). */
function restingDarkClasses(variant: "field" | "field-active") {
  const dark = buttonVariants({ variant })
    .split(/\s+/)
    .filter((name) => /^dark:(?:border|bg|text)-/.test(name));
  const byProperty = (property: string) => dark.filter((name) => name.startsWith(`dark:${property}-`));
  return { border: byProperty("border"), background: byProperty("bg"), text: byProperty("text") };
}

describe("buttonVariants field / field-active", () => {
  // A lit chip (the Influenza Search data and virus types, the Jobs date filter's
  // active state) must look lit in a dark theme too, not only through aria-pressed.
  it("keeps the active field's border, fill and text apart from the plain field's in dark themes", () => {
    const plain = restingDarkClasses("field");
    const active = restingDarkClasses("field-active");

    expect(active.border).toHaveLength(1);
    expect(active.border).not.toEqual(plain.border);
    expect(active.background).toHaveLength(1);
    expect(active.background).not.toEqual(plain.background);
    expect(active.text).toHaveLength(1);
    // The plain field's text is the foreground, set or inherited.
    expect(active.text).not.toEqual(["dark:text-foreground"]);
    expect(active.text).not.toEqual(plain.text);
  });

  it("hovers an active field to the foreground, never translucent link text", () => {
    const classes = buttonVariants({ variant: "field-active" }).split(/\s+/);

    expect(classes).toContain("dark:hover:text-foreground");
    expect(classes.filter((name) => /^dark:hover:text-link\//.test(name))).toEqual([]);
  });
});

describe("buttonVariants shortcut size", () => {
  // Influenza Search's Presets pills sit on the card's title line, above the
  // `sm` choice chips: the same height and text, a round shape to tell them apart.
  it("is a round pill of sm's height and text size", () => {
    const chip = buttonVariants({ size: "shortcut" }).split(/\s+/);
    const small = buttonVariants({ size: "sm" }).split(/\s+/);

    expect(chip).toContain("rounded-full");
    expect(small).not.toContain("rounded-full");
    for (const shared of ["h-7", "text-[0.8rem]"]) {
      expect(chip).toContain(shared);
      expect(small).toContain(shared);
    }
  });
});

describe("buttonVariants outline-foreground", () => {
  // A destructive `Alert` makes an `outline` button's inherited text red (2.25:1 on
  // its own fill in bvbrc-dark); this variant is `outline` with the page's text color.
  it("is outline plus the foreground text color, which outline leaves to its surroundings", () => {
    const outline = buttonVariants({ variant: "outline" }).split(/\s+/);
    const keeping = buttonVariants({ variant: "outline-foreground" }).split(/\s+/);

    expect(outline).not.toContain("text-foreground");
    expect(keeping).toContain("text-foreground");
    for (const name of outline) expect(keeping, `outline's ${name}`).toContain(name);
  });
});
