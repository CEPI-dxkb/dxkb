import { render, screen } from "@testing-library/react";
import {
  JobStatusAnnouncement,
  JobStatusBadge,
  jobStatusLabel,
} from "../job-status-badge";

describe("JobStatusBadge", () => {
  it.each([
    ["completed", "Completed"],
    ["failed", "Failed"],
    ["running", "Running"],
    ["queued", "Queued"],
    ["init", "Queued"],
    ["cancelled", "Cancelled"],
  ])("names a %s job %s, read as the job's status", (status, label) => {
    const { container } = render(<JobStatusBadge status={status} />);

    expect(container).toHaveTextContent(`Job status: ${label}`);
    expect(screen.getByText("Job status:")).toHaveClass("sr-only");
  });

  it("is not a live region: the page announces a change through its one JobStatusAnnouncement", () => {
    render(<JobStatusBadge status="running" />);

    expect(screen.queryByRole("status")).toBeNull();
    expect(document.querySelector("[aria-live]")).toBeNull();
  });

  it("shows a status the app does not know as it is, with a question-mark icon", () => {
    const { container } = render(<JobStatusBadge status="suspended" />);

    expect(container).toHaveTextContent("Job status: suspended");
    const icon = container.querySelector("svg");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon).toHaveClass("lucide-circle-question-mark");
  });

  it("draws the status icon in its status colour, hidden from a screen reader", () => {
    const { container } = render(<JobStatusBadge status="completed" />);

    const icon = container.querySelector("svg");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon).toHaveClass("text-success");
  });

  it("keeps a neutral box that fits the line it sits in", () => {
    const { container } = render(<JobStatusBadge status="completed" />);

    expect(container.firstElementChild).toHaveClass(
      "flex",
      "shrink-0",
      "self-center",
    );
  });

  it("takes the caller's spacing on its one span, keeping the neutral box", () => {
    const { container } = render(
      <JobStatusBadge status="completed" className="ml-1" />,
    );

    expect(container.children).toHaveLength(1);
    expect(container.firstElementChild).toHaveClass(
      "ml-1",
      "flex",
      "shrink-0",
      "self-center",
    );
  });
});

describe("jobStatusLabel", () => {
  it("gives a known status its label and an unknown one as it is", () => {
    expect(jobStatusLabel("completed")).toBe("Completed");
    expect(jobStatusLabel("init")).toBe("Queued");
    expect(jobStatusLabel("teleported")).toBe("teleported");
  });
});

describe("JobStatusAnnouncement", () => {
  function region(): HTMLElement {
    return screen.getByRole("status");
  }

  it("is a visually hidden polite live region, empty for the status the page opens on", () => {
    render(<JobStatusAnnouncement status="completed" />);

    expect(region()).toHaveClass("sr-only");
    expect(region()).toBeEmptyDOMElement();
  });

  it("stays empty while the job loads and when its first status arrives", () => {
    const { rerender } = render(<JobStatusAnnouncement status={undefined} />);
    expect(region()).toBeEmptyDOMElement();

    rerender(<JobStatusAnnouncement status="running" />);

    expect(region()).toBeEmptyDOMElement();
  });

  it("says the new status when it changes, in the same region", () => {
    const { rerender } = render(<JobStatusAnnouncement status="running" />);
    const before = region();

    rerender(<JobStatusAnnouncement status="completed" />);

    expect(region()).toBe(before);
    expect(before).toHaveTextContent(/^Job status: Completed$/);
  });

  it("keeps saying each later status, an unknown one as it is", () => {
    const { rerender } = render(<JobStatusAnnouncement status={undefined} />);
    rerender(<JobStatusAnnouncement status="queued" />);
    rerender(<JobStatusAnnouncement status="running" />);
    expect(region()).toHaveTextContent(/^Job status: Running$/);

    rerender(<JobStatusAnnouncement status="teleported" />);

    expect(region()).toHaveTextContent(/^Job status: teleported$/);
  });

  it("does not say anything again for a render with the same status", () => {
    const { rerender } = render(<JobStatusAnnouncement status="running" />);

    rerender(<JobStatusAnnouncement status="running" />);

    expect(region()).toBeEmptyDOMElement();
  });
});
