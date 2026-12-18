import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import ProteinMpnnPage from "@/app/services/(structure-prediction)/proteinmpnn/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { WorkspaceRepositoryProvider } from "@/contexts/workspace-repository-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { InMemoryWorkspaceRepository } from "@/lib/services/workspace/adapters/in-memory-workspace-repository";
import { server } from "@/test-helpers/msw-server";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";
import { testAuthUser } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";

// The signed-in test user's workspace home, which the selectors list through the
// repository: the output folder picker lists folders, the PDB picker lists pdb files.
const home = "/testuser@bvbrc/home";

// No <StrictMode>, so a stale error left by a source swap is not cleared by a remount.
function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const repository = new InMemoryWorkspaceRepository({
    directories: {
      [home]: [
        { name: "Out", type: "folder" },
        { name: "a.pdb", type: "pdb" },
      ],
      [`${home}/Out`]: [],
    },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={testAuthUser}>
        <WorkspaceRepositoryProvider
          value={{ authenticated: repository, public: repository }}
        >
          <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
        </WorkspaceRepositoryProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

const submissions: unknown[] = [];
/** Every path the output name's availability check asked the Workspace about. */
const workspaceGetPaths: string[] = [];

function rerun(job: Record<string, unknown>) {
  sessionStorage.setItem("mpnn-submit-rerun", JSON.stringify(job));
  window.history.replaceState({}, "", "/?rerun_key=mpnn-submit-rerun");
}

type User = ReturnType<typeof userEvent.setup>;

/** The form's untouched params: what a submit sends for every field a test leaves alone. */
const defaultParams = {
  model_name: "v_48_020",
  ca_only: "false",
  use_soluble_model: "false",
  batch_size: 1,
  num_seq_per_target: 1,
  sampling_temp: 0.1,
  backbone_noise: 0,
  omit_AAs: "X",
  pssm_multi: 0,
};

/** Types into a workspace selector's box and picks the suggestion it lists. */
async function pickFromWorkspace(
  user: User,
  placeholder: string,
  query: string,
) {
  await user.type(screen.getByPlaceholderText(placeholder), query);
  await user.click(
    await screen.findByRole("option", { name: new RegExp(query) }),
  );
}

async function pickOutputFolder(user: User) {
  await pickFromWorkspace(user, "Search for folders...", "Out");
  await waitFor(() => {
    expect(screen.getByPlaceholderText("Search for folders...")).toHaveValue(
      "Out",
    );
  });
}

async function typeOutputName(user: User, name: string) {
  await user.type(screen.getByRole("textbox", { name: "Output Name" }), name);
}

async function submitForm(user: User) {
  const submit = screen.getByRole("button", { name: "Submit" });
  await waitFor(() => {
    expect(submit).toBeEnabled();
  });
  await user.click(submit);
  await waitFor(() => {
    expect(submissions).toHaveLength(1);
  });
}

/** The RCSB entry list the page loads for its PDB ID dropdown. */
const rcsbEntryIds = ["1ABC", "1ABD", "1XYZ", "2ABC", "6VXX"];

describe("ProteinMPNN submit", () => {
  beforeEach(() => {
    submissions.length = 0;
    workspaceGetPaths.length = 0;
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      // The PDB ID box lists RCSB's entry IDs, read straight from the browser.
      http.get(
        "https://data.rcsb.org/rest/v1/holdings/current/entry_ids",
        () => HttpResponse.json(rcsbEntryIds),
      ),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as {
          method?: string;
          params?: { objects?: string[] }[];
        };
        if (body.method === "Workspace.get") {
          workspaceGetPaths.push(...(body.params?.[0]?.objects ?? []));
          return workspaceObjectNotFound();
        }
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/services/app-service/submit", async ({ request }) => {
        submissions.push(await request.json());
        return HttpResponse.json({ job: [{ id: "job-1" }] });
      }),
    );
  });

  afterEach(() => {
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("submits a precomputed structure by id with its chains normalised", async () => {
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    await user.type(await screen.findByLabelText("PDB ID"), "1abc");
    await pickOutputFolder(user);
    await typeOutputName(user, "mpnn-run");
    await user.type(screen.getByLabelText("Chains"), "A, B");
    await submitForm(user);

    // Spelled out in full, not spread from `defaultParams`, so this one test pins every default on the wire.
    expect(submissions[0]).toEqual({
      app_name: "StructureSequencePrediction",
      app_params: {
        pdb_id: "1ABC",
        pdb_path_chains: "A B",
        model_name: "v_48_020",
        ca_only: "false",
        use_soluble_model: "false",
        batch_size: 1,
        num_seq_per_target: 1,
        sampling_temp: 0.1,
        backbone_noise: 0,
        omit_AAs: "X",
        pssm_multi: 0,
        output_path: `${home}/Out`,
        output_file: "mpnn-run",
      },
    });
    // A successful submit resets the form.
    await waitFor(() => {
      expect(screen.getByLabelText("PDB ID")).toHaveValue("");
    });
  });

  it("puts a cleared number box back to the value the form still holds", async () => {
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    const box = await screen.findByRole("textbox", {
      name: "Number of Sequences per Target",
    });
    await user.clear(box);
    await user.type(box, "5");
    expect(box).toHaveValue("5");

    await user.clear(box);
    expect(box).toHaveValue("");
    await user.tab();

    // Without this, the box reads blank while Submit would send 5.
    expect(box).toHaveValue("5");
  });

  it("blocks Submit for an id that is not a PDB id", async () => {
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });
    const finalPath = `${home}/Out/mpnn-run`;

    // PDB IDs are 4 characters starting with a digit; the box also caps its input at 4.
    const pdbId = await screen.findByLabelText("PDB ID");
    await user.type(pdbId, "ZZZZ");
    await pickOutputFolder(user);
    await typeOutputName(user, "mpnn-run");

    expect(await screen.findByText(/^PDB ID must be 4 characters/)).toBeInTheDocument();
    expect(pdbId).toHaveAttribute("aria-invalid", "true");

    // Wait for the name check's verdict (the Workspace was asked and the "Checking" line is gone),
    // so only the invalid id can still hold Submit back. The debounce may ask about a shorter
    // name first, so the final path must be the last asked, not the only one.
    await waitFor(() => {
      expect(workspaceGetPaths).toContain(finalPath);
      expect(workspaceGetPaths.at(-1)).toBe(finalPath);
      expect(
        screen.queryByText("Checking name availability..."),
      ).not.toBeInTheDocument();
    });
    const submit = screen.getByRole("button", { name: "Submit" });
    expect(submit).toBeDisabled();

    // Neither a keyboard attempt (Enter presses the disabled Submit) nor a submit event sent
    // straight to the form, past the button, may reach the job service: the form's own
    // validation has to hold the id back too.
    await user.type(pdbId, "{Enter}");
    const form = submit.closest("form");
    if (!form) throw new Error("Submit is not inside a form");
    await act(() => {
      fireEvent.submit(form);
      return settleBackgroundWork();
    });
    expect(submissions).toHaveLength(0);

    // Control: with a real id in the same form, Submit opens, so the id alone was the blocker.
    await user.clear(pdbId);
    await user.type(pdbId, "1abc");
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    expect(screen.queryByText(/^PDB ID must be 4 characters/)).not.toBeInTheDocument();
    expect(workspaceGetPaths).toContain(finalPath);
    expect(workspaceGetPaths.at(-1)).toBe(finalPath);
  });

  it("holds Submit back for a well-formed ID that RCSB does not list", async () => {
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    const pdbId = await screen.findByLabelText("PDB ID");
    await user.type(pdbId, "9zzz");
    await pickOutputFolder(user);
    await typeOutputName(user, "mpnn-run");

    expect(
      await screen.findByText(
        "Invalid PDB ID: it is not in the RCSB entry list.",
      ),
    ).toBeInTheDocument();
    expect(pdbId).toHaveAttribute("aria-invalid", "true");
    const submit = screen.getByRole("button", { name: "Submit" });
    expect(submit).toBeDisabled();

    await user.clear(pdbId);
    await user.type(pdbId, "1xyz");
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    expect(
      screen.queryByText("Invalid PDB ID: it is not in the RCSB entry list."),
    ).not.toBeInTheDocument();
  });

  it("still takes a 4-character ID when RCSB's list cannot be loaded, and says so", async () => {
    server.use(
      http.get(
        "https://data.rcsb.org/rest/v1/holdings/current/entry_ids",
        () => new HttpResponse("down", { status: 503 }),
      ),
    );
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    expect(
      await screen.findByText(/RCSB did not return its entry list \(HTTP 503\)/),
    ).toBeVisible();
    await user.type(screen.getByLabelText("PDB ID"), "9zzz");
    await pickOutputFolder(user);
    await typeOutputName(user, "mpnn-run");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
    });
  });

  it("submits an uploaded PDB file by its workspace path, with no id", async () => {
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    await user.click(
      await screen.findByRole("radio", { name: "Upload a PDB File" }),
    );
    await pickFromWorkspace(user, "Select or upload a PDB file...", "a.pdb");
    await waitFor(() => {
      expect(screen.getByLabelText("PDB File")).toHaveValue("a.pdb");
    });
    await pickOutputFolder(user);
    await typeOutputName(user, "mpnn-file-run");
    await submitForm(user);

    expect(submissions[0]).toEqual({
      app_name: "StructureSequencePrediction",
      app_params: {
        ...defaultParams,
        pdb: `${home}/a.pdb`,
        output_path: `${home}/Out`,
        output_file: "mpnn-file-run",
      },
    });
  });

  it("reopens a file job with its parameters and resubmits them", async () => {
    rerun({
      pdb: "/u/a.pdb",
      model_name: "v_48_010",
      ca_only: "true",
      use_soluble_model: "true",
      num_seq_per_target: "5",
      sampling_temp: "0.2",
      output_path: "/u/Out",
    });
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    expect(
      await screen.findByRole("radio", { name: "Upload a PDB File" }),
    ).toBeChecked();
    expect(screen.getByLabelText("PDB File")).toHaveValue("a.pdb");
    expect(
      screen.getByRole("combobox", { name: "Model Name" }),
    ).toHaveTextContent("v_48_010");
    expect(screen.getByRole("checkbox", { name: "CA Only" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Use Soluble Model" }),
    ).toBeChecked();
    expect(
      screen.getByLabelText("Number of Sequences per Target"),
    ).toHaveValue("5");
    expect(screen.getByLabelText("Sampling Temperature")).toHaveValue("0.2");

    await typeOutputName(user, "mpnn-rerun");
    await submitForm(user);

    expect(submissions[0]).toEqual({
      app_name: "StructureSequencePrediction",
      app_params: {
        ...defaultParams,
        pdb: "/u/a.pdb",
        model_name: "v_48_010",
        ca_only: "true",
        use_soluble_model: "true",
        num_seq_per_target: 5,
        sampling_temp: 0.2,
        output_path: "/u/Out",
        output_file: "mpnn-rerun",
      },
    });
  });

  it("reopens a PDB id job with its chains and resubmits them", async () => {
    rerun({ pdb_id: "1ABC", pdb_path_chains: "A B", output_path: "/u/Out" });
    const user = userEvent.setup();
    render(<ProteinMpnnPage />, { wrapper: Providers });

    expect(
      await screen.findByRole("radio", { name: "Precomputed Structures" }),
    ).toBeChecked();
    expect(screen.getByLabelText("PDB ID")).toHaveValue("1ABC");
    expect(screen.getByLabelText("Chains")).toHaveValue("A B");

    await typeOutputName(user, "mpnn-rerun-id");
    await submitForm(user);

    expect(submissions[0]).toEqual({
      app_name: "StructureSequencePrediction",
      app_params: {
        ...defaultParams,
        pdb_id: "1ABC",
        pdb_path_chains: "A B",
        output_path: "/u/Out",
        output_file: "mpnn-rerun-id",
      },
    });
  });
});
