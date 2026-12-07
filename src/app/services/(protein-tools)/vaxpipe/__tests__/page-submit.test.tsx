import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import React from "react";

import VaxpipePage from "@/app/services/(protein-tools)/vaxpipe/page";
import { ServiceDebuggingProvider } from "@/contexts/service-debugging-context";
import { AuthBoundary } from "@/lib/auth/provider";
import { stubMatchMedia } from "@/test-helpers/match-media";
import { server } from "@/test-helpers/msw-server";
import { testAuthUser } from "@/test-helpers/react";
import { workspaceObjectNotFound } from "@/test-helpers/workspace-responses";

// Mol* needs WebGL, which jsdom lacks: the preview's viewer is a marker that names the file it was given.
vi.mock(
  "@/components/workspace/file-viewer/viewers/structure-source-viewer",
  () => ({
    StructureSourceViewer: ({ source }: { source: { url: string } }) => (
      <div data-testid="structure-viewer" data-url={source.url} />
    ),
  }),
);

function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBoundary user={testAuthUser}>
        <ServiceDebuggingProvider>{children}</ServiceDebuggingProvider>
      </AuthBoundary>
    </QueryClientProvider>
  );
}

/** The bodies the page posted to its submit route (the GoWe submission). */
const submissions: Record<string, unknown>[] = [];

function rerun(job: Record<string, unknown>) {
  sessionStorage.setItem("vp-rerun", JSON.stringify(job));
  window.history.replaceState({}, "", "/?rerun_key=vp-rerun");
}

/** A valid homodimer (two identical 45-residue chains), what a rerun's saved structure reads as. */
const dimerPdb = ["A", "B"]
  .flatMap((chain) =>
    Array.from(
      { length: 45 },
      (_, index) =>
        `ATOM      1  CA  ALA ${chain}${String(index + 1).padStart(4)}       0.000   0.000   0.000  1.00  0.00           C`,
    ),
  )
  .concat("END")
  .join("\n");

const rerunJob = {
  structure: "/testuser/home/3ft7.pdb",
  sample: "3ft7",
  output_path: "/testuser/home/out",
  output_file: "vaxpipe-3ft7",
};

const licenceLabel = /RosettaCommons academic licence/i;
const launchLabel = /submit mutations/i;
const nextLabel = /^Next/;

type User = ReturnType<typeof userEvent.setup>;

/** The five stage nodes on the canvas; their names start with the step number. */
const step = {
  structure: /Structure$/,
  sampling: /Sampling lanes$/,
  consensus: /Consensus$/,
  energy: /Rosetta energy$/,
  review: /Review & launch$/,
};

async function openStep(user: User, name: RegExp) {
  await user.click(await screen.findByRole("button", { name }));
}

/** Presses Next until it is gone (the last step) or held back by an invalid step, which walks through every step the form allows. */
async function continueThroughSteps(user: User) {
  let next = await screen.findByRole("button", { name: nextLabel });
  await waitFor(() => {
    expect(next).toBeEnabled();
  });
  for (;;) {
    await user.click(next);
    const following = screen.queryByRole("button", { name: nextLabel });
    if (!following || following.hasAttribute("disabled")) return;
    next = following;
  }
}

/** Walks every step of a rerun, ticks the licence on the last one and returns Launch. */
async function readyToLaunch(user: User) {
  await continueThroughSteps(user);
  await user.click(screen.getByRole("checkbox", { name: licenceLabel }));
  const launch = screen.getByRole("button", { name: launchLabel });
  await waitFor(() => {
    expect(launch).toBeEnabled();
  });
  return launch;
}

/** The "200 × 3 = 600 jobs" line on the sampling card, whose parts sit in separate nodes. */
function jobsLine(text: string) {
  return screen.getByText((_, element) => element?.textContent === text);
}

describe("Vaxpipe page", () => {
  beforeEach(() => {
    stubMatchMedia();
    // jsdom has no layout, so no scrolling: a blocker line scrolls its field into view.
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    submissions.length = 0;
    sessionStorage.clear();
    window.history.replaceState({}, "", "/");
    server.use(
      // A rerun's saved structure goes through the structure check.
      http.get("*/api/workspace/preview/*", () => new HttpResponse(dimerPdb)),
      http.post("*/api/services/workspace", async ({ request }) => {
        const body = (await request.json()) as { method?: string };
        if (body.method === "Workspace.get") return workspaceObjectNotFound();
        return HttpResponse.json([[]]);
      }),
      http.post("*/api/vaxpipe/submissions", async ({ request }) => {
        submissions.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ success: true, job: [{ id: "sub_1" }] });
      }),
    );
  });

  it("starts with every step still to be looked at, even for a rerun", async () => {
    rerun(rerunJob);
    render(<VaxpipePage />, { wrapper: Providers });

    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
        "3ft7",
      );
    });
    expect(screen.getByText("0 of 5 steps complete")).toBeVisible();
    expect(screen.queryByRole("button", { name: launchLabel })).toBeNull();
  });

  it("blocks Launch until the Rosetta licence is acknowledged", async () => {
    rerun(rerunJob);
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
        "3ft7",
      );
    });

    await continueThroughSteps(user);
    const launch = screen.getByRole("button", { name: launchLabel });
    expect(launch).toBeDisabled();
    // Everything else is filled in and looked at, so the licence alone is the gate.
    expect(
      screen.getByText("One thing left before you can submit"),
    ).toBeVisible();
    expect(submissions).toHaveLength(0);

    await user.click(screen.getByRole("checkbox", { name: licenceLabel }));
    await waitFor(() => {
      expect(launch).toBeEnabled();
    });
    expect(screen.queryByText(/before you can submit/)).toBeNull();
  });

  it("does not list the output name as a thing left while its check is under way", async () => {
    rerun(rerunJob);
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
        "3ft7",
      );
    });
    const launch = await readyToLaunch(user);

    await user.type(screen.getByRole("textbox", { name: "Output Name" }), "2");

    // Typing starts a check: the field says so, and nothing else pops up.
    expect(screen.getByText("Checking name availability...")).toBeVisible();
    expect(launch).toBeDisabled();
    expect(screen.queryByText(/before you can submit/)).toBeNull();
    await waitFor(() => {
      expect(launch).toBeEnabled();
    });
    expect(screen.queryByText(/before you can submit/)).toBeNull();
  });

  it("does not list anything as left while the run is being submitted", async () => {
    rerun(rerunJob);
    let finish: (() => void) | undefined;
    const answered = new Promise<void>((resolve) => {
      finish = resolve;
    });
    server.use(
      http.post("*/api/vaxpipe/submissions", async () => {
        await answered;
        return HttpResponse.json({ success: true, job: [{ id: "sub_1" }] });
      }),
    );
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
        "3ft7",
      );
    });

    await user.click(await readyToLaunch(user));

    // The form is busy, so Submit is off, but nothing is missing.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: launchLabel })).toBeDisabled();
    });
    expect(screen.queryByText(/before you can submit/)).toBeNull();
    expect(screen.queryByText(/not available yet/)).toBeNull();

    finish?.();
    await waitFor(() => {
      expect(screen.getByText("0 of 5 steps complete")).toBeVisible();
    });
  });

  it("lists the output name as a thing left once the check finds it taken", async () => {
    rerun(rerunJob);
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
        "3ft7",
      );
    });
    const launch = await readyToLaunch(user);
    server.use(
      http.post("*/api/services/workspace", () =>
        HttpResponse.json({ result: [[["taken"]]] }),
      ),
    );

    await user.type(screen.getByRole("textbox", { name: "Output Name" }), "2");

    expect(
      await screen.findByText("The output name is not available yet"),
    ).toBeVisible();
    expect(launch).toBeDisabled();
  });

  it("lists what is missing before launch, each with a way to its step", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await openStep(user, step.review);

    expect(screen.getByText("5 things left before you can submit")).toBeVisible();
    expect(screen.getByRole("button", { name: launchLabel })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /Choose a structure/ }));
    expect(
      screen.getByRole("heading", { name: "Input structure" }),
    ).toBeVisible();
  });

  it("marks each design method invalid when none is on", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await openStep(user, step.sampling);
    const methods = ["ESM", "ProteinMPNN", "Interface design"].map((name) =>
      screen.getByRole("switch", { name }),
    );
    methods.forEach((method) => {
      expect(method).not.toHaveAttribute("aria-invalid");
    });

    for (const method of methods) {
      await user.click(method);
    }

    expect(
      await screen.findByText("Select at least one design method"),
    ).toBeVisible();
    methods.forEach((method) => {
      expect(method).toHaveAttribute("aria-invalid", "true");
    });
    expect(screen.getByRole("button", { name: nextLabel })).toBeDisabled();
  });

  it("submits the legacy defaults for a rerun structure, without the licence flag", async () => {
    rerun(rerunJob);
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });

    await user.click(await readyToLaunch(user));
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });

    expect(submissions[0]).toEqual({
      structure: "/testuser/home/3ft7.pdb",
      sample: "3ft7",
      variants: ["esm", "pmpnn", "indes"],
      iterations: 200,
      mutations: 20,
      nstruct: 20,
      chain: "A",
      relax_seed: 1,
      seed_offset: 0,
      control_seed: 1,
      mutation_list_mode: "per_mutation",
      control_mode: "per_mutation",
      output_path: "/testuser/home/out",
      output_file: "vaxpipe-3ft7",
    });
  });

  it("keeps the filled form when the submit fails, so Launch can be pressed again", async () => {
    rerun(rerunJob);
    let attempts = 0;
    server.use(
      http.post("*/api/vaxpipe/submissions", async ({ request }) => {
        submissions.push((await request.json()) as Record<string, unknown>);
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(
            {
              error:
                "GoWe refused the submission: workflow vaxpipe is disabled.",
            },
            { status: 502 },
          );
        }
        return HttpResponse.json({ success: true, job: [{ id: "sub_1" }] });
      }),
    );
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Sample name" })).toHaveValue(
        "3ft7",
      );
    });

    const launch = await readyToLaunch(user);
    await user.click(launch);
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });

    // Nothing was reset: the licence is still ticked, every step is still done, and Launch works again.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: launchLabel })).toBeEnabled();
    });
    expect(screen.getByRole("checkbox", { name: licenceLabel })).toBeChecked();
    expect(screen.queryByText("0 of 5 steps complete")).toBeNull();

    await user.click(screen.getByRole("button", { name: launchLabel }));
    await waitFor(() => {
      expect(submissions).toHaveLength(2);
    });
    expect(submissions[1]).toEqual(submissions[0]);
    expect(submissions[1]).toEqual(
      expect.objectContaining({ structure: "/testuser/home/3ft7.pdb", sample: "3ft7" }),
    );
  });

  it("reopens past numeric and mode settings from a rerun", async () => {
    rerun({
      ...rerunJob,
      iterations: "150",
      mutations: "10",
      variants: ["esm", "indes"],
      control_mode: "once_per_run",
    });
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });

    await openStep(user, step.sampling);
    expect(screen.getByRole("textbox", { name: "Iterations" })).toHaveValue(
      "150",
    );
    expect(screen.getByRole("switch", { name: "ProteinMPNN" })).not.toBeChecked();

    await user.click(await readyToLaunch(user));
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]).toEqual(
      expect.objectContaining({
        iterations: 150,
        mutations: 10,
        variants: ["esm", "indes"],
        control_mode: "once_per_run",
      }),
    );
  });

  it("keeps each reproducibility option with the step it belongs to, and submits what they set", async () => {
    rerun(rerunJob);
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    const next = () =>
      user.click(screen.getByRole("button", { name: nextLabel }));

    await openStep(user, step.sampling);
    const offset = screen.getByRole("textbox", { name: "Seed offset" });
    expect(offset).toHaveValue("0");
    await user.clear(offset);
    await user.type(offset, "5");
    await next();

    const listMode = screen.getByRole("combobox", {
      name: "Mutation list mode",
    });
    expect(listMode).toHaveTextContent("One task per mutation (reference)");
    await user.click(listMode);
    await user.click(
      await screen.findByRole("option", { name: "Batched (optimised)" }),
    );
    expect(listMode).toHaveTextContent("Batched (optimised)");
    await next();

    expect(screen.getByRole("textbox", { name: "Relax seed" })).toHaveValue("1");
    expect(screen.getByRole("textbox", { name: "Control seed" })).toHaveValue(
      "1",
    );
    expect(screen.getByRole("combobox", { name: "Control mode" })).toBeVisible();

    await user.click(await readyToLaunch(user));
    await waitFor(() => {
      expect(submissions).toHaveLength(1);
    });
    expect(submissions[0]).toEqual(
      expect.objectContaining({
        seed_offset: 5,
        relax_seed: 1,
        control_seed: 1,
        mutation_list_mode: "batched",
        control_mode: "per_mutation",
      }),
    );
  });

  it("shows the defaults again in boxes that were emptied when the run is started over", async () => {
    const user = userEvent.setup();
    render(<VaxpipePage />, { wrapper: Providers });
    const boxes = [
      [step.sampling, "Iterations"],
      [step.consensus, "Mutations"],
      [step.energy, "Structures per mutation"],
    ] as const;
    for (const [stage, name] of boxes) {
      await openStep(user, stage);
      const box = screen.getByRole("textbox", { name });
      await user.clear(box);
      expect(box).toHaveValue("");
    }

    await openStep(user, step.review);
    await user.click(screen.getByRole("button", { name: "Start over" }));

    // Starting over goes back to the first step, with every box on its default.
    expect(
      await screen.findByRole("heading", { name: "Input structure" }),
    ).toBeVisible();
    await openStep(user, step.sampling);
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Iterations" })).toHaveValue(
        "200",
      );
    });
    expect(jobsLine("200 × 3 = 600 jobs")).toBeVisible();
    await openStep(user, step.consensus);
    expect(screen.getByRole("textbox", { name: "Mutations" })).toHaveValue("20");
    await openStep(user, step.energy);
    expect(
      screen.getByRole("textbox", { name: "Structures per mutation" }),
    ).toHaveValue("20");
    expect(screen.queryByText(/must be a whole number/)).toBeNull();
  });

  describe("output fields", () => {
    it("draws the output name in its error state for a name the schema rejects", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await openStep(user, step.review);
      const name = await screen.findByRole("textbox", { name: "Output Name" });

      await user.type(name, "a/b");
      expect(
        await screen.findByText('Output name cannot contain "/"'),
      ).toBeVisible();
      expect(name).toHaveAttribute("aria-invalid", "true");

      await user.clear(name);
      await user.type(name, ".hidden");
      expect(
        await screen.findByText(/Output name cannot start with "\."/),
      ).toBeVisible();
      expect(name).toHaveAttribute("aria-invalid", "true");

      await user.clear(name);
      await user.type(name, "fine-name");
      await waitFor(() => {
        expect(name).not.toHaveAttribute("aria-invalid", "true");
      });
    });
  });

  describe("numeric fields", () => {
    const iterationsMessage =
      "Iterations must be a whole number between 1 and 500";

    it("keeps an emptied box empty, reports its range and holds Next back", async () => {
      rerun(rerunJob);
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await openStep(user, step.sampling);
      expect(screen.getByRole("button", { name: nextLabel })).toBeEnabled();

      const iterations = screen.getByRole("textbox", { name: "Iterations" });
      await user.clear(iterations);
      await user.tab();

      expect(iterations).toHaveValue("");
      expect(iterations).toHaveAttribute("aria-invalid", "true");
      expect(await screen.findByText(iterationsMessage)).toBeVisible();
      expect(screen.getByRole("button", { name: nextLabel })).toBeDisabled();
      expect(screen.getByText("Finish this step to continue.")).toBeVisible();
      expect(jobsLine("— × 3 = — jobs")).toBeVisible();

      await user.type(iterations, "150");
      await waitFor(() => {
        expect(screen.queryByText(iterationsMessage)).toBeNull();
      });
      expect(iterations).toHaveValue("150");
      expect(screen.getByRole("button", { name: nextLabel })).toBeEnabled();
      expect(jobsLine("150 × 3 = 450 jobs")).toBeVisible();
    });

    it("says why an emptied seed box blocks the run and leads back to it", async () => {
      rerun(rerunJob);
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await readyToLaunch(user);
      await openStep(user, step.energy);

      const seed = screen.getByRole("textbox", { name: "Relax seed" });
      await user.clear(seed);

      expect(seed).toHaveValue("");
      expect(seed).toHaveAttribute("aria-invalid", "true");
      expect(await screen.findByText("Seed must be a whole number")).toBeVisible();
      expect(screen.getByRole("button", { name: nextLabel })).toBeDisabled();
      expect(screen.getByText("Finish this step to continue.")).toBeVisible();

      // Left empty, the seed is a thing left on Review, with Submit held back.
      await openStep(user, step.review);
      const line = screen.getByRole("button", {
        name: /Relax seed must be a whole number, 0 or greater/,
      });
      expect(screen.getByText("One thing left before you can submit")).toBeVisible();
      expect(screen.getByRole("button", { name: launchLabel })).toBeDisabled();

      await user.click(line);
      expect(
        screen.getByRole("heading", { name: "Rosetta energy", level: 2 }),
      ).toBeVisible();
      const outlined = document.querySelector("[data-attention]");
      expect(outlined).toHaveTextContent("Relax seed");
      expect(screen.getByRole("textbox", { name: "Relax seed" })).toHaveFocus();
    });

    it("holds Sampling back for an emptied seed offset and names it", async () => {
      rerun(rerunJob);
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await readyToLaunch(user);
      await openStep(user, step.sampling);

      await user.clear(screen.getByRole("textbox", { name: "Seed offset" }));

      expect(await screen.findByText("Seed must be a whole number")).toBeVisible();
      expect(screen.getByRole("button", { name: nextLabel })).toBeDisabled();
      await openStep(user, step.review);
      expect(
        screen.getByRole("button", {
          name: /Seed offset must be a whole number, 0 or greater/,
        }),
      ).toBeVisible();
      expect(screen.getByRole("button", { name: launchLabel })).toBeDisabled();
    });

    it("shows the range message for a value past the maximum", async () => {
      const user = userEvent.setup();
      render(<VaxpipePage />, { wrapper: Providers });
      await openStep(user, step.sampling);

      const iterations = screen.getByRole("textbox", { name: "Iterations" });
      await user.clear(iterations);
      await user.type(iterations, "600");

      expect(iterations).toHaveValue("600");
      expect(await screen.findByText(iterationsMessage)).toBeVisible();

      // Leaving the box neither clamps it to 500 nor drops the message.
      await user.tab();
      expect(iterations).toHaveValue("600");
      expect(screen.getByText(iterationsMessage)).toBeVisible();
      expect(screen.getByText("Finish this step to continue.")).toBeVisible();
    });
  });
});
