import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { valueImportsMatching } from "@/test-helpers/static-imports";

const gridDir = resolve(__dirname, "..");

// ui/command pulls cmdk and the Radix dialog stack into every collection
// route's first load; the toolbar needs only the shortcut chip.
const commandModule = /\/ui\/command$/;

describe("grid toolbar", () => {
  it("recognizes a value import of ui/command and lets the chip module through", () => {
    const source = [
      'import { CommandShortcut } from "@/components/ui/command";',
      'import { CommandShortcutChip } from "@/components/ui/command-shortcut-chip";',
    ].join("\n");

    expect(valueImportsMatching(source, gridDir, commandModule)).toEqual([
      "@/components/ui/command",
    ]);
  });

  it("does not value-import ui/command", () => {
    const source = readFileSync(join(gridDir, "grid-toolbar.tsx"), "utf8");
    expect(valueImportsMatching(source, gridDir, commandModule)).toEqual([]);
  });
});
