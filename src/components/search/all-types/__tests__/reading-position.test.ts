import {
  jumpTo,
  readingLine,
  readPosition,
  sectionAnchorId,
  sectionFlashMs,
  trackReading,
  visibleFill,
  type Jump,
} from "../reading-position";

const scrollMocks = new WeakMap<HTMLElement, ReturnType<typeof vi.fn>>();

/** The `scrollTo` mock of a `scroller()`. */
function scrolls(container: HTMLElement) {
  const mock = scrollMocks.get(container);
  if (!mock) throw new Error("Not a test scroller");
  return mock;
}

/** A scroller jsdom can measure: fixed heights and a settable scrollTop. */
function scroller({
  clientHeight = 800,
  scrollHeight = 4000,
  scrollTop = 0,
} = {}): HTMLElement {
  const element = document.createElement("div");
  let top = scrollTop;
  Object.defineProperties(element, {
    clientHeight: { configurable: true, value: clientHeight },
    scrollHeight: { configurable: true, value: scrollHeight },
    scrollTop: {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    },
  });
  element.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
  const scrollTo = vi.fn();
  element.scrollTo = scrollTo;
  scrollMocks.set(element, scrollTo);
  document.body.append(element);
  return element;
}

/** Cards at fixed page offsets, laid out as the scroller moves. */
function cards(container: HTMLElement, tops: Record<string, number>) {
  for (const [id, top] of Object.entries(tops)) {
    const card = document.createElement("section");
    card.id = sectionAnchorId(id);
    card.getBoundingClientRect = () =>
      ({ top: top - container.scrollTop }) as DOMRect;
    container.append(card);
  }
}

describe("readingLine", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("reads a quarter of the way down the screen, below any pinned bar", () => {
    // 12px flow gap + a quarter of 800px.
    expect(readingLine(scroller(), 0)).toBe(212);
    // A 76px phone bar hides that much: 76 + 12 + 724 / 4.
    expect(readingLine(scroller(), 76)).toBe(269);
  });

  it("stops 240px down on a tall screen", () => {
    expect(readingLine(scroller({ clientHeight: 1600, scrollHeight: 9000 }), 0)).toBe(252);
  });

  it("slides to the bottom edge over the last screen of scrolling", () => {
    const max = 4000 - 800;
    expect(readingLine(scroller({ scrollTop: max - 800 }), 0)).toBe(212);
    expect(readingLine(scroller({ scrollTop: max - 400 }), 0)).toBe(506);
    expect(readingLine(scroller({ scrollTop: max }), 0)).toBe(800);
  });
});

describe("readPosition", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  const stops = [
    { id: "taxonomy", position: 0 },
    { id: "genome", position: 1 },
    { id: "experiment", position: 9 },
  ];

  it("has nothing to read without cards", () => {
    expect(readPosition(scroller(), [], 0)).toEqual({ id: undefined, units: 0 });
  });

  it("holds the first card until the reading line reaches it", () => {
    const container = scroller();
    cards(container, { taxonomy: 400, genome: 1000, experiment: 2000 });

    expect(readPosition(container, stops, 0)).toEqual({
      id: "taxonomy",
      units: 0,
    });
  });

  it("fills in proportion through a card, by rail position", () => {
    const container = scroller({ scrollTop: 1288 });
    cards(container, { taxonomy: 400, genome: 1000, experiment: 2000 });

    // Line at 1288 + 212 = 1500: halfway from Genomes (1) to Experiments (9).
    expect(readPosition(container, stops, 0)).toEqual({
      id: "genome",
      units: 5,
    });
  });

  it("rests on the last card once the line passes it", () => {
    const container = scroller({ scrollTop: 3200 });
    cards(container, { taxonomy: 400, genome: 1000, experiment: 2000 });

    expect(readPosition(container, stops, 0)).toEqual({
      id: "experiment",
      units: 9,
    });
  });
});

describe("visibleFill", () => {
  it("rests on a node and runs only through the gaps between circles", () => {
    expect(visibleFill(2, 0.25)).toBe(2);
    // Just leaving node 2 starts at its edge, a quarter of a step on.
    expect(visibleFill(2.001, 0.25)).toBeCloseTo(2.25, 2);
    expect(visibleFill(2.5, 0.25)).toBe(2.5);
    expect(visibleFill(2.999, 0.25)).toBeCloseTo(2.75, 2);
  });
});

describe("jumpTo", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    Reflect.deleteProperty(window, "matchMedia");
  });

  function stubMotion(reduce: boolean) {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: reduce }),
    });
  }

  it("scrolls a card to a flow gap below the bar, flashing it", () => {
    vi.useFakeTimers();
    stubMotion(false);
    const container = scroller();
    cards(container, { genome: 1000 });
    const jumpRef: { current: Jump | null } = { current: null };

    jumpTo(container, jumpRef, { id: "genome", position: 1, inset: 76 });

    expect(scrolls(container)).toHaveBeenCalledWith({
      top: 912,
      behavior: "smooth",
    });
    expect(jumpRef.current).toEqual({
      id: "genome",
      top: 912,
      distance: 912,
      position: 1,
      down: true,
    });
    const card = document.getElementById(sectionAnchorId("genome"));
    expect(card).toHaveAttribute("data-flash");
    vi.advanceTimersByTime(sectionFlashMs);
    expect(card).not.toHaveAttribute("data-flash");
  });

  it("stops at the end of the page for a card near the bottom", () => {
    stubMotion(true);
    const container = scroller();
    cards(container, { experiment: 3900 });
    const jumpRef: { current: Jump | null } = { current: null };

    jumpTo(container, jumpRef, { id: "experiment", position: 9, inset: 0 });

    expect(scrolls(container)).toHaveBeenCalledWith({
      top: 3200,
      behavior: "auto",
    });
  });

  it("ignores a card that is not on the page", () => {
    const container = scroller();
    const jumpRef: { current: Jump | null } = { current: null };

    jumpTo(container, jumpRef, { id: "genome", position: 1, inset: 0 });

    expect(scrolls(container)).not.toHaveBeenCalled();
    expect(jumpRef.current).toBeNull();
  });
});

describe("trackReading", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  const stops = [
    { id: "taxonomy", position: 0 },
    { id: "genome", position: 1 },
    { id: "experiment", position: 9 },
  ];

  function track(jump: Jump | null = null) {
    const container = scroller();
    cards(container, { taxonomy: 300, genome: 1000, experiment: 2000 });
    const jumpRef: { current: Jump | null } = { current: jump };
    const onActive = vi.fn();
    const stop = trackReading(container, {
      sections: stops,
      span: 9,
      inset: () => 0,
      jumpRef,
      onActive,
    });
    return { container, jumpRef, onActive, stop };
  }

  async function scrollTo(container: HTMLElement, top: number) {
    container.scrollTop = top;
    container.dispatchEvent(new Event("scroll"));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }

  it("writes the fill and reports the card being read as the page scrolls", async () => {
    const { container, onActive, stop } = track();
    expect(onActive).toHaveBeenLastCalledWith("taxonomy");
    expect(container.style.getPropertyValue("--progress")).toBe("0");
    expect(container).not.toHaveAttribute("data-scrolled");

    await scrollTo(container, 1288);

    expect(onActive).toHaveBeenLastCalledWith("genome");
    expect(Number(container.style.getPropertyValue("--progress"))).toBeGreaterThan(
      1 / 9,
    );
    expect(container).toHaveAttribute("data-scrolled");
    stop();
  });

  it("holds a jump's card while the smooth scroll closes in, and lets go when the user scrolls away", async () => {
    const jump: Jump = {
      id: "experiment",
      top: 1988,
      distance: 1988,
      position: 9,
      down: true,
    };
    const { container, jumpRef, onActive, stop } = track(jump);
    expect(onActive).toHaveBeenLastCalledWith("experiment");

    // On the way down the line passes Genomes, but the jump keeps Experiments.
    await scrollTo(container, 1000);
    expect(onActive).toHaveBeenLastCalledWith("experiment");
    expect(jumpRef.current).not.toBeNull();

    // Moving away from the target is the user, not the smooth scroll.
    await scrollTo(container, 900);
    expect(jumpRef.current).toBeNull();
    expect(onActive).toHaveBeenLastCalledWith("genome");
    stop();
  });

  it("rests the fill on a jump's card when the page is already at its offset", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({ matches: false }),
    });
    const { container, jumpRef, stop } = track();
    // Where a jump to Genomes lands: 12px above its card.
    await scrollTo(container, 988);
    expect(container.style.getPropertyValue("--progress")).not.toBe(
      String(1 / 9),
    );

    jumpTo(container, jumpRef, { id: "genome", position: 1, inset: 0 });
    await new Promise((resolve) => requestAnimationFrame(resolve));

    // The page cannot move, so no scroll event comes; the fill rests anyway.
    expect(container.style.getPropertyValue("--progress")).toBe(
      String(1 / 9),
    );
    stop();
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("lets go of a jump on the wheel", async () => {
    const jump: Jump = {
      id: "experiment",
      top: 1988,
      distance: 1988,
      position: 9,
      down: true,
    };
    const { container, jumpRef, onActive, stop } = track(jump);

    container.dispatchEvent(new Event("wheel"));
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(jumpRef.current).toBeNull();
    expect(onActive).toHaveBeenLastCalledWith("taxonomy");
    stop();
  });
});
