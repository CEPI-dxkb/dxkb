import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { buildFolderHref } from "@/components/navbars/workspace-nav-utils";
import type { VaxpipeRunSummary } from "@/lib/vaxpipe/gowe-types";

import { deliveredSnapshot, runError } from "../../__tests__/run-test-data";
import { ResultsDeliveryState } from "../results-delivery-state";

const folderHref = buildFolderHref("/e2e@bvbrc/home/Vaxpipe/sample-a");

function run(overrides: Partial<VaxpipeRunSummary> = {}): VaxpipeRunSummary {
  return deliveredSnapshot({ outputState: "uploading", ...overrides }).run;
}

function renderState(
  stage: "delivering" | "delivery-slow" | "delivery-failed",
  runOverrides: Partial<VaxpipeRunSummary> = {},
  refreshing = false,
) {
  const onRefresh = vi.fn();
  render(
    <ResultsDeliveryState
      stage={stage}
      run={run(runOverrides)}
      onRefresh={onRefresh}
      refreshing={refreshing}
    />,
  );
  return { onRefresh, user: userEvent.setup() };
}

describe("ResultsDeliveryState — delivering", () => {
  it("says the results are being uploaded when GoWe reports an upload, in a status region with a spinner", () => {
    renderState("delivering", { outputState: "uploading" });

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(
      "Run finished — uploading results to your workspace…",
    );
    expect(status.querySelector("svg.animate-spin")).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("claims no upload when GoWe reports no delivery state, which only means the files may still be arriving", () => {
    renderState("delivering", { outputState: null });

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(
      "Run finished — results may still be arriving in your workspace…",
    );
    expect(status).not.toHaveTextContent(/uploading/i);
    expect(status.querySelector("svg.animate-spin")).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("ResultsDeliveryState — delivery-slow", () => {
  it("warns that the upload is taking long, with a Refresh and the output folder", async () => {
    const { onRefresh, user } = renderState("delivery-slow");

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(
      "Results are taking longer than expected to upload",
    );
    expect(
      within(alert).getByRole("link", { name: "Open output folder" }),
    ).toHaveAttribute("href", folderHref);

    await user.click(within(alert).getByRole("button", { name: "Refresh" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("disables Refresh while the run is being read", () => {
    renderState("delivery-slow", {}, true);

    expect(screen.getByRole("button", { name: "Refresh" })).toBeDisabled();
  });

  it("offers no folder link when GoWe reported no destination", () => {
    renderState("delivery-slow", { outputDestination: null });

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
  });
});

describe("ResultsDeliveryState — delivery-failed", () => {
  it("shows GoWe's own message, what may still be there and the output folder, and no Refresh", () => {
    renderState("delivery-failed", {
      state: "FAILED",
      normalizedState: "FAILED",
      outputState: "upload_failed",
      error: runError({
        code: "OUTPUT_STAGING_FAILED",
        message: "upload to ws:///e2e@bvbrc/home failed: quota exceeded",
        stepId: null,
        taskId: null,
        exitCode: null,
        stderr: null,
      }),
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Results could not be delivered");
    expect(
      within(alert).getByText(
        "upload to ws:///e2e@bvbrc/home failed: quota exceeded",
      ),
    ).toBeInTheDocument();
    expect(
      within(alert).getByText(
        /The workflow itself may have finished; some files may be in the output folder/,
      ),
    ).toBeInTheDocument();
    expect(
      within(alert).getByRole("link", { name: "Open output folder" }),
    ).toHaveAttribute("href", folderHref);
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
  });

  it("says so when GoWe gave no message, rather than inventing one", () => {
    renderState("delivery-failed", { outputState: "upload_failed", error: null });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("GoWe did not report a reason");
    expect(alert).toHaveTextContent("Results could not be delivered");
  });
});
