import type { GenomeSizeDisplay } from "@/lib/forms/assembly-params";

/** The UI state an assembly-style service page keeps outside its form (Genome Assembly, Mobile Element Detection). */
export interface AssemblyUiState {
  showAdvanced: boolean;
  genomeSizeUnit: "M" | "K";
  expectedGenomeSize: number | undefined;
  pairedRead1: string | null;
  pairedRead2: string | null;
  singleRead: string | null;
  isOutputNameValid: boolean;
  sraResetKey: number;
}
export type AssemblyAction =
  | { type: "reset" }
  | { type: "set-advanced"; value: boolean }
  | { type: "set-unit"; unit: "M" | "K" }
  | { type: "set-genome-size"; value: number | undefined }
  | { type: "restore-genome-size"; size: GenomeSizeDisplay }
  | { type: "set-output-valid"; value: boolean }
  | {
      type: "set-read";
      read: "pairedRead1" | "pairedRead2" | "singleRead";
      value: string | null;
    }
  | { type: "clear-paired" };
export const initialAssemblyUiState: AssemblyUiState = {
  showAdvanced: false,
  genomeSizeUnit: "M",
  expectedGenomeSize: 5,
  pairedRead1: null,
  pairedRead2: null,
  singleRead: null,
  isOutputNameValid: true,
  sraResetKey: 0,
};
export function assemblyUiReducer(
  state: AssemblyUiState,
  action: AssemblyAction,
): AssemblyUiState {
  switch (action.type) {
    case "reset":
      return { ...initialAssemblyUiState, sraResetKey: state.sraResetKey + 1 };
    case "set-advanced":
      return state.showAdvanced === action.value
        ? state
        : { ...state, showAdvanced: action.value };
    case "set-unit":
      return state.genomeSizeUnit === action.unit
        ? state
        : {
            ...state,
            genomeSizeUnit: action.unit,
            expectedGenomeSize: action.unit === "M" ? 5 : 500,
          };
    case "set-genome-size":
      return state.expectedGenomeSize === action.value
        ? state
        : { ...state, expectedGenomeSize: action.value };
    // "set-unit" would reset the count to the unit's default.
    case "restore-genome-size":
      return {
        ...state,
        genomeSizeUnit: action.size.unit,
        expectedGenomeSize: action.size.count,
      };
    case "set-output-valid":
      return state.isOutputNameValid === action.value
        ? state
        : { ...state, isOutputNameValid: action.value };
    case "set-read":
      return state[action.read] === action.value
        ? state
        : { ...state, [action.read]: action.value };
    case "clear-paired":
      return { ...state, pairedRead1: null, pairedRead2: null };
  }
}
