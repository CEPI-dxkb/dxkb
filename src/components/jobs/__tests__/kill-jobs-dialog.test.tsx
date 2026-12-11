import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { JobListItem } from "@/types/workspace";
import { KillJobsDialog } from "../kill-jobs-dialog";

function runningJob(id: string, outputFile?: string): JobListItem {
  return {
    id,
    app: "GenomeAssembly2",
    status: "running",
    submit_time: "2026-12-09T09:55:00Z",
    parameters: outputFile ? { output_file: outputFile } : {},
  } as unknown as JobListItem;
}

describe("KillJobsDialog", () => {
  it("names the one job it will stop, and Kill confirms", async () => {
    const onConfirm = vi.fn();
    render(
      <KillJobsDialog
        jobs={[runningJob("24069866", "my assembly")]}
        open
        onOpenChange={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    const dialog = screen.getByRole("alertdialog", { name: "Kill this job?" });
    expect(dialog).toHaveAccessibleDescription(
      "my assembly will stop and cannot be resumed.",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Kill" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("names a job with no output name by its id", () => {
    render(
      <KillJobsDialog
        jobs={[runningJob("24069866")]}
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("alertdialog", { name: "Kill this job?" }),
    ).toHaveAccessibleDescription("Job 24069866 will stop and cannot be resumed.");
  });

  it("counts several jobs", () => {
    render(
      <KillJobsDialog
        jobs={[runningJob("24069866"), runningJob("24068242")]}
        open
        onOpenChange={vi.fn()}
        onConfirm={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("alertdialog", { name: "Kill 2 jobs?" }),
    ).toHaveAccessibleDescription("These 2 jobs will stop and cannot be resumed.");
  });

  it("closes on Cancel without confirming", async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <KillJobsDialog
        jobs={[runningJob("24069866")]}
        open
        onOpenChange={onOpenChange}
        onConfirm={onConfirm}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
