import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { downloadBlob } from "@/lib/utils";
import { server } from "@/test-helpers/msw-server";
import { createQueryClientWrapper } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { FastaDownloadButtons } from "../fasta-download-buttons";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
  downloadBlob: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(downloadBlob).mockClear();
});

describe("FastaDownloadButtons", () => {
  it("offers one download per requested sequence type, in order", () => {
    render(
      <FastaDownloadButtons
        resource="genome_feature"
        ids={["PATRIC.1"]}
        types={["dna", "protein"]}
        fileNameBase="fig|1.1.peg.1"
      />,
      { wrapper: createQueryClientWrapper() },
    );

    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["DNA FASTA", "Protein FASTA"]);
  });

  it("renders nothing without records to download", () => {
    const { container } = render(
      <FastaDownloadButtons
        resource="genome_sequence"
        ids={[]}
        types={["dna"]}
        fileNameBase="contigs"
      />,
      { wrapper: createQueryClientWrapper() },
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("downloads the clicked type and holds every button until it finishes", async () => {
    const user = userEvent.setup();
    const requested: unknown[] = [];
    let release: () => void = () => undefined;
    server.use(
      http.post("*/api/data/genome_feature/fasta", async ({ request }) => {
        requested.push(await request.json());
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return new Response(">a\nMNEA\n");
      }),
    );
    render(
      <FastaDownloadButtons
        resource="genome_feature"
        ids={["PATRIC.1"]}
        types={["dna", "protein"]}
        fileNameBase="fig|1.1.peg.1"
      />,
      { wrapper: createQueryClientWrapper() },
    );

    await user.click(screen.getByRole("button", { name: "Protein FASTA" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Protein FASTA/ })).toHaveAttribute(
        "aria-busy",
        "true",
      );
    });
    for (const button of screen.getAllByRole("button")) {
      expect(button).toBeDisabled();
    }
    await waitFor(() => {
      expect(requested).toEqual([{ type: "protein", ids: ["PATRIC.1"] }]);
    });

    release();
    await waitFor(() => {
      expect(downloadBlob).toHaveBeenCalledWith(
        expect.any(Blob),
        "fig_1.1.peg.1.protein.fasta",
      );
    });
    await waitFor(() => {
      for (const button of screen.getAllByRole("button")) {
        expect(button).toBeEnabled();
      }
    });
  });

  describe("in view mode", () => {
    /** Serves the same text for every request and counts the requests and the bodies sent. */
    function serveFasta(text = ">a\nMNEA\n") {
      const requested: unknown[] = [];
      server.use(
        http.post("*/api/data/genome_feature/fasta", async ({ request }) => {
          requested.push(await request.json());
          return new Response(text, {
            headers: { "Content-Type": "text/x-fasta" },
          });
        }),
      );
      return requested;
    }

    function renderViewButtons(ids: readonly string[] = ["PATRIC.1"]) {
      return render(
        <FastaDownloadButtons
          mode="view"
          resource="genome_feature"
          ids={ids}
          types={["dna", "protein"]}
          fileNameBase="fig|1.1.peg.1"
        />,
        { wrapper: createQueryClientWrapper() },
      );
    }

    it("offers the same buttons, each opening a dialog, and asks for nothing until one is clicked", async () => {
      const requested = serveFasta();

      renderViewButtons();

      const buttons = screen.getAllByRole("button");
      expect(buttons.map((button) => button.textContent)).toEqual([
        "DNA FASTA",
        "Protein FASTA",
      ]);
      for (const button of buttons) {
        expect(button).toHaveAttribute("aria-haspopup", "dialog");
        expect(button).toBeEnabled();
      }
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await settleBackgroundWork();
      expect(requested).toEqual([]);
    });

    it("renders nothing without records, dialog included", () => {
      const { container } = renderViewButtons([]);

      expect(container).toBeEmptyDOMElement();
    });

    it("opens a dialog for the clicked type, asks once, and downloads nothing until Download is clicked", async () => {
      const user = userEvent.setup();
      const requested = serveFasta();
      renderViewButtons();

      await user.click(screen.getByRole("button", { name: "Protein FASTA" }));

      const dialog = await screen.findByRole("dialog", {
        name: "Protein FASTA",
      });
      const region = await within(dialog).findByRole("region", {
        name: "Protein FASTA sequence",
      });
      expect(region.textContent).toBe(">a\nMNEA\n");
      expect(requested).toEqual([{ type: "protein", ids: ["PATRIC.1"] }]);
      // One type, so no DNA/Protein switch.
      expect(within(dialog).queryByRole("tablist")).not.toBeInTheDocument();
      expect(downloadBlob).not.toHaveBeenCalled();

      await user.click(within(dialog).getByRole("button", { name: "Download" }));

      expect(downloadBlob).toHaveBeenCalledTimes(1);
      expect(downloadBlob).toHaveBeenCalledWith(
        expect.any(Blob),
        "fig_1.1.peg.1.protein.fasta",
      );
      expect(requested).toHaveLength(1);
    });

    it("opens the dialog for the DNA button on DNA, not on the type last opened", async () => {
      const user = userEvent.setup();
      const requested = serveFasta(">a\nACGT\n");
      renderViewButtons();
      await user.click(screen.getByRole("button", { name: "Protein FASTA" }));
      await screen.findByRole("region", { name: "Protein FASTA sequence" });
      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      await user.click(screen.getByRole("button", { name: "DNA FASTA" }));

      expect(
        await screen.findByRole("dialog", { name: "DNA FASTA" }),
      ).toBeInTheDocument();
      expect(
        await screen.findByRole("region", { name: "DNA FASTA sequence" }),
      ).toHaveTextContent("ACGT");
      expect(requested).toEqual([
        { type: "protein", ids: ["PATRIC.1"] },
        { type: "dna", ids: ["PATRIC.1"] },
      ]);
    });

    it("gives focus back to the clicked button when Escape closes the dialog", async () => {
      const user = userEvent.setup();
      serveFasta();
      renderViewButtons();
      const button = screen.getByRole("button", { name: "Protein FASTA" });

      // WebKit does not focus a button on click, so the dialog finds the body focused when it opens; without a `finalFocus` focus would stay there.
      fireEvent.click(button);
      expect(button).not.toHaveFocus();
      await screen.findByRole("region", { name: "Protein FASTA sequence" });

      await user.keyboard("{Escape}");

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      await waitFor(() => {
        expect(button).toHaveFocus();
      });
    });
  });
});
