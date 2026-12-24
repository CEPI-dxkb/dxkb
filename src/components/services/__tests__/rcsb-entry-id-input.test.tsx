import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { useState } from "react";

import { RcsbEntryIdInput } from "@/components/services/rcsb-entry-id-input";
import { keywordDebounceMs } from "@/hooks/use-debounced-draft";
import { rcsbEntryIdsUrl } from "@/lib/rcsb/entry-ids-server";
import { noop } from "@/lib/utils";
import { server } from "@/test-helpers/msw-server";
import { rcsbEntryIdHandlers } from "@/test-helpers/rcsb-entry-ids";
import { createQueryClientHarness } from "@/test-helpers/react";
import { settleBackgroundWork } from "@/test-helpers/settle";
import { neverRespond } from "@/test-helpers/upstream-failures";

/** 45 IDs: 1A00..1A44, so the first page is 20 and three pages in all. */
const manyIds = Array.from(
  { length: 45 },
  (_, index) => `1A${String(index).padStart(2, "0")}`,
);

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  const [queryClient] = useState(() => createQueryClientHarness().queryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <RcsbEntryIdInput
        id="pdb_id"
        label="PDB ID"
        value={value}
        onValueChange={setValue}
      />
    </QueryClientProvider>
  );
}

function box() {
  return screen.getByRole("combobox", { name: "PDB ID" });
}

function optionTexts() {
  return screen.getAllByRole("option").map((option) => option.textContent);
}

describe("RcsbEntryIdInput", () => {
  beforeEach(() => {
    server.use(...rcsbEntryIdHandlers(manyIds));
  });

  it("opens a list of IDs when the box is clicked", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());

    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(0, 20));
    });
    expect(screen.getByText("1–20 of 45")).toBeVisible();
  });

  it("opens the list when the box takes focus from the keyboard", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.tab();

    expect(box()).toHaveFocus();
    await waitFor(() => {
      expect(screen.getAllByRole("option")).toHaveLength(20);
    });
  });

  it("narrows the list to the IDs that start with what is typed, in upper case", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());
    await user.type(box(), "1a4");

    expect(box()).toHaveValue("1A4");
    await waitFor(() => {
      expect(optionTexts()).toEqual(["1A40", "1A41", "1A42", "1A43", "1A44"]);
    });
    // One page fits, so there is nothing to page through.
    expect(screen.queryByRole("button", { name: "Next options" })).toBeNull();
  });

  it("asks the route for one page per settled prefix, never RCSB's whole list", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(manyIds, reads));
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await screen.findAllByRole("option");

    await user.type(box(), "1a4");

    await waitFor(() => {
      expect(reads).toContain("?prefix=1A4&page=0");
    });
    await settleBackgroundWork();
    expect(reads).toEqual(["?prefix=&page=0", "?prefix=1A4&page=0"]);
  });

  it("fills the box and closes the list when an ID is picked", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());

    await user.click(await screen.findByRole("option", { name: "1A07" }));

    expect(box()).toHaveValue("1A07");
    await waitFor(() => {
      expect(screen.queryByRole("option")).toBeNull();
    });
  });

  it("picks a highlighted ID from the keyboard", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await screen.findAllByRole("option");

    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    expect(box()).toHaveValue("1A01");
  });

  it("pages through the matches with Next and Previous options, keeping the list open", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await screen.findAllByRole("option");
    expect(
      screen.getByRole("button", { name: "Previous options" }),
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next options" }));

    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(20, 40));
    });
    expect(screen.getByText("21–40 of 45")).toBeVisible();
    expect(box()).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Next options" }));
    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(40));
    });
    expect(screen.getByRole("button", { name: "Next options" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Previous options" }));
    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(20, 40));
    });
  });

  it("pages with Page Down and Page Up, and starts again on the first page after typing", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await screen.findAllByRole("option");

    await user.keyboard("{PageDown}");
    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(20, 40));
    });
    await user.keyboard("{PageUp}");
    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(0, 20));
    });

    await user.keyboard("{PageDown}");
    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(20, 40));
    });
    await user.type(box(), "1");
    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(0, 20));
    });
  });

  it("pages the typed prefix when Next is pressed before the box settles back on it", async () => {
    const arrived: string[] = [];
    let release = noop;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get("*/api/rcsb/entry-ids", async ({ request }) => {
        const { search, searchParams } = new URL(request.url);
        arrived.push(search);
        if (searchParams.get("prefix") === "1B") await held;
      }),
      ...rcsbEntryIdHandlers(manyIds),
    );
    const user = userEvent.setup();
    render(<Harness initial="1A" />);
    try {
      await user.click(box());
      await screen.findByText("1–20 of 45");
      await user.type(box(), "{Backspace}B");
      await waitFor(() => {
        expect(arrived).toContain("?prefix=1B&page=0");
      });

      await user.type(box(), "{Backspace}A");
      await user.click(screen.getByRole("button", { name: "Next options" }));

      await waitFor(() => {
        expect(optionTexts()).toEqual(manyIds.slice(20, 40));
      });
      expect(arrived).not.toContain("?prefix=1B&page=1");
    } finally {
      release();
    }
  });

  it("does not submit the form on Enter", async () => {
    const onSubmit = vi.fn((event: React.SyntheticEvent) => {
      event.preventDefault();
    });
    const user = userEvent.setup();
    render(
      <form onSubmit={onSubmit}>
        <Harness />
      </form>,
    );

    await user.click(box());
    await user.keyboard("{Enter}");

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("says when no ID starts with what is typed", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(box(), "9z");

    expect(
      await screen.findByText("No PDB ID starts with “9Z”."),
    ).toBeVisible();
  });

  it("does not ask the route for text it would refuse, and says no ID starts with it", async () => {
    const reads: string[] = [];
    server.use(...rcsbEntryIdHandlers(manyIds, reads));
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(box());
    await screen.findAllByRole("option");

    await user.type(box(), "1a-");

    expect(
      await screen.findByText("No PDB ID starts with “1A-”."),
    ).toBeVisible();
    await new Promise((resolve) => setTimeout(resolve, keywordDebounceMs + 100));
    expect(reads).toEqual(["?prefix=&page=0"]);
    expect(screen.queryByText(/RCSB entry list unavailable/)).toBeNull();
  });

  it("says RCSB's list is loading while it is", async () => {
    server.use(http.get("*/api/rcsb/entry-ids", neverRespond));
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());

    expect(
      await screen.findByText("Loading the RCSB entry list…"),
    ).toBeVisible();
  });

  describe("when RCSB's list cannot be loaded", () => {
    const outage =
      /RCSB entry list unavailable: The RCSB PDB data service is unavailable \(HTTP 503/;

    async function typeDuringOutage(reads: string[]) {
      server.use(
        ...rcsbEntryIdHandlers(
          () => new HttpResponse("down", { status: 503 }),
          reads,
        ),
      );
      const user = userEvent.setup();
      render(<Harness />);
      expect(await screen.findByText(outage)).toBeVisible();
      await user.type(box(), "1a4");
      // An open list hides the rest of the page from the accessibility tree.
      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(reads).toContain("?prefix=1A4&page=0");
      });
      await settleBackgroundWork();
      expect(screen.getByText(outage)).toBeVisible();
      return user;
    }

    it("keeps taking text", async () => {
      const user = await typeDuringOutage([]);

      expect(box()).toHaveValue("1A4");
      await user.clear(box());
      await user.type(box(), "9zzz");
      expect(box()).toHaveValue("9ZZZ");
    });

    it("keeps the alert and a busy Retry while the reload is unanswered, then lists the IDs", async () => {
      const reads: string[] = [];
      const user = await typeDuringOutage(reads);
      let release = noop;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.get(rcsbEntryIdsUrl, async () => {
          await held;
          return HttpResponse.json(manyIds);
        }),
        ...rcsbEntryIdHandlers(manyIds, reads),
      );

      await user.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => {
        expect(reads.at(-1)).toBe("?prefix=1A4&page=0&retry=1");
      });
      await settleBackgroundWork();

      expect(screen.getByText(outage)).toBeVisible();
      expect(screen.getByRole("button", { name: "Retrying…" })).toBeDisabled();

      release();
      await waitFor(() => {
        expect(screen.queryByText(outage)).toBeNull();
      });
      await user.click(box());
      await waitFor(() => {
        expect(optionTexts()).toEqual(["1A40", "1A41", "1A42", "1A43", "1A44"]);
      });
    });

    it("reloads with retry=1 when Retry is pressed while the next prefix's read is unanswered", async () => {
      const reads: string[] = [];
      const user = await typeDuringOutage(reads);
      const arrived: string[] = [];
      let release = noop;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.get("*/api/rcsb/entry-ids", async ({ request }) => {
          const { search, searchParams } = new URL(request.url);
          arrived.push(search);
          if (!searchParams.has("retry")) await held;
        }),
        ...rcsbEntryIdHandlers(manyIds, reads),
      );
      try {
        await user.type(box(), "1");
        await user.keyboard("{Escape}");
        await waitFor(() => {
          expect(arrived).toEqual(["?prefix=1A41&page=0"]);
        });
        expect(screen.getByText(outage)).toBeVisible();

        await user.click(screen.getByRole("button", { name: "Retry" }));

        await waitFor(() => {
          expect(reads.at(-1)).toBe("?prefix=1A41&page=0&retry=1");
        });
        await waitFor(() => {
          expect(screen.queryByText(outage)).toBeNull();
        });
        await user.click(box());
        await waitFor(() => {
          expect(optionTexts()).toEqual(["1A41"]);
        });
      } finally {
        release();
      }
    });

    it("keeps the alert and a busy Retry while a reload is unanswered, and Retry works again when it fails too", async () => {
      const reads: string[] = [];
      const user = await typeDuringOutage(reads);
      const retryReads = () => reads.filter((read) => read.endsWith("&retry=1"));
      let release = noop;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.get(rcsbEntryIdsUrl, async () => {
          await held;
          return new HttpResponse("down", { status: 503 });
        }),
      );

      await user.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => {
        expect(retryReads()).toEqual(["?prefix=1A4&page=0&retry=1"]);
      });
      await settleBackgroundWork();

      expect(screen.getByText(outage)).toBeVisible();
      expect(screen.getByRole("button", { name: "Retrying…" })).toBeDisabled();

      release();
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
      });
      expect(screen.getByText(outage)).toBeVisible();

      await user.click(screen.getByRole("button", { name: "Retry" }));
      await waitFor(() => {
        expect(retryReads()).toHaveLength(2);
      });
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
      });
      expect(screen.getByText(outage)).toBeVisible();
    });
  });
});
