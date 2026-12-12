import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import React from "react";

import BlastServicePage from "@/app/services/(genomics)/blast/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { server } from "@/test-helpers/msw-server";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { createQueryClientWrapper, testAuthUser } from "@/test-helpers/react";

const routerPush = vi.hoisted(() => vi.fn());

// The global mock in `vitest.setup.ts`, with one push for every render so a test can see where the page went.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPush,
    replace: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

/** The shared query client wrapper (no retries), plus the auth and debugging providers the page needs. */
function createProviders() {
  const QueryWrapper = createQueryClientWrapper();
  return function Providers({ children }: { children: React.ReactNode }) {
    return (
      <QueryWrapper>
        <AuthBoundary user={testAuthUser}>
          <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
        </AuthBoundary>
      </QueryWrapper>
    );
  };
}

const submissions: { app_name?: string; app_params: Record<string, unknown> }[] =
  [];

/** Opens the form with the output location filled in, as a rerun does, so only the sequence is typed. */
function openWithOutputs() {
  sessionStorage.setItem(
    "blast-view-results",
    JSON.stringify({ output_path: "/ws/testuser/out", output_file: "blast-1" }),
  );
  window.history.replaceState({}, "", "/?rerun_key=blast-view-results");
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await waitFor(() => {
    expect(screen.getByDisplayValue("blast-1")).toBeInTheDocument();
  });
  // The sequence box has no label of its own, only a placeholder.
  await user.type(
    screen.getByPlaceholderText(/Requires FASTA format/),
    ">seq1{enter}ACGTACGTACGTACGTACGT",
  );
  // The page refuses a sequence its debounced check has not passed yet.
  expect(
    await screen.findByText(/Valid FASTA with 1 sequence/),
  ).toBeInTheDocument();
  const submit = screen.getByRole("button", { name: "Submit" });
  await waitFor(() => {
    expect(submit).toBeEnabled();
  });
  await user.click(submit);
  await waitFor(() => {
    expect(submissions).toHaveLength(1);
  });
}

describe("BLAST page View results", () => {
  beforeEach(async () => {
    submissions.length = 0;
    routerPush.mockClear();
    const { toast } = await import("sonner");
    (toast.success as ReturnType<typeof vi.fn>).mockClear();
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/services/app-service/submit", async ({ request }) => {
        submissions.push(
          (await request.json()) as {
            app_name?: string;
            app_params: Record<string, unknown>;
          },
        );
        return HttpResponse.json({ job: [{ id: "21474836" }] });
      }),
    );
  });

  it("is checked by default, stays checked after a rerun fills the form, and opens the job page after submit", async () => {
    openWithOutputs();
    const user = userEvent.setup();
    render(<BlastServicePage />, { wrapper: createProviders() });

    expect(
      screen.getByRole("checkbox", { name: "View results" }),
    ).toBeChecked();

    // The rerun fills the form after the first paint; the box stays checked.
    await waitFor(() => {
      expect(screen.getByDisplayValue("blast-1")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("checkbox", { name: "View results" }),
    ).toBeChecked();

    await fillAndSubmit(user);

    await waitFor(() => {
      expect(routerPush).toHaveBeenCalledWith("/jobs/21474836");
    });
    expect(Object.keys(submissions[0]?.app_params ?? {})).not.toContain(
      "viewResults",
    );
    // The rerun's output location, the typed sequence and the page's default
    // program and database reach the job.
    expect(submissions[0]?.app_name).toBe("Homology");
    expect(submissions[0]?.app_params).toMatchObject({
      output_path: "/ws/testuser/out",
      output_file: "blast-1",
      input_source: "fasta_data",
      input_fasta_data: ">seq1\nACGTACGTACGTACGTACGT",
      blast_program: "blastn",
      db_precomputed_database: "viral-reference",
      db_source: "precomputed_database",
      db_type: "fna",
    });
  }, 15_000);

  it("stays on the form when unchecked, and the toast still offers the job page", async () => {
    openWithOutputs();
    const user = userEvent.setup();
    render(<BlastServicePage />, { wrapper: createProviders() });

    const viewResults = screen.getByRole("checkbox", { name: "View results" });
    await user.click(viewResults);
    expect(viewResults).not.toBeChecked();

    await fillAndSubmit(user);

    const { toast } = await import("sonner");
    const toastSuccess = toast.success as ReturnType<typeof vi.fn>;
    await waitFor(() => {
      expect(toastSuccess).toHaveBeenCalled();
    });
    expect(routerPush).not.toHaveBeenCalled();

    const options = toastSuccess.mock.calls[0][1] as {
      action?: { label: string; onClick: () => void };
    };
    options.action?.onClick();
    expect(routerPush).toHaveBeenCalledWith("/jobs/21474836");
  }, 15_000);

  it("checks View results again when Reset restores the defaults", async () => {
    openWithOutputs();
    const user = userEvent.setup();
    render(<BlastServicePage />, { wrapper: createProviders() });

    await waitFor(() => {
      expect(screen.getByDisplayValue("blast-1")).toBeInTheDocument();
    });
    const viewResults = screen.getByRole("checkbox", { name: "View results" });
    await user.click(viewResults);
    expect(viewResults).not.toBeChecked();

    await user.click(screen.getByRole("button", { name: "Reset" }));

    expect(
      screen.getByRole("checkbox", { name: "View results" }),
    ).toBeChecked();
  });
});
