import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { DownloadOptionsDialog } from "@/components/workspace/download-options-dialog";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { InMemoryWorkspaceRepository } from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import { WorkspaceApiError } from "@/lib/services/workspace/domain";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderDialog(repository: InMemoryWorkspaceRepository) {
  return render(
    <WorkspaceRepositoryProvider
      value={{ authenticated: repository, public: repository }}
    >
      <DownloadOptionsDialog
        open
        onOpenChange={vi.fn()}
        paths={["/alice@bvbrc/home/a.txt"]}
        defaultArchiveName="a"
      />
    </WorkspaceRepositoryProvider>,
  );
}

describe("DownloadOptionsDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the workspace's own reason when the archive cannot be built", async () => {
    renderDialog(
      new InMemoryWorkspaceRepository({
        errors: {
          getArchiveUrl: new WorkspaceApiError(
            "BV-BRC API error: 500 Internal Server Error",
            "Workspace.archive_url",
            { message: "_ERROR_Object not found_ERROR_" },
          ),
        },
      }),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Object not found");
    });
  });
});
