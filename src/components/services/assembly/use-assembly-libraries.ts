import type { AnyFormApi } from "@tanstack/react-form";
import { toast } from "sonner";
import { mapAssemblyLibrary } from "@/lib/forms/assembly-params";
import type { LibraryWithAssemblyOptions } from "@/lib/forms/shared-schemas";
import {
  pairedLibraryBuilder,
  singleLibraryBuilder,
  useTanstackLibrarySelection,
} from "@/lib/forms/tanstack-library-selection";
import type { AssemblyAction, AssemblyUiState } from "./assembly-ui-state";

interface UseAssemblyLibrariesOptions {
  form: AnyFormApi;
  state: AssemblyUiState;
  dispatch: React.Dispatch<AssemblyAction>;
}

/**
 * The read libraries of an assembly-style form: held in `paired_end_libs`, `single_end_libs` and
 * `srr_ids`, added from the read pickers in `state` (platform always `infer` on add, as legacy).
 */
export function useAssemblyLibraries({
  form,
  state,
  dispatch,
}: UseAssemblyLibrariesOptions) {
  const {
    selectedLibraries,
    addPairedLibrary,
    addSingleLibrary,
    removeLibrary,
    setLibraries,
  } = useTanstackLibrarySelection<LibraryWithAssemblyOptions>({
    form,
    mapLibraryToItem: mapAssemblyLibrary,
    fields: {
      paired: "paired_end_libs",
      single: "single_end_libs",
      srr: "srr_ids",
    },
  });
  const addPaired = () => {
    addPairedLibrary({
      read1: state.pairedRead1,
      read2: state.pairedRead2,
      buildLibrary: pairedLibraryBuilder({
        platform: "infer",
        interleaved: false,
        read_orientation_outward: false,
      }),
      onError: toast.error,
      onAfterAdd: () => {
        dispatch({ type: "clear-paired" });
      },
    });
  };
  const addSingle = () => {
    addSingleLibrary({
      read: state.singleRead,
      buildLibrary: singleLibraryBuilder({ platform: "infer" }),
      onError: toast.error,
      onAfterAdd: () => {
        dispatch({ type: "set-read", read: "singleRead", value: null });
      },
    });
  };
  return { selectedLibraries, setLibraries, removeLibrary, addPaired, addSingle };
}
