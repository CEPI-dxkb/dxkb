import { fireEvent, render, screen } from "@testing-library/react";
import { ReadLibraryInputSection } from "@/components/services/read-library-input-section";
import type { Library } from "@/types/services";

vi.mock("@/components/workspace/workspace-object-selector", () => ({
  WorkspaceObjectSelector: ({
    placeholder,
    onObjectSelect,
  }: {
    placeholder: string;
    onObjectSelect: (object: { path: string }) => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        onObjectSelect({ path: `/${placeholder}` });
      }}
    >
      {placeholder}
    </button>
  ),
}));

vi.mock("@/components/services/sra-run-accession-with-validation", () => ({
  default: ({ selectedLibraries }: { selectedLibraries: Library[] }) => (
    <output data-testid="sra-input">{selectedLibraries.length}</output>
  ),
}));

const callbacks = {
  onPairedRead1Change: vi.fn(),
  onPairedRead2Change: vi.fn(),
  onSingleReadChange: vi.fn(),
  onAddPairedLibrary: vi.fn(),
  onAddSingleLibrary: vi.fn(),
  sraResetKey: 0,
  selectedLibraries: [] as Library[],
  setSelectedLibraries: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ReadLibraryInputSection", () => {
  it("preserves add-button enablement and callbacks", () => {
    const { rerender } = render(
      <ReadLibraryInputSection
        pairedRead1={null}
        pairedRead2={null}
        singleRead={null}
        {...callbacks}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Add paired read library" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Add single read library" }),
    ).toBeDisabled();

    rerender(
      <ReadLibraryInputSection
        pairedRead1="/read-1.fastq"
        pairedRead2="/read-2.fastq"
        singleRead="/single.fastq"
        {...callbacks}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Add paired read library" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Add single read library" }),
    );

    expect(callbacks.onAddPairedLibrary).toHaveBeenCalledOnce();
    expect(callbacks.onAddSingleLibrary).toHaveBeenCalledOnce();
  });

  it.each([
    { name: "only the first paired read", read1: "/read-1.fastq", read2: null },
    { name: "only the second paired read", read1: null, read2: "/read-2.fastq" },
  ])("keeps Add paired read library disabled with $name", ({ read1, read2 }) => {
    render(
      <ReadLibraryInputSection
        pairedRead1={read1}
        pairedRead2={read2}
        singleRead={null}
        {...callbacks}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Add paired read library" }),
    ).toBeDisabled();
  });

  it("forwards selected workspace paths to the owning controller", () => {
    render(
      <ReadLibraryInputSection
        pairedRead1={null}
        pairedRead2={null}
        singleRead={null}
        {...callbacks}
      />,
    );

    fireEvent.click(screen.getByText("Select READ FILE 1..."));
    fireEvent.click(screen.getByText("Select READ FILE 2..."));
    fireEvent.click(screen.getByText("Select READ FILE..."));

    expect(callbacks.onPairedRead1Change).toHaveBeenCalledWith(
      "/Select READ FILE 1...",
    );
    expect(callbacks.onPairedRead2Change).toHaveBeenCalledWith(
      "/Select READ FILE 2...",
    );
    expect(callbacks.onSingleReadChange).toHaveBeenCalledWith(
      "/Select READ FILE...",
    );
  });

  it("passes the selected libraries to the SRA input and remounts it on reset", () => {
    const selectedLibraries: Library[] = [{ id: "SRR1", name: "SRR1", type: "sra" }];
    const { rerender } = render(
      <ReadLibraryInputSection
        pairedRead1={null}
        pairedRead2={null}
        singleRead={null}
        {...callbacks}
        selectedLibraries={selectedLibraries}
      />,
    );

    const sraInput = screen.getByTestId("sra-input");
    expect(sraInput).toHaveTextContent("1");

    rerender(
      <ReadLibraryInputSection
        pairedRead1={null}
        pairedRead2={null}
        singleRead={null}
        {...callbacks}
        selectedLibraries={selectedLibraries}
        sraResetKey={1}
      />,
    );

    expect(screen.getByTestId("sra-input")).not.toBe(sraInput);
  });
});
