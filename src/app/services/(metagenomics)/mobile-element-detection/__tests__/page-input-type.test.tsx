import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import MobileElementDetectionPage from "../page";
import {
  Providers,
  chooseInputType,
  contigsErrorText,
  contigsPath,
  fillOutput,
  libraryErrorText,
  seedRerun,
  serveWorkspaceNameChecks,
} from "./med-page-test-utils";

vi.mock("@/components/workspace/workspace-object-selector", async () => ({
  WorkspaceObjectSelector: (await import("./med-page-test-utils"))
    .FakeWorkspaceObjectSelector,
}));
vi.mock("@/components/services/sra-run-accession-with-validation", async () => ({
  default: (await import("./med-page-test-utils")).FakeSraRunAccession,
}));

function renderPage() {
  return render(<MobileElementDetectionPage />, { wrapper: Providers });
}

describe("Mobile Element Detection page: input type", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "", "/");
    serveWorkspaceNameChecks();
  });

  it("opens in Contigs mode with the output fields and no read or assembly cards", () => {
    renderPage();

    expect(screen.getByRole("radio", { name: "Contigs (FASTA)" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Reads" })).not.toBeChecked();
    expect(screen.getByLabelText("Select FASTA file")).toBeInTheDocument();
    expect(screen.getByText("Output Folder")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Output Name" })).toBeInTheDocument();
    expect(screen.queryByText("Selected Libraries")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: "Assembly strategy" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Advanced Options/ }),
    ).not.toBeInTheDocument();
  });

  it("switches to Reads without opening on a required error", async () => {
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");

    expect(screen.getByText("Selected Libraries")).toBeInTheDocument();
    expect(screen.getByLabelText("Select READ FILE 1...")).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Assembly strategy" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Advanced Options/ }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Select FASTA file")).not.toBeInTheDocument();
    expect(screen.queryByText(libraryErrorText)).not.toBeInTheDocument();
    expect(screen.queryByText(contigsErrorText)).not.toBeInTheDocument();
  });

  it("keeps the contigs pick through a switch to Reads and back", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Pick Select FASTA file" }));
    expect(screen.getByLabelText("Select FASTA file")).toHaveTextContent(contigsPath);

    await chooseInputType(user, "Reads");
    await chooseInputType(user, "Contigs (FASTA)");

    expect(screen.getByLabelText("Select FASTA file")).toHaveTextContent(contigsPath);
    expect(screen.queryByText(contigsErrorText)).not.toBeInTheDocument();
  });

  it("keeps the libraries through a switch to Contigs and back", async () => {
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: "Add SRR123" }));
    expect(screen.getByText("SRR123")).toBeInTheDocument();

    await chooseInputType(user, "Contigs (FASTA)");
    await chooseInputType(user, "Reads");

    expect(screen.getByText("SRR123")).toBeInTheDocument();
    expect(screen.queryByText(libraryErrorText)).not.toBeInTheDocument();
  });

  it("opens Reads without a library error after Reset clears a picked library", async () => {
    const user = userEvent.setup();
    renderPage();

    await chooseInputType(user, "Reads");
    await user.click(screen.getByRole("button", { name: "Add SRR123" }));
    expect(screen.getByText("SRR123")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("radio", { name: "Contigs (FASTA)" })).toBeChecked();

    await chooseInputType(user, "Reads");

    expect(screen.queryByText("SRR123")).not.toBeInTheDocument();
    expect(screen.queryByText(libraryErrorText)).not.toBeInTheDocument();
  });

  it("opens Reads without a library error after Reset of a rerun's libraries", async () => {
    seedRerun({
      input_type: "reads",
      output_path: "/testuser@bvbrc/home/out",
      output_file: "med-run",
      srr_ids: ["SRR999"],
    });
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => {
      expect(screen.getByText("SRR999")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Reset" }));
    await chooseInputType(user, "Reads");

    expect(screen.queryByText("SRR999")).not.toBeInTheDocument();
    expect(screen.queryByText(libraryErrorText)).not.toBeInTheDocument();
  });

  it("keeps Submit disabled while the output name is taken", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Pick Select FASTA file" }));

    await fillOutput(user, "taken");
    expect(
      await screen.findByText(
        "An object with this name already exists in the selected folder.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();

    const name = screen.getByRole("textbox", { name: "Output Name" });
    await user.clear(name);
    await user.type(name, "fresh");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    });
  });

  it("draws the empty required fields in their error state after a submit", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "Submit" }));

    expect(await screen.findByText(contigsErrorText)).toBeInTheDocument();
    expect(screen.getByLabelText("Select FASTA file")).toHaveAttribute(
      "data-invalid",
      "true",
    );
    expect(screen.getByText("Output folder is required")).toBeInTheDocument();
    expect(screen.getByLabelText("Search for folders...")).toHaveAttribute(
      "data-invalid",
      "true",
    );
    expect(screen.getByText("Output name is required")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Output Name" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
