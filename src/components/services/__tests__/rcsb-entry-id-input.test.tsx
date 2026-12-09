import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { useState } from "react";

import { RcsbEntryIdInput } from "@/components/services/rcsb-entry-id-input";
import { rcsbEntryIdsUrl } from "@/lib/rcsb/entry-ids";
import { server } from "@/test-helpers/msw-server";

/** 45 IDs: 1A00..1A44, so the first page is 20 and three pages in all. */
const manyIds = Array.from(
  { length: 45 },
  (_, index) => `1A${String(index).padStart(2, "0")}`,
);

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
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
    server.use(http.get(rcsbEntryIdsUrl, () => HttpResponse.json(manyIds)));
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
    await user.type(box(), "1");
    await waitFor(() => {
      expect(optionTexts()).toEqual(manyIds.slice(0, 20));
    });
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

  it("says RCSB's list is loading while it is", async () => {
    server.use(
      http.get(rcsbEntryIdsUrl, async () => {
        await new Promise<void>(() => undefined);
        return HttpResponse.json([]);
      }),
    );
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(box());

    expect(
      await screen.findByText("Loading the RCSB entry list…"),
    ).toBeVisible();
  });

  it("keeps taking text when the list cannot be loaded, and retries on request", async () => {
    server.use(
      http.get(rcsbEntryIdsUrl, () => new HttpResponse("down", { status: 503 })),
    );
    const user = userEvent.setup();
    render(<Harness />);

    expect(
      await screen.findByText(/RCSB did not return its entry list \(HTTP 503\)/),
    ).toBeVisible();
    await user.type(box(), "9zzz");
    expect(box()).toHaveValue("9ZZZ");
    // An open list hides the rest of the page from the accessibility tree.
    await user.keyboard("{Escape}");

    server.use(http.get(rcsbEntryIdsUrl, () => HttpResponse.json(manyIds)));
    await user.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.queryByText(/RCSB did not return/)).toBeNull();
    });
  });
});
