import { expect, type Locator, type Page } from "@playwright/test";

import { awaitPanelLayoutCommitted } from "../a11y/settle";

/** The `ring-2` of badge.tsx's `selection-count` variant, which paints outside the bubble's box. */
const bubbleRingWidth = 2;

function withRing(box: RailBox): RailBox {
  return {
    left: box.left - bubbleRingWidth,
    right: box.right + bubbleRingWidth,
    top: box.top - bubbleRingWidth,
    bottom: box.bottom + bubbleRingWidth,
  };
}

/** A rendered element's box in viewport coordinates. */
async function boxOf(locator: Locator): Promise<RailBox> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("The element is not rendered");
  return {
    left: box.x,
    right: box.x + box.width,
    top: box.y,
    bottom: box.y + box.height,
  };
}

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

  /** The first tile in the rail, the next Tab stop after the panel toggle. */
  firstTile(): Locator {
    return this.tiles().getByRole("button").first();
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

  /** The open detail panel's body (`<aside aria-label="Details">`); absent while closed. */
  body(): Locator {
    return (this.within ?? this.page).getByRole("complementary", {
      name: "Details",
      exact: true,
    });
  }

  /** The panel toggle ("Hide details panel" / "Show details panel"). */
  toggle(): Locator {
    return (this.within ?? this.page).getByRole("button", {
      name: /^(?:Hide|Show) details panel$/,
    });
  }

  /**
   * Opens or closes the panel with its toggle (nothing to do when it already is), then waits for
   * the split's committed layout.
   */
  async setPanelOpen(open: boolean): Promise<void> {
    await awaitPanelLayoutCommitted(this.page);
    const done = (this.within ?? this.page).getByRole("button", {
      name: open ? "Hide details panel" : "Show details panel",
      exact: true,
    });
    if (!(await done.isVisible())) {
      await this.toggle().click();
      await expect(done).toBeVisible();
    }
    await awaitPanelLayoutCommitted(this.page);
  }

  /** The count bubble on a tile whose action counts the selection (the "2" on "Download (2 selected)"). */
  tileBubble(label: string): Locator {
    return this.tile(label).locator('[data-slot="rail-tile-badge"] > *');
  }

  /** A tile's count bubble with its 2 px ring, in viewport coordinates. */
  async tileBubbleBoxWithRing(label: string): Promise<RailBox> {
    return withRing(await boxOf(this.tileBubble(label)));
  }

  /** A tile's box in viewport coordinates. */
  async tileBox(label: string): Promise<RailBox> {
    return boxOf(this.tile(label));
  }

  /**
   * The open tooltip that says `text`. Found by its popup, since a blocked tile also carries its
   * reason in a screen-reader-only description; kept on the popup's `data-slot` because Base UI's
   * tooltip popup has no `role=tooltip`.
   */
  tooltip(text: string): Locator {
    return this.page
      .locator("[data-slot='tooltip-content']")
      .filter({ has: this.page.getByText(text, { exact: true }) });
  }

  /**
   * Where the tiles' group clips the tiles it scrolls: its padding box, from its client rect and
   * client size (its scrollbar is hidden, so nothing is reserved beside it).
   */
  async tilesClipBox(): Promise<RailBox> {
    return this.tiles().evaluate((group) => {
      const rect = group.getBoundingClientRect();
      const left = rect.left + group.clientLeft;
      const top = rect.top + group.clientTop;
      return {
        left,
        right: left + group.clientWidth,
        top,
        bottom: top + group.clientHeight,
      };
    });
  }

  /** The tiles' group's vertical scroll position and extent. */
  async tilesScroll(): Promise<{
    scrollTop: number;
    scrollHeight: number;
    clientHeight: number;
  }> {
    return this.tiles().evaluate((group) => ({
      scrollTop: group.scrollTop,
      scrollHeight: group.scrollHeight,
      clientHeight: group.clientHeight,
    }));
  }

  /** Scrolls the tiles' group to its end. */
  async scrollTilesToEnd(): Promise<void> {
    await this.tiles().evaluate((group) => {
      group.scrollTop = group.scrollHeight;
    });
  }

  /**
   * How far the tiles' group and the whole rail around it (the toggle and the group) overflow
   * sideways (`scrollWidth - clientWidth`): 0 or less when nothing scrolls sideways.
   */
  async sidewaysOverflow(): Promise<{ group: number; rail: number }> {
    return this.tiles().evaluate((group) => {
      const rail = group.closest('[data-slot="action-rail"]');
      if (!rail) throw new Error("The Actions group is not in a rail");
      return {
        group: group.scrollWidth - group.clientWidth,
        rail: rail.scrollWidth - rail.clientWidth,
      };
    });
  }

  /**
   * Where the rail sits in its card, measured against the card's content
   * box (the card minus its borders, which is what clips the rail) and not
   * the rail element. Left/right/top/bottom are viewport coordinates; the
   * bubble is the first count bubble anywhere in the tiles' group (null when there is none),
   * with its 2 px ring added, since the ring paints outside the box.
   */
  async geometryInCard(): Promise<RailGeometry> {
    await this.page.evaluate(() => document.fonts.ready);
    const geometry = await this.toggle().evaluate((toggle) => {
      const card = toggle.closest('[data-slot="action-panel-card"]');
      if (!card) throw new Error("The rail is not inside an action panel card");
      const box = (el: Element) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return { left, right, top, bottom };
      };
      const cardBox = card.getBoundingClientRect();
      const content = {
        left: cardBox.left + card.clientLeft,
        top: cardBox.top + card.clientTop,
        right: cardBox.left + card.clientLeft + card.clientWidth,
        bottom: cardBox.top + card.clientTop + card.clientHeight,
      };
      const group = card.querySelector('[role="group"][aria-label="Actions"]');
      const tile = group?.querySelector("button");
      if (!tile) throw new Error("The rail has no tile");
      const badge = group?.querySelector('[data-slot="rail-tile-badge"]');
      const bubble = badge?.firstElementChild
        ? box(badge.firstElementChild)
        : null;
      return { content, tile: box(tile), toggle: box(toggle), bubble };
    });
    return {
      content: geometry.content,
      tile: geometry.tile,
      toggle: geometry.toggle,
      bubbleWithRing: geometry.bubble && withRing(geometry.bubble),
    };
  }
}

export interface RailBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface RailGeometry {
  content: RailBox;
  tile: RailBox;
  toggle: RailBox;
  bubbleWithRing: RailBox | null;
}
