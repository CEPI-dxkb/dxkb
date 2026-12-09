import { render, screen, within } from "@testing-library/react";
import { useForm } from "@tanstack/react-form";

import {
  AssemblyAdvancedOptions,
  AssemblyAdvancedSection,
  AssemblyNumberField,
  asAssemblyParamsForm,
} from "@/components/services/assembly/assembly-advanced-options";
import {
  initialAssemblyUiState,
  type AssemblyUiState,
} from "@/components/services/assembly/assembly-ui-state";

const openState: AssemblyUiState = {
  ...initialAssemblyUiState,
  showAdvanced: true,
};

function Harness({
  showMaxBases,
  withExtraSection = false,
}: {
  showMaxBases?: boolean;
  withExtraSection?: boolean;
}) {
  const form = useForm({
    defaultValues: {
      recipe: "auto",
      min_contig_len: 300,
      min_contig_cov: 5,
      max_bases: 10_000_000_000,
      debug: 0,
    },
  });
  const paramsForm = asAssemblyParamsForm(form);
  return (
    <AssemblyAdvancedOptions
      form={paramsForm}
      state={openState}
      dispatch={() => undefined}
      showMaxBases={showMaxBases}
      thresholdsInfo={
        withExtraSection
          ? { title: "Custom Thresholds", description: "Custom copy." }
          : undefined
      }
    >
      {withExtraSection ? (
        <AssemblyAdvancedSection
          info={{ title: "Extra Section", description: "Extra copy." }}
        >
          <AssemblyNumberField
            form={paramsForm}
            name="debug"
            label="Debug level"
            min={0}
            max={3}
            stepper={1}
          />
        </AssemblyAdvancedSection>
      ) : null}
    </AssemblyAdvancedOptions>
  );
}

describe("AssemblyAdvancedOptions", () => {
  it("keeps Thresholds to the two contig fields by default", () => {
    render(<Harness />);
    const thresholds = screen.getByRole("group", {
      name: "Assembly Thresholds",
    });
    expect(within(thresholds).getAllByRole("textbox")).toHaveLength(2);
    // A field draws its error state only while it shows an error.
    for (const field of screen.getAllByRole("textbox")) {
      expect(field).not.toHaveAttribute("aria-invalid");
    }
    expect(
      within(thresholds).queryByRole("textbox", { name: "Maximum bases" }),
    ).not.toBeInTheDocument();
  });

  it("adds Maximum bases as the third Thresholds field when asked", () => {
    render(<Harness showMaxBases />);
    const thresholds = screen.getByRole("group", {
      name: "Assembly Thresholds",
    });
    const fields = within(thresholds).getAllByRole("textbox");
    expect(fields).toHaveLength(3);
    expect(fields[2]).toBe(
      within(thresholds).getByRole("textbox", { name: "Maximum bases" }),
    );
  });

  it("swaps the Thresholds info popup and renders extra sections after it", () => {
    render(<Harness withExtraSection />);
    expect(
      screen.queryByRole("group", { name: "Assembly Thresholds" }),
    ).not.toBeInTheDocument();
    const thresholds = screen.getByRole("group", { name: "Custom Thresholds" });
    expect(
      within(thresholds).getByRole("button", {
        name: "More info: Custom Thresholds",
      }),
    ).toBeInTheDocument();

    const extra = screen.getByRole("group", { name: "Extra Section" });
    expect(
      within(extra).getByRole("textbox", { name: "Debug level" }),
    ).toHaveValue("0");
    const groups = screen.getAllByRole("group").map((group) =>
      group.getAttribute("aria-labelledby"),
    );
    expect(groups.indexOf(extra.getAttribute("aria-labelledby"))).toBe(
      groups.indexOf(thresholds.getAttribute("aria-labelledby")) + 1,
    );
  });
});
