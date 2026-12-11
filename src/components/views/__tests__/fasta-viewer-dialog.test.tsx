import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { fastaFileName, type FastaSequenceType } from "@/lib/data-api/fasta";
import { fastaPreviewMaxChars } from "@/lib/fasta-text";
import { downloadBlob } from "@/lib/utils";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { fastaUnavailableMessage } from "@/lib/data-api/fasta-messages";
import {
  FastaViewerDialog,
  type FastaViewerDialogProps,
} from "../fasta-viewer-dialog";

vi.mock("@/lib/clipboard", () => ({ copyText: vi.fn() }));
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  downloadBlob: vi.fn(),
}));

const fastaRoute = "*/api/data/genome_feature/fasta";

const dnaText = ">feature.1\nACGTACGT\n>feature.2\nGGCC\n";
const proteinText = ">feature.1\nMKTAYIAK\n";

function fastaResponse(body: string) {
  return new Response(body, { headers: { "Content-Type": "text/x-fasta" } });
}

/** Serves one body for every type, or one per type; the mock counts the requests and records each body's type. */
function serveFasta(body: string | Record<FastaSequenceType, string>) {
  const requestedTypes: FastaSequenceType[] = [];
  const handler = vi.fn(async ({ request }: { request: Request }) => {
    const sent = (await request.json()) as { type: FastaSequenceType };
    requestedTypes.push(sent.type);
    return fastaResponse(typeof body === "string" ? body : body[sent.type]);
  });
  server.use(http.post(fastaRoute, handler));
  return { handler, requestedTypes };
}

function serveFailure(message: string) {
  const handler = vi.fn(() =>
    HttpResponse.json({ error: message, code: "service_unavailable" }, { status: 500 }),
  );
  server.use(http.post(fastaRoute, handler));
  return handler;
}

/** A request the test answers when it chooses to, so loading states stay observable. */
function gate() {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

function dialogProps(
  overrides: Partial<FastaViewerDialogProps> = {},
): FastaViewerDialogProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    resource: "genome_feature",
    ids: ["PATRIC.1"],
    types: ["dna"],
    title: "FASTA",
    fileNameBase: "my feature",
    ...overrides,
  };
}

function renderDialog(overrides: Partial<FastaViewerDialogProps> = {}) {
  const props = dialogProps(overrides);
  const view = render(<FastaViewerDialog {...props} />, {
    wrapper: createQueryClientWrapper(),
  });
  return { ...view, props };
}

function findSequence(name = "DNA FASTA sequence") {
  return screen.findByRole("region", { name });
}

/** jsdom runs no animations, so Base UI would unmount at once; a running exit animation holds a closing dialog in the document, as a browser does while it fades out. */
function holdExitAnimation() {
  const exitAnimation = {
    finished: new Promise<never>(() => undefined),
    playState: "running",
    pending: false,
    effect: { getTiming: () => ({ duration: 150, iterations: 1 }) },
  };
  Object.defineProperty(HTMLElement.prototype, "getAnimations", {
    configurable: true,
    value: () => [exitAnimation],
  });
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
  });
}

beforeEach(() => {
  vi.mocked(copyText).mockClear();
  vi.mocked(downloadBlob).mockClear();
});

describe("FastaViewerDialog", () => {
  describe("when closed", () => {
    it("shows no dialog and sends no request", async () => {
      const { handler } = serveFasta(dnaText);

      renderDialog({ open: false });

      await settleBackgroundWork();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(handler).not.toHaveBeenCalled();
    });

    it("asks for the FASTA once it opens", async () => {
      const { handler } = serveFasta(dnaText);
      const props = dialogProps({ open: false });
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await settleBackgroundWork();
      expect(handler).not.toHaveBeenCalled();

      rerender(<FastaViewerDialog {...props} open />);

      await findSequence();
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe("while loading", () => {
    it("shows a busy placeholder under a title and a Close button that are already there", async () => {
      const pending = gate();
      server.use(
        http.post(fastaRoute, async () => {
          await pending.opened;
          return fastaResponse(dnaText);
        }),
      );

      renderDialog({ title: "Gene dnaA" });

      const dialog = await screen.findByRole("dialog", { name: "Gene dnaA" });
      expect(within(dialog).getByRole("status")).toHaveAttribute(
        "aria-busy",
        "true",
      );
      expect(
        within(dialog).getByRole("button", { name: "Close" }),
      ).toBeEnabled();
      expect(within(dialog).getByRole("button", { name: "Copy" })).toBeDisabled();
      expect(
        within(dialog).getByRole("button", { name: "Download" }),
      ).toBeDisabled();
      expect(
        within(dialog).queryByRole("region", { name: "DNA FASTA sequence" }),
      ).not.toBeInTheDocument();

      pending.open();
      await findSequence();
      expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();
    });
  });

  describe("on success", () => {
    it("shows the sequence in a named, focusable region and counts what it holds", async () => {
      serveFasta(dnaText);

      renderDialog({ title: "Gene dnaA" });

      const region = await findSequence();
      expect(region.tagName).toBe("PRE");
      expect(region).toHaveAttribute("tabindex", "0");
      expect(region.textContent).toBe(dnaText);
      expect(screen.getByRole("dialog", { name: "Gene dnaA" })).toHaveAccessibleDescription(
        "2 records · 12 residues",
      );
      expect(screen.queryByText(/skipped/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Showing the first/)).not.toBeInTheDocument();
    });

    it("counts a single record and residue in the singular", async () => {
      serveFasta(">a\nA\n");

      renderDialog();

      await findSequence();
      expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
        "1 record · 1 residue",
      );
    });

    it("separates thousands in the counts", async () => {
      serveFasta(`>a\n${"A".repeat(12_345)}\n`);

      renderDialog();

      await findSequence();
      expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
        "1 record · 12,345 residues",
      );
    });

    it("says how many features had no sequence of the type, and shows only what has one", async () => {
      serveFasta(">a\nMKTA\n>b\n>c\n");

      renderDialog({ types: ["protein"] });

      const region = await findSequence("Protein FASTA sequence");
      expect(region.textContent).toBe(">a\nMKTA\n");
      expect(
        screen.getByText(
          "2 features without a protein sequence were skipped.",
        ),
      ).toBeInTheDocument();
    });

    it("names DNA when a DNA record came back without a sequence", async () => {
      serveFasta(">a\nACGT\n>b\n");

      renderDialog({ types: ["dna"] });

      await findSequence();
      expect(
        screen.getByText("1 feature without a DNA sequence was skipped."),
      ).toBeInTheDocument();
    });

    it("says so in the singular for one skipped feature", async () => {
      serveFasta(">a\nMKTA\n>b\n");

      renderDialog({ types: ["protein"] });

      await findSequence("Protein FASTA sequence");
      expect(
        screen.getByText("1 feature without a protein sequence was skipped."),
      ).toBeInTheDocument();
    });

    it("shows a long text up to the preview cap and says the rest is in Copy and Download", async () => {
      const first = `>r1\n${"A".repeat(600_000)}\n`;
      const second = `>r2\n${"C".repeat(600_000)}\n`;
      const third = `>r3\n${"G".repeat(10)}\n`;
      serveFasta(first + second + third);

      renderDialog();

      const region = await findSequence();
      // The cut lands on the record boundary at or before the cap, so only the first record fits.
      expect(region.textContent).toBe(first);
      expect(region.textContent.length).toBeLessThanOrEqual(
        fastaPreviewMaxChars,
      );
      expect(
        screen.getByText(
          "Showing the first 1 of 3 records. Copy and Download include all of them.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
        "3 records · 1,200,010 residues",
      );
    });

    it("formats the counts of the truncation line", async () => {
      const records = Array.from(
        { length: 1_500 },
        (_, index) => `>r${String(index)}\n${"A".repeat(1_000)}\n`,
      );
      serveFasta(records.join(""));

      renderDialog();

      const region = await findSequence();
      const shown = region.textContent.split(">").length - 1;
      expect(shown).toBeGreaterThan(900);
      expect(shown).toBeLessThan(1_500);
      expect(
        screen.getByText(
          `Showing the first ${shown.toLocaleString("en-US")} of 1,500 records. Copy and Download include all of them.`,
        ),
      ).toBeInTheDocument();
    });

    it("shows residues and says the record is cut short when one unwrapped sequence line exceeds the cap", async () => {
      serveFasta(`>r1\n${"A".repeat(1_500_000)}\n`);

      renderDialog();

      const region = await findSequence();
      expect(region.textContent).toBe(
        `>r1\n${"A".repeat(fastaPreviewMaxChars - 4)}`,
      );
      expect(
        screen.getByText(
          "Showing the first 1 of 1 records, the last one cut short. Copy and Download include all of them.",
        ),
      ).toBeInTheDocument();
    });
  });

  describe("Copy", () => {
    it("copies the whole text, not the preview", async () => {
      const user = userEvent.setup();
      const text = `>r1\n${"A".repeat(600_000)}\n>r2\n${"C".repeat(600_000)}\n`;
      expect(text.length).toBeGreaterThan(1_000_000);
      serveFasta(text);
      renderDialog();
      await findSequence();

      await user.click(screen.getByRole("button", { name: "Copy" }));

      expect(copyText).toHaveBeenCalledTimes(1);
      const [label, copied] = vi.mocked(copyText).mock.calls[0];
      expect(label).toBe("FASTA");
      expect(copied === text).toBe(true);
    });
  });

  describe("Download", () => {
    it("saves the whole text as a FASTA file named for the base and the type, without asking again", async () => {
      const user = userEvent.setup();
      const text = `>r1\n${"A".repeat(600_000)}\n>r2\n${"C".repeat(600_000)}\n`;
      const { handler } = serveFasta(text);
      renderDialog({ fileNameBase: "my feature" });
      await findSequence();

      await user.click(screen.getByRole("button", { name: "Download" }));

      expect(downloadBlob).toHaveBeenCalledTimes(1);
      const [blob, filename] = vi.mocked(downloadBlob).mock.calls[0];
      expect(filename).toBe(fastaFileName("my feature", "dna"));
      expect(blob.type).toBe("text/x-fasta");
      expect(blob.size).toBe(text.length);
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe("on failure", () => {
    it("shows the server's own message with a Retry, and nothing to copy or download", async () => {
      serveFailure("The data service is temporarily unavailable. Please try again.");

      renderDialog();

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent(
        "The data service is temporarily unavailable. Please try again.",
      );
      expect(within(alert).getByRole("button", { name: "Retry" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("says an empty result has no sequence of the type", async () => {
      serveFasta(">a\n>b\n");

      renderDialog({ types: ["protein"] });

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "No protein sequence is available for the requested records.",
      );
    });

    it("keeps the alert, with a busy Retry, while Retry asks again, then shows the sequence", async () => {
      const user = userEvent.setup();
      const second = gate();
      let calls = 0;
      const handler = vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            { error: "Upstream is down.", code: "service_unavailable" },
            { status: 500 },
          );
        }
        await second.opened;
        return fastaResponse(dnaText);
      });
      server.use(http.post(fastaRoute, handler));
      renderDialog();
      const alert = await screen.findByRole("alert");

      await user.click(within(alert).getByRole("button", { name: "Retry" }));

      await waitFor(() => {
        expect(handler).toHaveBeenCalledTimes(2);
      });
      expect(screen.getByRole("alert")).toHaveTextContent("Upstream is down.");
      expect(screen.getByRole("button", { name: "Retrying…" })).toBeDisabled();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      second.open();
      const region = await findSequence();
      expect(region.textContent).toBe(dnaText);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Copy" })).toBeEnabled();
    });
  });

  describe("type switch", () => {
    it("shows no switch for one type", async () => {
      serveFasta(dnaText);

      renderDialog({ types: ["dna"] });

      await findSequence();
      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    });

    it("opens on the first type unless told another", async () => {
      const { requestedTypes } = serveFasta({ dna: dnaText, protein: proteinText });

      renderDialog({ types: ["dna", "protein"] });

      await findSequence();
      expect(screen.getByRole("tab", { name: "DNA" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(screen.getByRole("tab", { name: "Protein" })).toHaveAttribute(
        "aria-selected",
        "false",
      );
      expect(requestedTypes).toEqual(["dna"]);
    });

    it("opens on the default type", async () => {
      const { requestedTypes } = serveFasta({ dna: dnaText, protein: proteinText });

      renderDialog({ types: ["dna", "protein"], defaultType: "protein" });

      const region = await findSequence("Protein FASTA sequence");
      expect(region.textContent).toBe(proteinText);
      expect(screen.getByRole("tab", { name: "Protein" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(requestedTypes).toEqual(["protein"]);
    });

    it("asks again for the other type, keeps the dialog open, and points Copy and Download at the type on show", async () => {
      const user = userEvent.setup();
      const { handler, requestedTypes } = serveFasta({
        dna: dnaText,
        protein: proteinText,
      });
      const { props } = renderDialog({ types: ["dna", "protein"] });
      await findSequence();

      await user.click(screen.getByRole("tab", { name: "Protein" }));

      const region = await findSequence("Protein FASTA sequence");
      expect(region.textContent).toBe(proteinText);
      expect(requestedTypes).toEqual(["dna", "protein"]);
      expect(handler).toHaveBeenCalledTimes(2);
      expect(props.onOpenChange).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "DNA FASTA sequence" }),
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Copy" }));
      expect(copyText).toHaveBeenLastCalledWith("FASTA", proteinText);

      await user.click(screen.getByRole("button", { name: "Download" }));
      expect(vi.mocked(downloadBlob).mock.lastCall?.[1]).toBe(
        fastaFileName("my feature", "protein"),
      );
    });

    it("does not offer the old type's text while the new type loads", async () => {
      const user = userEvent.setup();
      const protein = gate();
      server.use(
        http.post(fastaRoute, async ({ request }) => {
          const sent = (await request.json()) as { type: FastaSequenceType };
          if (sent.type === "protein") await protein.opened;
          return fastaResponse(sent.type === "dna" ? dnaText : proteinText);
        }),
      );
      renderDialog({ types: ["dna", "protein"] });
      await findSequence();

      await user.click(screen.getByRole("tab", { name: "Protein" }));

      expect(await screen.findByRole("status")).toHaveAttribute(
        "aria-busy",
        "true",
      );
      expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();

      protein.open();
      await findSequence("Protein FASTA sequence");
    });
  });

  describe("ids per type", () => {
    /** Records each request's type and ids. */
    function serveBodies() {
      const bodies: { type: FastaSequenceType; ids: string[] }[] = [];
      server.use(
        http.post(fastaRoute, async ({ request }) => {
          const sent = (await request.json()) as {
            type: FastaSequenceType;
            ids: string[];
          };
          bodies.push(sent);
          return fastaResponse(sent.type === "dna" ? dnaText : proteinText);
        }),
      );
      return bodies;
    }

    it("asks for each type with that type's ids", async () => {
      const user = userEvent.setup();
      const bodies = serveBodies();
      renderDialog({
        ids: { dna: ["PATRIC.1", "PATRIC.rna"], protein: ["PATRIC.1"] },
        types: ["dna", "protein"],
      });
      await findSequence();

      await user.click(screen.getByRole("tab", { name: "Protein" }));

      await findSequence("Protein FASTA sequence");
      expect(bodies).toEqual([
        { type: "dna", ids: ["PATRIC.1", "PATRIC.rna"] },
        { type: "protein", ids: ["PATRIC.1"] },
      ]);
      expect(
        screen.queryByText(/None of the selected/),
      ).not.toBeInTheDocument();
    });

    it("disables a type without ids, says why, and never asks for it", async () => {
      const bodies = serveBodies();
      renderDialog({
        ids: { dna: ["PATRIC.rna"], protein: [] },
        types: ["dna", "protein"],
      });

      await findSequence();
      expect(screen.getByRole("tab", { name: "Protein" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(
        screen.getByText("None of the selected features has a protein sequence."),
      ).toBeVisible();
      await settleBackgroundWork();
      expect(bodies).toEqual([{ type: "dna", ids: ["PATRIC.rna"] }]);
    });

    it("opens on the first type that has ids, whatever the default", async () => {
      const bodies = serveBodies();
      renderDialog({
        ids: { protein: ["PATRIC.1"] },
        types: ["dna", "protein"],
        defaultType: "dna",
      });

      await findSequence("Protein FASTA sequence");
      expect(screen.getByRole("tab", { name: "DNA" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(
        screen.getByText("None of the selected features has a DNA sequence."),
      ).toBeVisible();
      expect(bodies).toEqual([{ type: "protein", ids: ["PATRIC.1"] }]);
    });

    it("does not ask again when the owner hands an equal map", async () => {
      const bodies = serveBodies();
      const props = dialogProps({
        ids: { dna: ["PATRIC.1"], protein: ["PATRIC.1"] },
        types: ["dna", "protein"],
      });
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await findSequence();

      rerender(
        <FastaViewerDialog
          {...props}
          ids={{ dna: ["PATRIC.1"], protein: ["PATRIC.1"] }}
        />,
      );

      await settleBackgroundWork();
      expect(bodies).toHaveLength(1);
    });

    it("asks for the new ids when it reopens with another map", async () => {
      const bodies = serveBodies();
      const props = dialogProps({
        ids: { dna: ["PATRIC.1"], protein: ["PATRIC.1"] },
        types: ["dna", "protein"],
      });
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await findSequence();
      rerender(<FastaViewerDialog {...props} open={false} />);
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      rerender(
        <FastaViewerDialog
          {...props}
          ids={{ dna: ["PATRIC.2"], protein: ["PATRIC.2"] }}
        />,
      );

      await waitFor(() => {
        expect(bodies).toEqual([
          { type: "dna", ids: ["PATRIC.1"] },
          { type: "dna", ids: ["PATRIC.2"] },
        ]);
      });
    });

    it("says how many selected features the shown type leaves out", async () => {
      const user = userEvent.setup();
      serveBodies();
      renderDialog({
        ids: {
          dna: ["PATRIC.1", "PATRIC.2", "PATRIC.3"],
          protein: ["PATRIC.1"],
        },
        types: ["dna", "protein"],
        selectedCount: 3,
      });
      await findSequence();
      expect(screen.queryByText(/are not shown|is not shown/)).not.toBeInTheDocument();

      await user.click(screen.getByRole("tab", { name: "Protein" }));

      await findSequence("Protein FASTA sequence");
      expect(
        screen.getByText(
          "2 of the selected features have no protein sequence and are not shown.",
        ),
      ).toBeVisible();
    });

    it("says it in the singular, and follows a new count when it reopens", async () => {
      serveBodies();
      const props = dialogProps({
        ids: { dna: ["PATRIC.1"], protein: ["PATRIC.1"] },
        types: ["dna", "protein"],
        selectedCount: 2,
      });
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await findSequence();
      expect(
        screen.getByText(
          "1 of the selected features has no DNA sequence and is not shown.",
        ),
      ).toBeVisible();
      rerender(<FastaViewerDialog {...props} open={false} />);
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      rerender(<FastaViewerDialog {...props} selectedCount={1} />);

      await findSequence();
      expect(screen.queryByText(/is not shown/)).not.toBeInTheDocument();
    });

    it("names the selection and every missing type", () => {
      expect(fastaUnavailableMessage("genome_feature", ["dna", "protein"])).toBe(
        "None of the selected features has a DNA or protein sequence.",
      );
      expect(fastaUnavailableMessage("genome_sequence", ["dna"])).toBe(
        "None of the selected sequences has a DNA sequence.",
      );
    });
  });

  describe("closing", () => {
    it("asks to close from Escape and from the Close button", async () => {
      const user = userEvent.setup();
      serveFasta(dnaText);
      const { props } = renderDialog();
      await findSequence();

      await user.keyboard("{Escape}");
      expect(props.onOpenChange).toHaveBeenCalledTimes(1);
      expect(props.onOpenChange).toHaveBeenLastCalledWith(false, expect.anything());

      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(props.onOpenChange).toHaveBeenCalledTimes(2);
      expect(props.onOpenChange).toHaveBeenLastCalledWith(false, expect.anything());
    });

    it("gives focus back to the opener it is handed", async () => {
      const user = userEvent.setup();
      serveFasta(dnaText);
      function Harness() {
        const [open, setOpen] = useState(false);
        const openerRef = useRef<HTMLButtonElement>(null);
        return (
          <>
            <button
              ref={openerRef}
              type="button"
              onClick={(event) => {
                // The opener is not the active element as the dialog opens (a disabled button, a closed menu), so without `finalFocus` focus would fall to the body.
                event.currentTarget.blur();
                setOpen(true);
              }}
            >
              Open FASTA
            </button>
            <FastaViewerDialog
              {...dialogProps()}
              open={open}
              onOpenChange={setOpen}
              finalFocus={openerRef}
            />
          </>
        );
      }
      render(<Harness />, { wrapper: createQueryClientWrapper() });
      await user.click(screen.getByRole("button", { name: "Open FASTA" }));
      await findSequence();

      await user.keyboard("{Escape}");

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(screen.getByRole("button", { name: "Open FASTA" })).toHaveFocus();
    });

    it("keeps the sequence drawn, without asking again, while the exit animation plays", async () => {
      holdExitAnimation();
      const { handler } = serveFasta(dnaText);
      const props = dialogProps();
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await findSequence();

      rerender(<FastaViewerDialog {...props} open={false} />);

      await waitFor(() => {
        expect(
          document.querySelector("[data-ending-style], [data-closed]"),
        ).not.toBeNull();
      });
      const region = screen.getByRole("region", {
        hidden: true,
        name: "DNA FASTA sequence",
      });
      expect(region.textContent).toBe(dnaText);
      expect(screen.getByText("FASTA")).toBeInTheDocument();
      await settleBackgroundWork();
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("keeps what it opened with when the owner changes the request as it closes", async () => {
      holdExitAnimation();
      const { handler } = serveFasta({ dna: dnaText, protein: proteinText });
      const props = dialogProps({ types: ["dna", "protein"], title: "Gene dnaA" });
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await findSequence();

      rerender(
        <FastaViewerDialog
          {...props}
          open={false}
          ids={[]}
          types={["protein"]}
          title="Something else"
        />,
      );

      await waitFor(() => {
        expect(
          document.querySelector("[data-ending-style], [data-closed]"),
        ).not.toBeNull();
      });
      expect(screen.getByText("Gene dnaA")).toBeInTheDocument();
      expect(screen.queryByText("Something else")).not.toBeInTheDocument();
      expect(
        screen.getByRole("region", { hidden: true, name: "DNA FASTA sequence" })
          .textContent,
      ).toBe(dnaText);
      await settleBackgroundWork();
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("follows the owner's request again once it reopens", async () => {
      const { requestedTypes } = serveFasta({ dna: dnaText, protein: proteinText });
      const props = dialogProps({ types: ["dna", "protein"] });
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await findSequence();
      rerender(<FastaViewerDialog {...props} open={false} />);
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      rerender(
        <FastaViewerDialog
          {...props}
          ids={["PATRIC.2"]}
          types={["protein"]}
          title="Second"
        />,
      );

      const region = await findSequence("Protein FASTA sequence");
      expect(region.textContent).toBe(proteinText);
      expect(screen.getByText("Second")).toBeInTheDocument();
      expect(requestedTypes).toEqual(["dna", "protein"]);
    });

    it("cancels a request still in flight when it closes", async () => {
      const aborted = vi.fn();
      const started = gate();
      server.use(
        http.post(fastaRoute, async ({ request }) => {
          request.signal.addEventListener("abort", aborted);
          started.open();
          await delay("infinite");
          return fastaResponse(dnaText);
        }),
      );
      const props = dialogProps();
      const { rerender } = render(<FastaViewerDialog {...props} />, {
        wrapper: createQueryClientWrapper(),
      });
      await started.opened;
      expect(aborted).not.toHaveBeenCalled();

      rerender(<FastaViewerDialog {...props} open={false} />);

      await waitFor(() => {
        expect(aborted).toHaveBeenCalledTimes(1);
      });
    });
  });
});
