import { File as NodeFile } from "node:buffer";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { toast } from "sonner";
import { server } from "@/test-helpers/msw-server";
import { UploadDialog } from "@/components/workspace/upload-dialog";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { InMemoryWorkspaceRepository } from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import { workspaceQueryKeys } from "@/lib/services/workspace/workspace-query-keys";
import { createQueryClientWrapper } from "@/test-helpers/react";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const targetPath = "/alice@bvbrc/home";

function renderUploadDialog(
  repository = new InMemoryWorkspaceRepository(),
  initialFiles?: File[],
) {
  const QueryWrapper = createQueryClientWrapper();
  let listings = 0;
  function FolderListing() {
    useQuery({
      queryKey: workspaceQueryKeys.browser("alice@bvbrc", "home", ""),
      queryFn: () => {
        listings += 1;
        return [];
      },
    });
    return null;
  }
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryWrapper>
        <WorkspaceRepositoryProvider
          value={{ authenticated: repository, public: repository }}
        >
          <FolderListing />
          {children}
        </WorkspaceRepositoryProvider>
      </QueryWrapper>
    );
  }
  const onOpenChange = vi.fn<(open: boolean) => void>();
  const onUploadComplete = vi.fn();
  render(
    <UploadDialog
      open
      onOpenChange={onOpenChange}
      targetPath={targetPath}
      initialFiles={initialFiles}
      onUploadComplete={onUploadComplete}
    />,
    { wrapper: Wrapper },
  );
  return {
    repository,
    onOpenChange,
    onUploadComplete,
    listings: () => listings,
    user: userEvent.setup(),
  };
}

function chooseFiles(files: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("No file input");
  fireEvent.change(input, { target: { files } });
}

function chooseFile(name: string) {
  chooseFiles([new File(["ACGT"], name, { type: "text/plain" })]);
}

/**
 * Node's fetch cannot send jsdom's File or FormData, so a test that needs a successful
 * upload swaps in Node's own.
 */
async function stubNodeFormData() {
  const form = await new Request("http://localhost", {
    method: "POST",
    body: new URLSearchParams(),
  }).formData();
  vi.stubGlobal("FormData", form.constructor);
}

function nodeFile(name: string) {
  return new NodeFile(["ACGT"], name, { type: "text/plain" }) as unknown as File;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("UploadDialog", () => {
  it("shows the target folder and waits for a file", () => {
    renderUploadDialog();

    expect(screen.getByRole("dialog", { name: "Upload" })).toBeInTheDocument();
    expect(screen.getByText(targetPath)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start Upload" })).toBeDisabled();
  });

  it("opens with its initial files listed once", () => {
    const first = new File(["a"], "reads.fq");
    renderUploadDialog(undefined, [first, new File(["b"], "reads.fq"), new File(["c"], "more.fq")]);

    expect(screen.getAllByText("reads.fq")).toHaveLength(1);
    expect(screen.getAllByText("more.fq")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Start Upload" })).toBeEnabled();

    chooseFile("extra.fq");
    expect(screen.getAllByText("reads.fq")).toHaveLength(1);
    expect(screen.getByText("extra.fq")).toBeInTheDocument();
  });

  it("adds the files of a second pick, though the browser empties the live list when the input is cleared", () => {
    renderUploadDialog();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("No file input");
    const pick = (name: string) => {
      const live = [new File(["a"], name)];
      // Chromium and WebKit empty the FileList in place when `value` is cleared.
      Object.defineProperty(input, "value", {
        configurable: true,
        get: () => "",
        set: () => {
          live.length = 0;
        },
      });
      fireEvent.change(input, { target: { files: live } });
    };

    pick("first.fq");
    pick("second.fq");
    pick("third.fq");

    expect(screen.getByText("first.fq")).toBeInTheDocument();
    expect(screen.getByText("second.fq")).toBeInTheDocument();
    expect(screen.getByText("third.fq")).toBeInTheDocument();
  });

  // jsdom's File cannot be serialized by Node's fetch, so the multipart POST is out of
  // reach here.
  it("starts the upload in the target folder", async () => {
    const { repository, user } = renderUploadDialog();

    chooseFile("reads.fq");
    expect(screen.getByText("reads.fq")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start Upload" }));

    await waitFor(() => {
      expect(repository.calls).toContainEqual({
        method: "createUploadNode",
        input: {
          directoryPath: targetPath,
          filename: "reads.fq",
          type: "unspecified",
        },
      });
    });
  });

  it("creates the upload node with the type chosen in the Upload type select", async () => {
    const { repository, user } = renderUploadDialog();

    await user.click(screen.getByRole("combobox", { name: "Upload type" }));
    await user.click(await screen.findByRole("option", { name: "Aligned DNA FASTA" }));
    chooseFile("reads.fa");
    await user.click(screen.getByRole("button", { name: "Start Upload" }));

    await waitFor(() => {
      expect(repository.calls).toContainEqual({
        method: "createUploadNode",
        input: {
          directoryPath: targetPath,
          filename: "reads.fa",
          type: "aligned_dna_fasta",
        },
      });
    });
  });

  it("removes the new entry when the file never reaches storage", async () => {
    await stubNodeFormData();
    server.use(
      http.post("*/api/services/workspace/upload", () => HttpResponse.error()),
    );
    const { repository, onUploadComplete, listings, user } =
      renderUploadDialog();

    chooseFile("reads.fq");
    await user.click(screen.getByRole("button", { name: "Start Upload" }));

    await waitFor(() => {
      expect(repository.calls).toContainEqual(
        expect.objectContaining({
          method: "delete",
          paths: [`${targetPath}/reads.fq`],
        }),
      );
    });
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Upload failed: reads.fq", {
        description: "Failed to fetch",
      });
    });
    expect(onUploadComplete).not.toHaveBeenCalled();
    await screen.findByRole("button", { name: "Start Upload" });
    expect(listings()).toBe(1);
  });

  it("refreshes the listing when a file fails after earlier ones uploaded", async () => {
    await stubNodeFormData();
    let uploads = 0;
    server.use(
      http.post("*/api/services/workspace/upload", () => {
        uploads += 1;
        return uploads === 1
          ? HttpResponse.json({})
          : HttpResponse.json({ error: "Shock is unavailable" }, { status: 503 });
      }),
    );
    const { repository, onUploadComplete, listings, user } =
      renderUploadDialog();
    await waitFor(() => {
      expect(listings()).toBe(1);
    });

    chooseFiles([nodeFile("first.fq"), nodeFile("second.fq")]);
    await user.click(screen.getByRole("button", { name: "Start Upload" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Upload failed: second.fq", {
        description: "Shock is unavailable",
      });
    });
    await waitFor(() => {
      expect(listings()).toBe(2);
    });
    expect(onUploadComplete).not.toHaveBeenCalled();
    expect(repository.calls).toContainEqual(
      expect.objectContaining({
        method: "delete",
        paths: [`${targetPath}/second.fq`],
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Start Upload" }),
    ).toBeEnabled();
  });

  it("reports each uploaded file's path and type once all are in", async () => {
    await stubNodeFormData();
    const sent: { nodeUrl: string | null; parts: string[] }[] = [];
    server.use(
      http.post("*/api/services/workspace/upload", async ({ request }) => {
        // undici's parser rejects the File it builds under jsdom, so read the part headers
        // from the raw body.
        const body = await request.text();
        sent.push({
          nodeUrl: request.headers.get("x-shock-node-url"),
          parts: [...body.matchAll(/Content-Disposition: form-data; [^\r\n]*/g)]
            .map(([header]) => header),
        });
        return HttpResponse.json({});
      }),
    );
    const { onUploadComplete, user } = renderUploadDialog();

    chooseFiles([nodeFile("first.fq"), nodeFile("second.fq")]);
    await user.click(screen.getByRole("button", { name: "Start Upload" }));

    await waitFor(() => {
      expect(onUploadComplete).toHaveBeenCalledWith([
        { path: `${targetPath}/first.fq`, type: "unspecified" },
        { path: `${targetPath}/second.fq`, type: "unspecified" },
      ]);
    });
    expect(sent).toEqual([
      {
        nodeUrl:
          "https://shock.test/services/shock_api/node/00000000-0000-4000-8000-000000000001",
        parts: [
          'Content-Disposition: form-data; name="upload"; filename="first.fq"',
        ],
      },
      {
        nodeUrl:
          "https://shock.test/services/shock_api/node/00000000-0000-4000-8000-000000000002",
        parts: [
          'Content-Disposition: form-data; name="upload"; filename="second.fq"',
        ],
      },
    ]);
  });

  it("deletes nothing when the entry itself cannot be created", async () => {
    const { repository, user } = renderUploadDialog(
      new InMemoryWorkspaceRepository({
        errors: { createUploadNode: new Error("Object already exists") },
      }),
    );

    chooseFile("reads.fq");
    await user.click(screen.getByRole("button", { name: "Start Upload" }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Upload failed: reads.fq", {
        description: "Object already exists",
      });
    });
    expect(repository.calls).not.toContainEqual(
      expect.objectContaining({ method: "delete" }),
    );
  });

  it("freezes the form while an upload runs", async () => {
    const repository = new InMemoryWorkspaceRepository();
    const held = Promise.withResolvers<undefined>();
    const createUploadNode = repository.createUploadNode.bind(repository);
    vi.spyOn(repository, "createUploadNode").mockImplementation(
      async (input) => {
        await held.promise;
        return createUploadNode(input);
      },
    );
    const { user } = renderUploadDialog(repository);
    chooseFile("reads.fq");

    await user.click(screen.getByRole("button", { name: "Start Upload" }));
    await screen.findByRole("button", { name: /Uploading/ });

    const dropzone = screen.getByRole("button", { name: /Select Files/ });
    const fileInput = document.querySelector('input[type="file"]');
    const openPicker = vi.spyOn(fileInput as HTMLInputElement, "click");
    expect(dropzone).toHaveAttribute("aria-disabled", "true");
    expect(dropzone).toHaveAttribute("tabindex", "-1");
    expect(fileInput).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Upload type" })).toBeDisabled();

    await user.click(dropzone);
    expect(openPicker).not.toHaveBeenCalled();
    fireEvent.drop(dropzone, {
      dataTransfer: { files: [new File(["ACGT"], "late.fq")] },
    });
    expect(screen.queryByText("late.fq")).not.toBeInTheDocument();

    held.resolve(undefined);
  });

  it("stays open until a running upload ends", async () => {
    const repository = new InMemoryWorkspaceRepository({
      errors: { createUploadNode: new Error("Upload service unavailable") },
    });
    const held = Promise.withResolvers<undefined>();
    const createUploadNode = repository.createUploadNode.bind(repository);
    vi.spyOn(repository, "createUploadNode").mockImplementation(
      async (input) => {
        await held.promise;
        return createUploadNode(input);
      },
    );
    const { onOpenChange, user } = renderUploadDialog(repository);
    chooseFile("reads.fq");
    await user.click(screen.getByRole("button", { name: "Start Upload" }));
    await screen.findByRole("button", { name: /Uploading/ });

    const openRequests = () => onOpenChange.mock.calls.map(([open]) => open);
    await user.keyboard("{Escape}");

    expect(openRequests()).not.toContain(false);
    expect(screen.getByRole("dialog", { name: "Upload" })).toBeInTheDocument();

    held.resolve(undefined);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Upload failed: reads.fq", {
        description: "Upload service unavailable",
      });
    });
    await user.keyboard("{Escape}");
    expect(openRequests()).toContain(false);
  });

  it("closes from Cancel", async () => {
    const { onOpenChange, user } = renderUploadDialog();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("names every column of the file list, the remove buttons' too", () => {
    renderUploadDialog(undefined, [new File(["a"], "reads.fq")]);

    const headers = screen.getAllByRole("columnheader");
    expect(headers.map((header) => header.textContent)).toEqual([
      "File",
      "Type",
      "Size",
      "Remove",
    ]);
    for (const header of headers) {
      expect(header).toHaveAccessibleName(header.textContent);
    }
  });

  // `muted-foreground` was 4.23:1 on the header row's `bg-muted/50` and 4.42:1 on the drop zone's
  // `bg-muted/30` in dxkb-light; theme-contrast.test.ts ("the upload dialog") checks the token.
  it("labels the file list's header and the drop zone in the grid's muted text", () => {
    renderUploadDialog();

    for (const name of ["File", "Type", "Size"]) {
      expect(screen.getByRole("columnheader", { name })).toHaveClass(
        "text-grid-muted-foreground",
      );
    }
    expect(screen.getByText("or Drop files here.")).toHaveClass(
      "text-grid-muted-foreground",
    );
  });
});
