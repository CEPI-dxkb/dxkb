import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { JobListItem } from "@/types/workspace";
import { JobsActionBar } from "../jobs-action-bar";

function jobWith(
  status: JobListItem["status"],
  extra: Partial<JobListItem> = {},
): JobListItem {
  return {
    id: "1",
    app: "GenomeAssembly2",
    status,
    submit_time: "2026-10-19T09:55:00Z",
    parameters: {},
    ...extra,
  } as unknown as JobListItem;
}

const tileNames = ["View", "Rerun", "Show folder", "Report issue", "Kill"];

function tile(name: string | RegExp) {
  return screen.getByRole("button", { name });
}

describe("JobsActionBar tiles", () => {
  it("lists every tile in sentence case, each disabled in place with its reason when nothing is selected", () => {
    render(<JobsActionBar selection={[]} onAction={vi.fn()} />);

    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(tileNames);
    for (const name of ["View", "Rerun", "Show folder"]) {
      expect(tile(name)).toHaveAttribute("aria-disabled", "true");
      expect(tile(name)).toHaveAccessibleDescription("Select one job");
    }
    expect(tile("Report issue")).toHaveAccessibleDescription("Coming soon");
    expect(tile("Kill")).toHaveAccessibleDescription(
      "Only queued or running jobs can be killed",
    );
  });

  it("offers View, Rerun and Show folder for one job with an output folder", async () => {
    const onAction = vi.fn();
    const job = jobWith("completed", { output_path: "/user/home" });
    render(<JobsActionBar selection={[job]} onAction={onAction} />);

    for (const name of ["View", "Rerun", "Show folder"]) {
      expect(tile(name)).not.toHaveAttribute("aria-disabled", "true");
      expect(tile(name)).not.toHaveAccessibleDescription();
    }
    await userEvent.click(tile("Show folder"));
    expect(onAction).toHaveBeenCalledWith("show", [job]);
  });

  it("says a job has no output folder yet", () => {
    render(<JobsActionBar selection={[jobWith("running")]} onAction={vi.fn()} />);

    expect(tile("Show folder")).toHaveAttribute("aria-disabled", "true");
    expect(tile("Show folder")).toHaveAccessibleDescription(
      "This job has no output folder yet",
    );
  });

  it("asks for one job when several are selected", () => {
    render(
      <JobsActionBar
        selection={[jobWith("running"), jobWith("queued", { id: "2" })]}
        onAction={vi.fn()}
      />,
    );

    expect(tile("View")).toHaveAccessibleDescription("Select one job");
    expect(tile("Rerun")).toHaveAccessibleDescription("Select one job");
  });

  it("keeps Report issue disabled, and a blocked tile runs nothing", async () => {
    const onAction = vi.fn();
    render(<JobsActionBar selection={[jobWith("failed")]} onAction={onAction} />);

    expect(tile("Report issue")).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(tile("Report issue"));
    await userEvent.click(tile("Kill"));
    expect(onAction).not.toHaveBeenCalled();
  });
});

describe("JobsActionBar kill", () => {
  it.each(["queued", "pending", "init", "running", "in-progress"] as const)(
    "is offered for a %s job, with its count",
    async (status) => {
      const onAction = vi.fn();
      const job = jobWith(status);
      render(<JobsActionBar selection={[job]} onAction={onAction} />);

      const kill = tile("Kill (1 selected)");
      expect(kill).not.toHaveAttribute("aria-disabled", "true");
      await userEvent.click(kill);
      expect(onAction).toHaveBeenCalledWith("kill", [job]);
    },
  );

  it.each(["completed", "failed", "deleted"] as const)(
    "is disabled with its reason for a %s job",
    (status) => {
      render(<JobsActionBar selection={[jobWith(status)]} onAction={vi.fn()} />);

      expect(tile("Kill")).toHaveAttribute("aria-disabled", "true");
      expect(tile("Kill")).toHaveAccessibleDescription(
        "Only queued or running jobs can be killed",
      );
    },
  );

  it("is disabled when one selected job is finished", () => {
    render(
      <JobsActionBar
        selection={[jobWith("pending"), jobWith("completed", { id: "2" })]}
        onAction={vi.fn()}
      />,
    );

    expect(tile("Kill")).toHaveAttribute("aria-disabled", "true");
  });

  it("counts every job it would stop", () => {
    render(
      <JobsActionBar
        selection={[jobWith("running"), jobWith("queued", { id: "2" })]}
        onAction={vi.fn()}
      />,
    );

    expect(tile("Kill (2 selected)")).not.toHaveAttribute("aria-disabled", "true");
  });

  it("shows the Kill tile as busy while its dialog loads, still enabled, and a press still runs", async () => {
    const onAction = vi.fn();
    const job = jobWith("running");
    render(
      <JobsActionBar
        selection={[job]}
        busyActionIds={["kill"]}
        onAction={onAction}
      />,
    );

    const kill = tile(/^Kill/);
    expect(kill).toHaveAttribute("aria-busy", "true");
    expect(kill).not.toHaveAttribute("aria-disabled", "true");
    expect(kill).not.toBeDisabled();
    await userEvent.click(kill);
    expect(onAction).toHaveBeenCalledWith("kill", [job]);
  });

  it("shows a spinner and blocks the tile while a kill is in flight", () => {
    render(
      <JobsActionBar
        selection={[jobWith("running")]}
        loadingActionIds={["kill"]}
        onAction={vi.fn()}
      />,
    );

    expect(tile(/^Kill/)).toHaveAttribute("aria-busy", "true");
    expect(tile(/^Kill/)).toHaveAttribute("aria-disabled", "true");
  });
});

describe("JobsActionBar for a run that is not a BV-BRC job", () => {
  const run = {
    ...jobWith("running"),
    app: "Vaxpipe",
    externalRun: { href: "/services/vaxpipe/runs/sub_1" },
  } satisfies JobListItem;

  // What Kill and View do for a run is decided by the Jobs browser and tested in
  // jobs-browser-vaxpipe.test.tsx; the bar only offers them.
  it("offers View, pointing at the run page, and Kill for a running run", () => {
    render(<JobsActionBar selection={[run]} onAction={vi.fn()} />);

    expect(tile("View")).not.toHaveAttribute("aria-disabled", "true");
    expect(tile("View")).toHaveAccessibleDescription("Open the Vaxpipe run page");
    expect(tile("Kill (1 selected)")).not.toHaveAttribute("aria-disabled", "true");
  });

  it("says a run cannot be rerun, since the runs list holds no parameters to refill the form from", () => {
    render(<JobsActionBar selection={[run]} onAction={vi.fn()} />);

    expect(tile("Rerun")).toHaveAttribute("aria-disabled", "true");
    expect(tile("Rerun")).toHaveAccessibleDescription(
      "Vaxpipe runs cannot be rerun here",
    );
  });

  it("keeps Show folder disabled, since the list gives a run no output folder", () => {
    render(<JobsActionBar selection={[run]} onAction={vi.fn()} />);

    expect(tile("Show folder")).toHaveAccessibleDescription(
      "This job has no output folder yet",
    );
  });
});

describe("JobsActionBar intent", () => {
  it.each(["pointerEnter", "focus"] as const)(
    "reports the Kill tile's %s, so its dialog can load before the press",
    async (event) => {
      const onActionIntent = vi.fn();
      render(
        <JobsActionBar
          selection={[jobWith("running")]}
          onAction={vi.fn()}
          onActionIntent={onActionIntent}
        />,
      );

      const { fireEvent } = await import("@testing-library/react");
      fireEvent[event](tile("Kill (1 selected)"));

      expect(onActionIntent).toHaveBeenCalledWith("kill");
    },
  );

  it("reports nothing for a blocked Kill tile", async () => {
    const onActionIntent = vi.fn();
    render(
      <JobsActionBar
        selection={[jobWith("completed")]}
        onAction={vi.fn()}
        onActionIntent={onActionIntent}
      />,
    );

    const { fireEvent } = await import("@testing-library/react");
    fireEvent.pointerEnter(tile("Kill"));
    fireEvent.focus(tile("Kill"));

    expect(onActionIntent).not.toHaveBeenCalled();
  });
});
