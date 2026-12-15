import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { lazyModule, type LazyModule } from "@/lib/lazy-module";
import { LazyDialog, useDialogModulePending } from "../lazy-dialog";

/** The loaded dialog: it records whether its opener was still busy in the commit that mounted it. */
function NoteDialog({ open, openerBusy }: { open: boolean; openerBusy: boolean }) {
  const [openerBusyAtMount] = useState(openerBusy);
  return open ? (
    <div
      role="dialog"
      aria-label="Note"
      data-opener-busy-at-mount={String(openerBusyAtMount)}
    />
  ) : null;
}

interface NoteModule {
  NoteDialog: typeof NoteDialog;
}

/** A module whose every load waits until the test settles it. */
function heldModule() {
  let settle: {
    resolve: (module: NoteModule) => void;
    reject: (error: Error) => void;
  } = { resolve: () => undefined, reject: () => undefined };
  const load = vi.fn(
    () =>
      new Promise<NoteModule>((resolve, reject) => {
        settle = { resolve, reject };
      }),
  );
  return {
    dialog: lazyModule(load),
    load,
    resolve: () => {
      settle.resolve({ NoteDialog });
    },
    reject: (error: Error) => {
      settle.reject(error);
    },
  };
}

/** An opener that mounts the dialog on its first press, as the Workspace and the collections do. */
function Opener({ dialog }: { dialog: LazyModule<NoteModule> }) {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const pending = useDialogModulePending(open ? dialog : null);
  const openerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={openerRef}
        type="button"
        aria-busy={pending || undefined}
        onClick={() => {
          setOpened(true);
          setOpen(true);
        }}
      >
        Note
      </button>
      {opened && (
        <LazyDialog
          dialog={dialog}
          open={open}
          onOpenChange={setOpen}
          finalFocus={openerRef}
          name="Note"
          note="Nothing was noted."
        >
          {(module) => <module.NoteDialog open={open} openerBusy={pending} />}
        </LazyDialog>
      )}
    </>
  );
}

describe("LazyDialog", () => {
  it("draws nothing while its module loads, then the dialog in the commit that ends the opener's busy state", async () => {
    const held = heldModule();
    const user = userEvent.setup();
    render(<Opener dialog={held.dialog} />);
    expect(held.load).not.toHaveBeenCalled();

    const opener = screen.getByRole("button", { name: "Note" });
    await user.click(opener);
    expect(held.load).toHaveBeenCalledTimes(1);
    expect(opener).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      held.resolve();
      await held.dialog.preload();
    });

    const dialog = screen.getByRole("dialog", { name: "Note" });
    expect(dialog).toHaveAttribute("data-opener-busy-at-mount", "false");
    expect(opener).not.toHaveAttribute("aria-busy");
  });

  it("opens a small failure dialog in its place, and Retry loads the dialog", async () => {
    const held = heldModule();
    const user = userEvent.setup();
    render(<Opener dialog={held.dialog} />);
    const opener = screen.getByRole("button", { name: "Note" });
    await user.click(opener);
    await act(async () => {
      held.reject(new Error("Failed to load chunk 9"));
      await held.dialog.preload();
    });

    const failed = screen.getByRole("alertdialog", {
      name: "Note could not be opened",
    });
    expect(failed).toHaveTextContent("Failed to load chunk 9");
    expect(failed).toHaveTextContent("Nothing was noted.");
    // Not busy: the failure dialog is what the press shows.
    expect(opener).not.toHaveAttribute("aria-busy");

    await user.click(within(failed).getByRole("button", { name: "Retry" }));
    expect(held.load).toHaveBeenCalledTimes(2);
    expect(
      within(failed).getByRole("button", { name: "Retrying…" }),
    ).toBeDisabled();
    await act(async () => {
      held.resolve();
      await held.dialog.preload();
    });

    expect(screen.getByRole("dialog", { name: "Note" })).toBeInTheDocument();
  });

  it("hands focus back to its opener when its failure dialog is cancelled", async () => {
    const held = heldModule();
    const user = userEvent.setup();
    render(<Opener dialog={held.dialog} />);
    const opener = screen.getByRole("button", { name: "Note" });
    await user.click(opener);
    await act(async () => {
      held.reject(new Error("Failed to load chunk 9"));
      await held.dialog.preload();
    });

    await user.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Cancel",
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(opener).toHaveFocus();
  });
});

describe("useDialogModulePending", () => {
  function Probe({ dialog }: { dialog: LazyModule<NoteModule> | null }) {
    return <p>{String(useDialogModulePending(dialog))}</p>;
  }

  it("is false for no dialog, true until the module is in, and false after a failed load", async () => {
    const held = heldModule();
    const { rerender } = render(<Probe dialog={null} />);
    expect(screen.getByText("false")).toBeInTheDocument();

    rerender(<Probe dialog={held.dialog} />);
    expect(screen.getByText("true")).toBeInTheDocument();

    void held.dialog.preload();
    await act(async () => {
      held.reject(new Error("Failed to load chunk 9"));
      await held.dialog.preload();
    });
    expect(screen.getByText("false")).toBeInTheDocument();
  });
});
