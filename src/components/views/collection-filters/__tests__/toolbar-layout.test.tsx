import type { ReactNode } from "react";
import { screen, within } from "@testing-library/react";

import { stubMenuLayout } from "@/test-helpers/menu-layout";
import {
  CollectionToolbarLayoutProvider,
} from "../toolbar-layout";
import { renderToolbar } from "./fixtures/toolbar-harness";

stubMenuLayout();

function BesideViewSwitch({ children }: { children: ReactNode }) {
  return (
    <CollectionToolbarLayoutProvider value="besideViewSwitch">
      {children}
    </CollectionToolbarLayoutProvider>
  );
}

function toolbarFrame() {
  const frame = screen.getByRole("toolbar", { name: "Filters" }).parentElement;
  if (!frame) throw new Error("The toolbar has no frame.");
  return frame;
}

function toolbarRow() {
  return screen.getByRole("toolbar", { name: "Filters" });
}

function keywordBox() {
  const box = screen.getByRole("searchbox", {
    name: "Search keywords",
  }).parentElement;
  if (!box) throw new Error("The keyword input has no box.");
  return box;
}

describe("CollectionToolbar layout", () => {
  describe("default", () => {
    it("is the kit's GridToolbar row: a rule below it and no margin", () => {
      renderToolbar();

      expect(toolbarFrame().className).toBe("@container shrink-0 border-b");
      expect(toolbarRow()).toHaveClass("min-h-11", "p-1.5");
    });

    it("gives the keyword box the kit's widths and its / hint", () => {
      renderToolbar();

      expect(keywordBox()).toHaveClass("w-full", "@2xl:w-64", "@4xl:w-96");
      expect(within(keywordBox()).getByText("/")).toBeInTheDocument();
    });

    it("trades the / hint for a clear button once a keyword is typed", () => {
      renderToolbar({ overrides: { keyword: "groEL" } });

      expect(
        within(keywordBox()).getByRole("button", { name: "Clear search" }),
      ).toBeInTheDocument();
      expect(within(keywordBox()).queryByText("/")).toBeNull();
    });

    it("reserves no space for a view switch", () => {
      renderToolbar();

      expect(toolbarFrame()).not.toHaveClass("ps-(--view-switch-inset)");
      expect(toolbarRow()).not.toHaveClass("ms-(--view-switch-inset)");
    });
  });

  describe("beside a view switch", () => {
    it("reserves the switch's inset on the row, not on the container", () => {
      renderToolbar({ wrapper: BesideViewSwitch });

      // Padding on the `@container` would shrink the box the `@2xl` widths measure; the margin
      // on the row inside it leaves the container whole.
      expect(toolbarRow()).toHaveClass("ms-(--view-switch-inset)");
      expect(toolbarFrame()).toHaveClass("@container", "shrink-0");
      expect(toolbarFrame()).not.toHaveClass("ps-(--view-switch-inset)");
    });
  });
});
