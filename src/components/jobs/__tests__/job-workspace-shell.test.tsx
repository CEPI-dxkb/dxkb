import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { server } from "@/test-helpers/msw-server";
import {
  codeMirrorText,
  findCodeMirrorText,
} from "@/test-helpers/codemirror-text";
import { createQueryClientWrapper } from "@/test-helpers/react";
import type { JobListItem } from "@/types/workspace";

const searchParamsRef = { current: new URLSearchParams() };

vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParamsRef.current,
}));
vi.mock("@tanstack/react-hotkeys", () => ({ useHotkey: vi.fn() }));

import {
  JobWorkspaceShell,
  type JobWorkspaceResults,
} from "../job-workspace-shell";

const stdoutUrl = "/api/services/app-service/jobs/123/stdout";
const stderrUrl = "/api/services/app-service/jobs/123/stderr";

const hits: JobWorkspaceResults = { key: "hits", label: "Hits", icon: "hits" };

function task(overrides: Partial<JobListItem> = {}): JobListItem {
  return {
    id: "123",
    app: "Homology",
    status: "completed",
    submit_time: "2026-11-25T10:00:00Z",
    start_time: "2026-11-25T10:01:00Z",
    completed_time: "2026-11-25T10:02:05Z",
    owner: "user@bvbrc",
    parameters: { output_path: "/user@bvbrc/home", output_file: "blast1" },
    ...overrides,
  };
}

/** Counts the output requests, so a test can tell whether the Logs view has mounted. */
function serveLogs() {
  const requests = { stdout: 0, stderr: 0 };
  server.use(
    http.get(stdoutUrl, () => {
      requests.stdout += 1;
      return new HttpResponse("Searching 10 queries\n", {
        headers: { "Content-Type": "text/plain" },
      });
    }),
    http.get(stderrUrl, () => {
      requests.stderr += 1;
      return new HttpResponse("", { headers: { "Content-Type": "text/plain" } });
    }),
  );
  return requests;
}

function renderShell(
  props: {
    results?: JobWorkspaceResults;
    facts?: readonly string[];
    children?: ReactNode;
  } = {},
) {
  return render(
    <JobWorkspaceShell
      task={task()}
      results={props.results ?? hits}
      facts={props.facts}
    >
      {props.children ?? <input aria-label="Hit filter" />}
    </JobWorkspaceShell>,
    { wrapper: createQueryClientWrapper() },
  );
}

function rail() {
  return screen.getByRole("navigation", { name: "Job views" });
}

function railButton(name: string) {
  return within(rail()).getByRole("button", { name });
}

/**
 * The section a view sits in. It is `hidden` while another view shows, and a hidden element has no accessible name, so
 * a role query cannot find it by name.
 */
function section(name: string): HTMLElement {
  const element = document.querySelector(`section[aria-label="${name}"]`);
  if (!(element instanceof HTMLElement)) throw new Error(`No ${name} section`);
  return element;
}

const viewNames = /^(Hits|Logs|Job details)$/;

beforeEach(() => {
  searchParamsRef.current = new URLSearchParams();
  window.history.replaceState(null, "", "/jobs/123");
  serveLogs();
});

describe("JobWorkspaceShell", () => {
  it("opens on the results view, which the rail marks as current", () => {
    renderShell();

    expect(railButton("Hits")).toHaveAttribute("aria-current", "page");
    expect(railButton("Logs")).not.toHaveAttribute("aria-current");
    expect(railButton("Job details")).not.toHaveAttribute("aria-current");
    expect(section("Hits")).not.toHaveAttribute("hidden");
    expect(section("Logs")).toHaveAttribute("hidden");
    expect(section("Job details")).toHaveAttribute("hidden");
  });

  it("names the rail Job views, with the results first, then Logs and Job details", () => {
    renderShell();

    expect(
      within(rail())
        .getAllByRole("button", { name: viewNames })
        .map((button) => button.textContent),
    ).toEqual(["Hits", "Logs", "Job details"]);
  });

  it("takes the rail's icons from the view icons registry", () => {
    renderShell();

    expect(railButton("Hits").querySelector("svg")).toHaveClass(
      "lucide-list-checks",
    );
    expect(railButton("Logs").querySelector("svg")).toHaveClass(
      "lucide-scroll-text",
    );
    expect(railButton("Job details").querySelector("svg")).toHaveClass(
      "lucide-blocks",
    );
  });

  it("shows the job's header over the views, with the app's facts after the job id", () => {
    renderShell({ facts: ["blastn"] });

    expect(
      screen.getByRole("heading", { level: 1, name: "blast1" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent(
      /Job 123.*blastn.*Finished/,
    );
  });

  it("renders the children in the results view's section", () => {
    renderShell();

    expect(
      within(section("Hits")).getByRole("textbox", { name: "Hit filter" }),
    ).toBeInTheDocument();
  });

  describe("choosing a view", () => {
    it("shows Logs and writes ?tab=logs without reloading the page", async () => {
      const user = userEvent.setup();
      renderShell();

      await user.click(railButton("Logs"));

      expect(railButton("Logs")).toHaveAttribute("aria-current", "page");
      expect(section("Logs")).not.toHaveAttribute("hidden");
      expect(section("Hits")).toHaveAttribute("hidden");
      expect(window.location.pathname).toBe("/jobs/123");
      expect(window.location.search).toBe("?tab=logs");
    });

    it("shows Job details and writes ?tab=details", async () => {
      const user = userEvent.setup();
      renderShell();

      await user.click(railButton("Job details"));

      expect(railButton("Job details")).toHaveAttribute("aria-current", "page");
      expect(section("Job details")).not.toHaveAttribute("hidden");
      expect(window.location.search).toBe("?tab=details");
    });

    it("leaves ?tab= out when the results view is chosen again", async () => {
      const user = userEvent.setup();
      renderShell();
      await user.click(railButton("Logs"));
      expect(window.location.search).toBe("?tab=logs");

      await user.click(railButton("Hits"));

      expect(window.location.search).toBe("");
      expect(section("Hits")).not.toHaveAttribute("hidden");
    });

    it("keeps the other query parameters and the hash", async () => {
      const user = userEvent.setup();
      window.history.replaceState(null, "", "/jobs/123?q=abc#top");
      renderShell();

      await user.click(railButton("Logs"));
      expect(window.location.search).toBe("?q=abc&tab=logs");
      expect(window.location.hash).toBe("#top");

      await user.click(railButton("Hits"));
      expect(window.location.search).toBe("?q=abc");
    });

    it("replaces the history entry rather than adding one", async () => {
      const user = userEvent.setup();
      const before = window.history.length;
      renderShell();

      await user.click(railButton("Logs"));
      await user.click(railButton("Job details"));

      expect(window.history.length).toBe(before);
    });
  });

  describe("the address the page opens on", () => {
    it("opens Logs for ?tab=logs, and mounts them", async () => {
      searchParamsRef.current = new URLSearchParams("tab=logs");
      renderShell();

      expect(railButton("Logs")).toHaveAttribute("aria-current", "page");
      expect(section("Logs")).not.toHaveAttribute("hidden");
      expect(section("Hits")).toHaveAttribute("hidden");
      expect(
        codeMirrorText(await findCodeMirrorText("Standard output log")),
      ).toContain("Searching 10 queries");
    });

    it("opens Job details for ?tab=details", () => {
      searchParamsRef.current = new URLSearchParams("tab=details");
      renderShell();

      expect(railButton("Job details")).toHaveAttribute("aria-current", "page");
      expect(section("Job details")).not.toHaveAttribute("hidden");
    });

    it("opens the results view for a tab it does not know", () => {
      searchParamsRef.current = new URLSearchParams("tab=bogus");
      renderShell();

      expect(railButton("Hits")).toHaveAttribute("aria-current", "page");
    });

    it("takes the results view's URL value from its key", async () => {
      const user = userEvent.setup();
      const alignments: JobWorkspaceResults = {
        key: "alignments",
        label: "Alignments",
        icon: "hits",
      };
      searchParamsRef.current = new URLSearchParams("tab=alignments");
      renderShell({ results: alignments });

      expect(railButton("Alignments")).toHaveAttribute("aria-current", "page");
      expect(section("Alignments")).not.toHaveAttribute("hidden");

      await user.click(railButton("Logs"));
      expect(window.location.search).toBe("?tab=logs");
      await user.click(railButton("Alignments"));
      expect(window.location.search).toBe("");
    });

    it("treats ?tab=hits as unknown when the results view has another key", () => {
      searchParamsRef.current = new URLSearchParams("tab=hits");
      renderShell({
        results: { key: "alignments", label: "Alignments", icon: "hits" },
      });

      expect(railButton("Alignments")).toHaveAttribute("aria-current", "page");
    });
  });

  describe("keeping the views mounted", () => {
    it("mounts the logs on their first visit only, so the outputs load when someone looks", async () => {
      const user = userEvent.setup();
      const requests = serveLogs();
      renderShell();

      expect(
        screen.queryByRole("tablist", { name: "Job logs", hidden: true }),
      ).toBeNull();
      expect(requests.stdout).toBe(0);
      expect(requests.stderr).toBe(0);

      await user.click(railButton("Logs"));

      expect(
        codeMirrorText(await findCodeMirrorText("Standard output log")),
      ).toContain("Searching 10 queries");
      expect(requests.stdout).toBeGreaterThan(0);
    });

    it("keeps the logs mounted after the reader moves on", async () => {
      const user = userEvent.setup();
      renderShell();
      await user.click(railButton("Logs"));
      await findCodeMirrorText("Standard output log");

      await user.click(railButton("Hits"));

      expect(section("Logs")).toHaveAttribute("hidden");
      expect(
        codeMirrorText(
          await findCodeMirrorText("Standard output log", { hidden: true }),
        ),
      ).toContain("Searching 10 queries");
    });

    it("keeps the results' own state across a visit to the other views", async () => {
      const user = userEvent.setup();
      renderShell();
      await user.type(
        screen.getByRole("textbox", { name: "Hit filter" }),
        "abc",
      );

      await user.click(railButton("Logs"));
      await user.click(railButton("Job details"));
      await user.click(railButton("Hits"));

      expect(screen.getByRole("textbox", { name: "Hit filter" })).toHaveValue(
        "abc",
      );
    });

    it("mounts Job details from the start, so a switch to it has no wait", () => {
      renderShell();

      expect(
        within(section("Job details")).getByText("Parameters"),
      ).toBeInTheDocument();
    });

    it("hides the results with the hidden attribute while another view shows", async () => {
      const user = userEvent.setup();
      renderShell();

      await user.click(railButton("Job details"));

      expect(
        screen.queryByRole("textbox", { name: "Hit filter" }),
      ).toBeNull();
      expect(
        screen.getByRole("textbox", { name: "Hit filter", hidden: true }),
      ).toBeInTheDocument();
      expect(section("Hits")).toHaveAttribute("hidden");
    });
  });

  describe("the rail's keyboard", () => {
    it("moves focus down and up between the views, stopping at the ends, and keeps the keys from scrolling the page", async () => {
      const user = userEvent.setup();
      renderShell();
      railButton("Hits").focus();

      // `fireEvent` returns false when a handler called `preventDefault`.
      expect(fireEvent.keyDown(railButton("Hits"), { key: "ArrowDown" })).toBe(false);
      expect(railButton("Logs")).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(railButton("Job details")).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(railButton("Job details")).toHaveFocus();

      await user.keyboard("{ArrowUp}");
      expect(railButton("Logs")).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(railButton("Hits")).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(railButton("Hits")).toHaveFocus();
    });

    it("jumps to the first and last views with Home and End", async () => {
      const user = userEvent.setup();
      renderShell();
      railButton("Logs").focus();

      await user.keyboard("{End}");
      expect(railButton("Job details")).toHaveFocus();
      await user.keyboard("{Home}");
      expect(railButton("Hits")).toHaveFocus();
    });

    it("moves focus without opening a view, and Enter opens the one in focus", async () => {
      const user = userEvent.setup();
      renderShell();
      railButton("Hits").focus();

      await user.keyboard("{ArrowDown}");
      expect(railButton("Hits")).toHaveAttribute("aria-current", "page");
      expect(window.location.search).toBe("");

      await user.keyboard("{Enter}");
      expect(railButton("Logs")).toHaveAttribute("aria-current", "page");
      expect(window.location.search).toBe("?tab=logs");
    });

    it("leaves the arrow keys alone when focus is not on a view", async () => {
      const user = userEvent.setup();
      renderShell();
      const collapse = screen.getByRole("button", { name: /Collapse view navigation/ });
      collapse.focus();

      expect(fireEvent.keyDown(collapse, { key: "ArrowDown" })).toBe(true);
      await user.keyboard("{ArrowDown}");

      expect(
        screen.getByRole("button", { name: /Collapse view navigation/ }),
      ).toHaveFocus();
    });
  });

  describe("the mobile nav", () => {
    it("opens a sheet with the same views", async () => {
      const user = userEvent.setup();
      renderShell();

      await user.click(screen.getByRole("button", { name: "Views: Hits" }));

      const sheet = screen.getByRole("dialog", { name: "Views" });
      expect(
        within(sheet)
          .getAllByRole("button", { name: viewNames })
          .map((button) => button.textContent),
      ).toEqual(["Hits", "Logs", "Job details"]);
      expect(within(sheet).getByRole("button", { name: "Hits" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });

    it("chooses a view as the rail does", async () => {
      const user = userEvent.setup();
      renderShell();
      await user.click(screen.getByRole("button", { name: "Views: Hits" }));

      await user.click(
        within(screen.getByRole("dialog", { name: "Views" })).getByRole(
          "button",
          { name: "Logs" },
        ),
      );

      expect(window.location.search).toBe("?tab=logs");
      expect(section("Logs")).not.toHaveAttribute("hidden");
      expect(
        screen.getByRole("button", { name: "Views: Logs" }),
      ).toBeInTheDocument();
    });
  });
});
