import type { Library } from "@/types/services";

import type { ServiceSubmitResult } from "./service-utils";

export type ServiceLibraryKind = "paired" | "single" | "sra";
export type ServiceFormField<TForm> = Extract<keyof TForm, string>;

export interface ServiceFormApi<TForm = Record<string, unknown>> {
  getFieldValue<K extends ServiceFormField<TForm>>(field: K): TForm[K];
  setFieldValue<K extends ServiceFormField<TForm>>(
    field: K,
    value: TForm[K],
  ): void;
  reset?: (values?: TForm) => void;
}

interface ServiceRerunBaseConfig<
  TForm,
  TRerun extends Record<string, unknown> = Record<string, unknown>,
> {
  fields?: readonly (keyof TRerun & string)[];
  onApply?: (
    rerunData: TRerun,
    form: ServiceFormApi<TForm>,
    libraries: Library[],
  ) => void;
  defaultOutputPath?: null;
}

type ServiceRerunLibraryConfig =
  | {
      libraries?: undefined;
      getLibraryExtra?: never;
      syncLibraries?: never;
    }
  | {
      libraries: readonly ServiceLibraryKind[];
      getLibraryExtra?: (
        lib: Record<string, string>,
        kind: ServiceLibraryKind,
      ) => Partial<Library>;
      syncLibraries?: (libs: Library[]) => void;
    };

export type ServiceRerunConfig<
  TForm,
  TRerun extends Record<string, unknown> = Record<string, unknown>,
> = ServiceRerunBaseConfig<TForm, TRerun> & ServiceRerunLibraryConfig;

/**
 * A service the BV-BRC AppService does not run: its params go to its own route.
 * Its runs are not BV-BRC jobs, so the Jobs page does not list them and the
 * success toast does not link to it; `viewRun` is the service's own page, which
 * the submit navigates to.
 */
export interface ServiceExternalSubmission {
  submit(params: Record<string, unknown>): Promise<ServiceSubmitResult>;
  /** What the id in the success toast is called, such as "Submission ID". */
  idLabel: string;
  /** Where the new run is followed, from the id the submit answered with: the submit goes there on success. */
  viewRun?: {
    href: (submissionId: string) => string;
  };
}

export interface ServiceDefinition<
  TForm,
  TRerun extends Record<string, unknown> = Record<string, unknown>,
> {
  serviceName: string;
  displayName: string;
  defaultValues: TForm;
  transformParams(data: TForm): Record<string, unknown>;
  rerun?: ServiceRerunConfig<TForm, TRerun>;
  externalSubmission?: ServiceExternalSubmission;
}

export function createServiceDefinition<
  TForm,
  TRerun extends Record<string, unknown> = Record<string, unknown>,
>(
  definition: ServiceDefinition<TForm, TRerun>,
): ServiceDefinition<TForm, TRerun> {
  return definition;
}
