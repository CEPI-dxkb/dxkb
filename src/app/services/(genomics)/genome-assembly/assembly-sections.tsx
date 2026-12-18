import { HelpCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DialogInfoPopup } from "@/components/services/dialog-info-popup";
import OutputFolder from "@/components/services/output-folder";
import SelectedItemsTable from "@/components/services/selected-items-table";
import SraRunAccessionWithValidation from "@/components/services/sra-run-accession-with-validation";
import { WorkspaceObjectSelector } from "@/components/workspace/workspace-object-selector";
import { RequiredFormCardTitle } from "@/components/forms/required-form-components";
import {
  ServiceCardContent,
  ServiceCardDescription,
  ServiceCardHeader,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import {
  ServiceLibraryAddButton,
  ServiceLibraryHeader,
} from "@/components/services/form-ui/service-library-header";
import {
  AssemblyAdvancedOptions,
  AssemblyRecipeField,
  asAssemblyParamsForm,
} from "@/components/services/assembly/assembly-advanced-options";
import type {
  AssemblyAction,
  AssemblyUiState,
} from "@/components/services/assembly/assembly-ui-state";
import { readInputFileInfo } from "@/lib/services/info/common";
import { genomeAssemblyParameters } from "@/lib/services/info/genome-assembly";
import { genomeAssemblyRecipes } from "@/lib/forms/(genomics)/genome-assembly/genome-assembly-form-utils";
import type { Library } from "@/types/services";
import type { WorkspaceObject } from "@/lib/services/workspace/types";
import type { AssemblyForm } from "./page";

interface InputProps {
  state: AssemblyUiState;
  dispatch: React.Dispatch<AssemblyAction>;
  libraries: Library[];
  setLibraries: (libraries: Library[]) => void;
  addPaired: () => void;
  addSingle: () => void;
}
export function AssemblyInputs({
  state,
  dispatch,
  libraries,
  setLibraries,
  addPaired,
  addSingle,
}: InputProps) {
  return (
    <Card>
      <ServiceCardHeader>
        <RequiredFormCardTitle>
          Input Files
          <DialogInfoPopup
            title={readInputFileInfo.title}
            description={readInputFileInfo.description}
            sections={readInputFileInfo.sections}
          />
        </RequiredFormCardTitle>
      </ServiceCardHeader>
      <ServiceCardContent className="space-y-6">
        <ReadInput
          title="Paired Read Library"
          disabled={!state.pairedRead1 || !state.pairedRead2}
          onAdd={addPaired}
        >
          <WorkspaceObjectSelector
            preset="reads"
            placeholder="Select READ FILE 1..."
            value={state.pairedRead1 ?? ""}
            onObjectSelect={(object: WorkspaceObject) => {
              dispatch({
                type: "set-read",
                read: "pairedRead1",
                value: object.path,
              });
            }}
          />
          <WorkspaceObjectSelector
            preset="reads"
            placeholder="Select READ FILE 2..."
            value={state.pairedRead2 ?? ""}
            onObjectSelect={(object: WorkspaceObject) => {
              dispatch({
                type: "set-read",
                read: "pairedRead2",
                value: object.path,
              });
            }}
          />
        </ReadInput>
        <ReadInput
          title="Single Read Library"
          disabled={!state.singleRead}
          onAdd={addSingle}
        >
          <WorkspaceObjectSelector
            preset="reads"
            placeholder="Select READ FILE..."
            value={state.singleRead ?? ""}
            onObjectSelect={(object: WorkspaceObject) => {
              dispatch({
                type: "set-read",
                read: "singleRead",
                value: object.path,
              });
            }}
          />
        </ReadInput>
        <SraRunAccessionWithValidation
          key={state.sraResetKey}
          title="SRA Run Accession"
          placeholder="SRR..."
          selectedLibraries={libraries}
          setSelectedLibraries={setLibraries}
          allowDuplicates={false}
        />
      </ServiceCardContent>
    </Card>
  );
}
function ReadInput({
  title,
  disabled,
  onAdd,
  children,
}: {
  title: string;
  disabled: boolean;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <ServiceLibraryHeader title={title}>
        <ServiceLibraryAddButton
          aria-label={`Add ${title.toLowerCase()} to selected libraries`}
          onClick={onAdd}
          disabled={disabled}
        />
      </ServiceLibraryHeader>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

export function SelectedLibraries({
  libraries,
  onRemove,
  mobile = false,
}: {
  libraries: Library[];
  onRemove: (id: string) => void;
  mobile?: boolean;
}) {
  return (
    <div className={mobile ? "md:hidden" : "hidden md:col-span-5 md:block"}>
      <Card className="h-full">
        <ServiceCardHeader>
          <ServiceCardTitle>
            Selected Libraries
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger aria-label="Selected libraries help">
                  <HelpCircle className="service-card-tooltip-icon" />
                </TooltipTrigger>
                <TooltipContent>
                  <p>
                    Read files placed here will contribute to a single analysis.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </ServiceCardTitle>
          <ServiceCardDescription>
            Place read files here using the arrow buttons.
          </ServiceCardDescription>
        </ServiceCardHeader>
        <ServiceCardContent>
          <SelectedItemsTable
            items={libraries.map((library) => ({
              id: library.id,
              name: library.name,
              type: library.type,
            }))}
            onRemove={onRemove}
            className="max-h-84 overflow-y-auto"
          />
        </ServiceCardContent>
      </Card>
    </div>
  );
}

interface ParametersProps {
  form: AssemblyForm;
  state: AssemblyUiState;
  dispatch: React.Dispatch<AssemblyAction>;
  outputPath: string;
}
export function AssemblyParameters({
  form,
  state,
  dispatch,
  outputPath,
}: ParametersProps) {
  const paramsForm = asAssemblyParamsForm(form);
  return (
    <Card>
      <ServiceCardHeader>
        <ServiceCardTitle>
          Parameters
          <DialogInfoPopup
            title={genomeAssemblyParameters.title}
            description={genomeAssemblyParameters.description}
            sections={genomeAssemblyParameters.sections}
          />
        </ServiceCardTitle>
      </ServiceCardHeader>
      <ServiceCardContent>
        <div className="space-y-6">
          <AssemblyRecipeField
            form={paramsForm}
            recipes={genomeAssemblyRecipes}
          />
          <form.Field name="output_path">
            {(field) => (
              <FieldItem>
                <OutputFolder
                  required
                  value={field.state.value}
                  onChange={field.handleChange}
                />
                <FieldErrors field={field} />
              </FieldItem>
            )}
          </form.Field>
          <form.Field name="output_file">
            {(field) => (
              <FieldItem>
                <OutputFolder
                  variant="name"
                  required
                  value={field.state.value}
                  onChange={field.handleChange}
                  outputFolderPath={outputPath}
                  onValidationChange={(valid) => {
                    dispatch({ type: "set-output-valid", value: valid });
                  }}
                />
                <FieldErrors field={field} />
              </FieldItem>
            )}
          </form.Field>
          <AssemblyAdvancedOptions
            form={paramsForm}
            state={state}
            dispatch={dispatch}
          />
        </div>
      </ServiceCardContent>
    </Card>
  );
}
