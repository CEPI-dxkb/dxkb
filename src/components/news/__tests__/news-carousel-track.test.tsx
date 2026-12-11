import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { valueImportsMatching } from "@/test-helpers/static-imports";

import { NewsCarouselTrack } from "../news-carousel-track";

function setScrollMetrics(
  element: HTMLElement,
  metrics: { scrollWidth: number; clientWidth: number; scrollLeft: number },
) {
  Object.defineProperty(element, "scrollWidth", {
    configurable: true,
    value: metrics.scrollWidth,
  });
  Object.defineProperty(element, "clientWidth", {
    configurable: true,
    value: metrics.clientWidth,
  });
  Object.defineProperty(element, "scrollLeft", {
    configurable: true,
    writable: true,
    value: metrics.scrollLeft,
  });
}

describe("NewsCarouselTrack", () => {
  it("exposes carousel ARIA landmarks and updates Previous/Next button state on scroll", () => {
    const { container } = render(
      <NewsCarouselTrack>
        <div data-slot="carousel-item">Slide 1</div>
        <div data-slot="carousel-item">Slide 2</div>
        <div data-slot="carousel-item">Slide 3</div>
      </NewsCarouselTrack>,
    );

    const region = screen.getByRole("region");
    expect(region).toHaveAttribute("aria-roledescription", "carousel");

    const track = container.querySelector<HTMLElement>(
      '[data-slot="carousel-content"]',
    );
    expect(track).not.toBeNull();
    if (!track) return;

    const firstSlide = track.firstElementChild as HTMLElement;
    vi.spyOn(firstSlide, "getBoundingClientRect").mockReturnValue({
      width: 300,
      height: 384,
      top: 0,
      left: 0,
      right: 300,
      bottom: 384,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const scrollByMock = vi.fn();
    track.scrollBy = scrollByMock;

    setScrollMetrics(track, { scrollWidth: 1200, clientWidth: 600, scrollLeft: 0 });
    act(() => {
      fireEvent.scroll(track);
    });

    const prevButton = screen.getByRole("button", { name: "Previous slide" });
    const nextButton = screen.getByRole("button", { name: "Next slide" });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    fireEvent.click(nextButton);
    expect(scrollByMock).toHaveBeenCalledWith({ left: 300, behavior: "smooth" });

    // Simulate scrolling to the middle: both buttons enabled.
    setScrollMetrics(track, { scrollWidth: 1200, clientWidth: 600, scrollLeft: 300 });
    act(() => {
      fireEvent.scroll(track);
    });
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeEnabled();

    fireEvent.keyDown(region, { key: "ArrowLeft" });
    expect(scrollByMock).toHaveBeenLastCalledWith({
      left: -300,
      behavior: "smooth",
    });

    fireEvent.keyDown(region, { key: "ArrowRight" });
    expect(scrollByMock).toHaveBeenLastCalledWith({
      left: 300,
      behavior: "smooth",
    });

    // Simulate reaching the right edge: next button disabled.
    setScrollMetrics(track, { scrollWidth: 1200, clientWidth: 600, scrollLeft: 600 });
    act(() => {
      fireEvent.scroll(track);
    });
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeDisabled();
  });

  it("does not import embla-carousel-react or shadcn Carousel in news carousel modules", () => {
    const newsDir = resolve(__dirname, "..");
    for (const file of ["news-carousel.tsx", "news-carousel-track.tsx"]) {
      const fullPath = resolve(newsDir, file);
      const source = readFileSync(fullPath, "utf8");
      const forbidden = /^embla-carousel(?:-react)?$|^@\/components\/ui\/carousel$/;
      expect(valueImportsMatching(source, dirname(fullPath), forbidden)).toEqual(
        [],
      );
    }
  });
});
