import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NewsCardImage } from "../news-card-image";

// The global `next/image` mock spreads every prop onto an <img>, so `fill` and
// `preload` would reach the DOM as unknown attributes and make React warn.
// This one turns them into data attributes and passes the rest through, so
// `onError` still fires from `fireEvent.error`.
vi.mock("next/image", async () => {
  const { createElement } = await import("react");
  return {
    default: ({
      src,
      alt,
      fill,
      preload,
      ...rest
    }: Record<string, unknown>) =>
      createElement("img", {
        src,
        alt,
        "data-fill": String(fill),
        "data-preload": String(preload),
        ...rest,
      }),
  };
});

const fallbackSrc = "/images/websites/cepi.png";
const cepiImage =
  "https://static.cepi.net/images/800x600/2026-12/Health%20worker.jpg";
const otherImage =
  "https://static.cepi.net/images/800x600/2026-11/Lab%20team.jpg";

// The image has alt="", so its role is "presentation" and `getByRole("img")`
// cannot find it.
const findImage = (container: HTMLElement): HTMLImageElement => {
  const image = container.querySelector("img");
  if (!image) throw new Error("NewsCardImage rendered no <img>");
  return image;
};

describe("NewsCardImage", () => {
  afterEach(() => {
    // React reports a bad prop or a state update during render through
    // console.error, which vitest.setup.ts silences with a spy.
    expect(console.error).not.toHaveBeenCalled();
  });

  it("renders the given src as a filled image", () => {
    const { container } = render(<NewsCardImage src={cepiImage} alt="" />);

    const image = findImage(container);
    expect(image).toHaveAttribute("src", cepiImage);
    expect(image).toHaveAttribute("data-fill", "true");
    expect(image).toHaveAttribute("data-preload", "false");
  });

  it("passes priority to next/image as preload", () => {
    const { container } = render(
      <NewsCardImage src={cepiImage} alt="" priority />,
    );

    expect(findImage(container)).toHaveAttribute("data-preload", "true");
  });

  it("switches to the CEPI logo after the image fails to load", () => {
    const { container } = render(<NewsCardImage src={cepiImage} alt="" />);

    fireEvent.error(findImage(container));

    expect(findImage(container)).toHaveAttribute("src", fallbackSrc);
  });

  it("renders the logo straight away for an empty src", () => {
    const { container } = render(<NewsCardImage src="" alt="" />);

    expect(findImage(container)).toHaveAttribute("src", fallbackSrc);
  });

  it("shows a new src again after an earlier one failed", () => {
    const { container, rerender } = render(
      <NewsCardImage src={cepiImage} alt="" />,
    );
    fireEvent.error(findImage(container));
    expect(findImage(container)).toHaveAttribute("src", fallbackSrc);

    rerender(<NewsCardImage src={otherImage} alt="" />);

    expect(findImage(container)).toHaveAttribute("src", otherImage);
  });

  it("stays on the logo when the logo itself fails to load", () => {
    const { container } = render(<NewsCardImage src={cepiImage} alt="" />);
    fireEvent.error(findImage(container));

    fireEvent.error(findImage(container));
    fireEvent.error(findImage(container));

    expect(findImage(container)).toHaveAttribute("src", fallbackSrc);
  });
});
