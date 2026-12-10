import type { Locator, Page } from "@playwright/test";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A rail tile's accessible name: its sentence-case label, plus " (N selected)"
 * on a tile with a count bubble ("Download (3 selected)"). A letter tile's
 * letter is hidden, so "Genome" names the "G" tile.
 */
export function railTileName(label: string): RegExp {
  return new RegExp(`^${escapeRegExp(label)}(?: \\([\\d,]+ selected\\))?$`);
}

/**
 * The action rail (`ActionRail`, `src/components/shared/grid/action-rail.tsx`)
 * inside a collapsible detail panel: the panel toggle on top, then the tiles
 * in their own `role=group` "Actions". Tiles are found inside that group
 * because their sentence-case names repeat elsewhere on the page: the
 * navbar's "Services", the view nav's "Genomes" and "Biosets". A tile the
 * selection blocks stays listed, `aria-disabled`, with its reason as its
 * description. `within` limits it to one region for a page with two rails.
 */
export class ActionRail {
  constructor(
    readonly page: Page,
    private readonly within?: Locator,
  ) {}

  /** The tiles' group (the panel toggle sits above it, outside the group). */
  tiles(): Locator {
    return (this.within ?? this.page).getByRole("group", {
      name: "Actions",
      exact: true,
    });
  }

  /** One tile by its label; a count suffix ("Download (2 selected)") still matches. */
  tile(label: string): Locator {
    return this.tiles().getByRole("button", { name: railTileName(label) });
  }

  downloadTile(): Locator {
    return this.tile("Download");
  }

  /**
   * The visible labels that do not fit their tile. A label span is
   * `max-w-full`, so a word wider than the tile's text area overflows it
   * (`scrollWidth > clientWidth`), and a label that wraps to too many lines
   * spills past the tile's top or bottom; a soft-hyphenated label shows "-"
   * where it may break.
   */
  async overflowingLabels(): Promise<string[]> {
    await this.page.evaluate(() => document.fonts.ready);
    return this.tiles()
      .locator('[data-slot="rail-tile-label"]')
      .evaluateAll((labels) =>
        labels
          .filter((label) => {
            const tile = label.closest("button");
            if (!tile || label.getClientRects().length === 0) return false;
            const box = label.getBoundingClientRect();
            const bounds = tile.getBoundingClientRect();
            return (
              label.scrollWidth > label.clientWidth ||
              box.left < bounds.left ||
              box.right > bounds.right ||
              box.top < bounds.top ||
              box.bottom > bounds.bottom
            );
          })
          .map((label) => label.textContent.replace(/\u00ad/g, "-")),
      );
  }
}
