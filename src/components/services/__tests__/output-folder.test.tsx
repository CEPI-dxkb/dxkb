import { act, fireEvent, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import OutputFolder from "@/components/services/output-folder";
import { checkWorkspaceObjectExists } from "@/lib/services/workspace/validation";
import { server } from "@/test-helpers/msw-server";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";

// A spy over the real check: most cases script its answer, the failure cases
// below let it run against MSW.
vi.mock("@/lib/services/workspace/validation", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/services/workspace/validation")>();
  return {
    ...actual,
    checkWorkspaceObjectExists: vi.fn(actual.checkWorkspaceObjectExists),
  };
});

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => ({ user: { username: "alice" } }),
}));

vi.mock("@/hooks/services/workspace/use-workspace-object-search", () => ({
  useWorkspaceObjectSearch: () => ({
    objects: [
      {
        id: "folder-id",
        name: "Experiment Groups",
        path: "/alice@bvbrc/home/Experiment Groups",
        type: "folder",
        isDirectory: true,
      },
      {
        id: "job-result-id",
        name: ".ERR7916262_Microbiome_BV-BRC_0.5_test",
        path: "/alice@bvbrc/home/Taxonomic Classification/.ERR7916262_Microbiome_BV-BRC_0.5_test",
        type: "job_result",
        isDirectory: true,
      },
      {
        id: "path-only-job-result-id",
        name: "ERR7916263_Microbiome_BV-BRC_0.5_test",
        path: "/alice@bvbrc/home/Taxonomic Classification/.ERR7916263_Microbiome_BV-BRC_0.5_test",
        type: "job_result",
        isDirectory: true,
      },
      {
        id: "hidden-parent-folder-id",
        name: "Visible Child",
        path: "/alice@bvbrc/home/.hidden/Visible Child",
        type: "folder",
        isDirectory: true,
      },
    ],
    filteredObjects: [],
    loading: false,
    error: null,
    searchQuery: "",
    setSearchQuery: vi.fn(),
    search: vi.fn(),
  }),
}));

const checkWorkspaceObjectExistsMock = vi.mocked(checkWorkspaceObjectExists);

beforeEach(() => {
  vi.useFakeTimers();
  checkWorkspaceObjectExistsMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function finishDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
}

describe("OutputFolder folder selection", () => {
  it("does not offer dot folders as output destinations", async () => {
    render(<OutputFolder title={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Show suggestions" }));
    await act(async () => {
      await vi.advanceTimersToNextTimerAsync();
    });

    expect(
      screen.getByRole("option", { name: /Experiment Groups/i }),
    ).toBeVisible();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(
      screen.queryByRole("option", { name: /ERR791626[23]/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: /Visible Child/i }),
    ).not.toBeInTheDocument();
  });
});

describe("OutputFolder name validation", () => {
  it("does not mark the name invalid while the user is still typing", async () => {
    let resolveCheck: ((exists: boolean) => void) | undefined;
    checkWorkspaceObjectExistsMock.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveCheck = resolve;
        }),
    );
    const onValidationChange = vi.fn();
    render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    expect(screen.getByRole("textbox")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking name availability...",
    );
    expect(onValidationChange).toHaveBeenLastCalledWith(false);

    await finishDebounce();
    expect(screen.getByRole("textbox")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking name availability...",
    );

    await act(async () => {
      resolveCheck?.(false);
      await Promise.resolve();
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(onValidationChange).toHaveBeenLastCalledWith(true);
  });

  it("blocks submission without marking the name invalid while revalidating it", async () => {
    checkWorkspaceObjectExistsMock.mockResolvedValue(false);
    const onValidationChange = vi.fn();
    const { rerender } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    await finishDebounce();
    expect(screen.getByRole("textbox")).toHaveAttribute(
      "aria-invalid",
      "false",
    );

    rerender(
      <OutputFolder
        title={false}
        variant="name"
        value="other"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );
    rerender(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    expect(screen.getByRole("textbox")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking name availability...",
    );
    expect(onValidationChange).toHaveBeenLastCalledWith(false);
  });

  it("clears a stale name conflict while validating a new key", async () => {
    checkWorkspaceObjectExistsMock
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const { rerender } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
      />,
    );

    await finishDebounce();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "An object with this name already exists in the selected folder.",
    );

    rerender(
      <OutputFolder
        title={false}
        variant="name"
        value="result-2"
        outputFolderPath="/user/home"
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await finishDebounce();
    expect(checkWorkspaceObjectExistsMock).toHaveBeenLastCalledWith(
      "/user/home/result-2",
      expect.any(Object),
    );
    expect(screen.getByRole("textbox")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
  });

  it("cancels a stale lookup when the output name changes", async () => {
    let resolveFirstCheck: ((exists: boolean) => void) | undefined;
    checkWorkspaceObjectExistsMock
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            resolveFirstCheck = resolve;
          }),
      )
      .mockResolvedValueOnce(false);
    const onValidationChange = vi.fn();
    const { rerender } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="first"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    await finishDebounce();
    const firstSignal = checkWorkspaceObjectExistsMock.mock.calls[0][1]?.signal;

    rerender(
      <OutputFolder
        title={false}
        variant="name"
        value="second"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    expect(firstSignal?.aborted).toBe(true);
    act(() => {
      resolveFirstCheck?.(true);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await finishDebounce();
    expect(checkWorkspaceObjectExistsMock).toHaveBeenLastCalledWith(
      "/user/home/second",
      expect.any(Object),
    );
    expect(onValidationChange).toHaveBeenLastCalledWith(true);
  });

  it("keeps lookup failures invalid and allows a later retry", async () => {
    let answers = 0;
    server.use(
      http.post("/api/services/workspace", () => {
        answers += 1;
        return answers === 1
          ? HttpResponse.json(
              { error: "The workspace could not be reached" },
              { status: 502 },
            )
          : workspaceObjectNotFound();
      }),
    );
    const onValidationChange = vi.fn();
    const { rerender } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    await finishDebounce();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to validate this name: The workspace could not be reached.",
    );
    expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "true");
    expect(onValidationChange).toHaveBeenLastCalledWith(false);

    rerender(
      <OutputFolder
        title={false}
        variant="name"
        value="result-2"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await finishDebounce();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    expect(onValidationChange).toHaveBeenLastCalledWith(true);
  });
  it("says why the name could not be checked when the workspace is down", async () => {
    server.use(
      http.post("/api/services/workspace", () =>
        HttpResponse.json(
          {
            error:
              "The BV-BRC workspace service did not respond (timed out after 30 s).",
          },
          { status: 504 },
        ),
      ),
    );
    render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
      />,
    );

    await finishDebounce();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to validate this name: The BV-BRC workspace service did not respond (timed out after 30 s).",
    );
  });

  it("re-runs a failed check on Retry, so Submit unblocks once the workspace answers", async () => {
    const checked: string[] = [];
    server.use(
      http.post("/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as {
          params: [{ objects: string[] }];
        };
        checked.push(...body.params[0].objects);
        return checked.length === 1
          ? HttpResponse.json(
              {
                error:
                  "The BV-BRC workspace service is unavailable (HTTP 503 Service Unavailable).",
              },
              { status: 503 },
            )
          : workspaceObjectNotFound();
      }),
    );
    const onValidationChange = vi.fn();
    render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        onValidationChange={onValidationChange}
      />,
    );

    await finishDebounce();
    expect(onValidationChange).toHaveBeenLastCalledWith(false);
    expect(checked).toEqual(["/user/home/result"]);

    fireEvent.click(screen.getByRole("button", { name: "Retry name check" }));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking name availability...",
    );
    expect(onValidationChange).toHaveBeenLastCalledWith(false);

    await finishDebounce();

    expect(checked).toEqual(["/user/home/result", "/user/home/result"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Retry name check" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    expect(onValidationChange).toHaveBeenLastCalledWith(true);
  });

  it("offers no Retry when the name is simply taken", async () => {
    checkWorkspaceObjectExistsMock.mockResolvedValueOnce(true);
    render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
      />,
    );

    await finishDebounce();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "An object with this name already exists in the selected folder.",
    );
    expect(
      screen.queryByRole("button", { name: "Retry name check" }),
    ).not.toBeInTheDocument();
  });

  it("reserves a line for the check when asked, so it appears without moving what follows", async () => {
    let resolveCheck: ((exists: boolean) => void) | undefined;
    checkWorkspaceObjectExistsMock.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveCheck = resolve;
        }),
    );
    const { container } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        reserveStatusLine
      />,
    );
    const reserved = () => container.querySelector(".min-h-5");

    // While the check runs, the message sits inside the reserved line.
    expect(reserved()).toContainElement(screen.getByRole("status"));

    await finishDebounce();
    await act(async () => {
      resolveCheck?.(false);
      await Promise.resolve();
    });
    // Once it is done the line stays, empty.
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(reserved()).toBeInTheDocument();
    expect(reserved()).toBeEmptyDOMElement();
  });

  it("tells the caller while the check is under way, and that it is over once it ends or the field goes", async () => {
    let resolveCheck: ((exists: boolean) => void) | undefined;
    checkWorkspaceObjectExistsMock.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveCheck = resolve;
        }),
    );
    const onValidatingChange = vi.fn();
    const { unmount } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        onValidatingChange={onValidatingChange}
      />,
    );

    // Typed, not yet answered: already checking.
    expect(onValidatingChange).toHaveBeenLastCalledWith(true);

    await finishDebounce();
    await act(async () => {
      resolveCheck?.(true);
      await Promise.resolve();
    });
    expect(onValidatingChange).toHaveBeenLastCalledWith(false);

    onValidatingChange.mockClear();
    unmount();
    expect(onValidatingChange).not.toHaveBeenCalledWith(true);
  });

  it("tells the caller the check is over when the field is removed mid-check", () => {
    checkWorkspaceObjectExistsMock.mockImplementation(
      () => new Promise<boolean>(() => undefined),
    );
    const onValidatingChange = vi.fn();
    const { unmount } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
        onValidatingChange={onValidatingChange}
      />,
    );
    expect(onValidatingChange).toHaveBeenLastCalledWith(true);

    unmount();

    expect(onValidatingChange).toHaveBeenLastCalledWith(false);
  });

  it("reserves nothing by default", () => {
    checkWorkspaceObjectExistsMock.mockResolvedValue(false);
    const { container } = render(
      <OutputFolder
        title={false}
        variant="name"
        value="result"
        outputFolderPath="/user/home"
      />,
    );
    expect(container.querySelector(".min-h-5")).toBeNull();
  });
});
