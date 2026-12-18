import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditTypeDialog } from "@/components/workspace/edit-type-dialog";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";

const item: WorkspaceItem = {
  id: "1",
  name: "spike.aln.fasta",
  path: "/alice@bvbrc/home/spike.aln.fasta",
  type: "aligned_protein_fasta",
  size: 10,
};

function renderDialog({ isUpdating = false }: { isUpdating?: boolean } = {}) {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <EditTypeDialog
      open
      onOpenChange={onOpenChange}
      item={item}
      onConfirm={onConfirm}
      isUpdating={isUpdating}
    />,
  );
  return { onConfirm, onOpenChange };
}

describe("EditTypeDialog", () => {
  it("offers plain type names, telling apart the ones that share a name", async () => {
    const user = userEvent.setup();
    renderDialog();

    expect(screen.getByRole("combobox")).toHaveTextContent("Protein alignment");
    await user.click(screen.getByRole("combobox"));

    expect(await screen.findByRole("option", { name: "Contigs" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Word document (doc)" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Word document (docx)" })).toBeInTheDocument();
  });

  it("confirms the raw type id of the chosen option and closes", async () => {
    const user = userEvent.setup();
    const { onConfirm, onOpenChange } = renderDialog();

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Contigs" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onConfirm).toHaveBeenCalledWith("contigs");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("keeps Save disabled while an update is pending", async () => {
    const user = userEvent.setup();
    const { onConfirm, onOpenChange } = renderDialog({ isUpdating: true });

    const save = screen.getByRole("button", { name: "Saving…" });
    expect(save).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("combobox")).toBeDisabled();

    await user.click(save);

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
