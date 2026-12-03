import { fireEvent, render, screen, within } from "@testing-library/react";
import { foldGutter } from "@codemirror/language";
import {
  codeMirrorLineNumbers,
  codeMirrorText,
  codeMirrorView,
  findCodeMirrorText,
} from "@/test-helpers/codemirror-text";
import { CodeMirrorText } from "../codemirror-text";
import { loadTextRuntime } from "../codemirror-loader";
import { outputStructure } from "../codemirror-output";

// CodeMirror loads once per module, so the load runs here, in a file of its own: a failure in this journey leaves the
// loader failed or loading for every test after it, and must not take the editor tests of codemirror-text.test.tsx
// down with it.
vi.mock("../codemirror-loader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../codemirror-loader")>();
  return { ...actual, loadTextRuntime: vi.fn(actual.loadTextRuntime) };
});
vi.mock("../codemirror-output", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../codemirror-output")>();
  return { ...actual, outputStructure: vi.fn(actual.outputStructure) };
});
// CodeMirror's own runtime is built once its modules have imported: a throw while building it (from `foldGutter`)
// rejects the runtime's load from inside, as a failed import of one of them would.
vi.mock("@codemirror/language", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@codemirror/language")>();
  return { ...actual, foldGutter: vi.fn(actual.foldGutter) };
});

const name = "Standard output log";

function ui(text: string, wrap: boolean, firstLine: number) {
  return (
    <div className="flex h-96 flex-col">
      <CodeMirrorText
        text={text}
        label="Standard output"
        wrap={wrap}
        firstLine={firstLine}
      />
    </div>
  );
}

describe("CodeMirrorText while CodeMirror loads", () => {
  it("shows a skeleton, the real message with a Retry if the load fails, the skeleton again on Retry, and mounts the editor with the props of the moment", async () => {
    // The first load fails where a dropped connection would: every chunk, CodeMirror's own runtime and the output
    // structure. Neither failure may stick, or the Retry below loads nothing.
    const dropped = () => {
      throw new Error("Failed to fetch dynamically imported module");
    };
    vi.mocked(foldGutter).mockImplementationOnce(dropped);
    vi.mocked(outputStructure).mockImplementationOnce(dropped);
    const { rerender } = render(ui("hello\n", false, 1));

    const region = screen.getByRole("region", { name });
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(region.querySelector('[data-slot="skeleton"]')).not.toBeNull();

    const alert = await within(region).findByRole("alert");
    expect(alert).toHaveTextContent("Could not load the text viewer");
    expect(alert).toHaveTextContent(
      "Failed to fetch dynamically imported module",
    );
    expect(region).not.toHaveAttribute("aria-busy");
    expect(region.querySelector('[data-slot="skeleton"]')).toBeNull();

    // Hold the second load, to see the page while it runs.
    const actual = await vi.importActual<typeof import("../codemirror-loader")>(
      "../codemirror-loader",
    );
    const held = Promise.withResolvers<undefined>();
    vi.mocked(loadTextRuntime).mockImplementationOnce(async () => {
      await held.promise;
      await actual.loadTextRuntime();
    });
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(region).toHaveAttribute("aria-busy", "true");
    expect(region.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    expect(within(region).queryByRole("alert")).toBeNull();

    // The props change before the editor exists: it mounts with the latest, not the ones it first rendered with.
    rerender(ui("hello\nworld\n", true, 41));
    held.resolve(undefined);

    const loaded = await findCodeMirrorText(name);
    expect(codeMirrorText(loaded)).toBe("hello\nworld\n");
    expect(codeMirrorLineNumbers(loaded)).toEqual(["41", "42", "43"]);
    expect(codeMirrorView(loaded).contentDOM).toHaveClass("cm-lineWrapping");
    expect(loaded).not.toHaveAttribute("aria-busy");
    expect(within(loaded).queryByRole("alert")).toBeNull();
    expect(loaded.querySelector('[data-slot="skeleton"]')).toBeNull();
  });
});
