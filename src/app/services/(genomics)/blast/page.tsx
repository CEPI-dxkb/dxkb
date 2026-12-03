"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-store";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldItem } from "@/components/ui/tanstack-form";
import { Spinner } from "@/components/ui/spinner";
import { ServiceFieldSubLabel } from "@/components/services/form-ui/service-field";
import { ServiceHeader } from "@/components/services/service-header";
import { serviceCatalog } from "@/lib/services/catalog";
import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { jobPageHref } from "@/lib/jobs/formatting";
import { blastServiceInfo } from "@/lib/services/info/blast";
import { useServiceRuntime } from "@/hooks/services/use-service-runtime";
import { blastService } from "@/lib/forms/(genomics)/blast/blast-service";
import {
  completeFormSchema,
  defaultBlastFormValues,
  type BlastFormData,
} from "@/lib/forms/(genomics)/blast/blast-form-schema";
import {
  getCompatibleBlastDatabaseType,
  resolveDbSource,
  useBlastDatabaseTypes,
  useBlastProgramTracking,
  useFastaValidation,
} from "@/lib/forms/(genomics)/blast/blast-form-utils";
import type { WorkspaceSelectorPreset } from "@/components/workspace/workspace-selector-presets";
import { ServiceSubmitError } from "@/components/services/form-ui/service-submit-error";
import {
  BlastParameters,
  InputSourceCard,
  SearchProgramCard,
} from "./blast-sections";

function useBlastForm(submit: (value: BlastFormData) => Promise<void>) {
  return useForm({
    defaultValues: defaultBlastFormValues as BlastFormData,
    validators: { onChange: completeFormSchema, onSubmit: completeFormSchema },
    onSubmit: async ({ value }) => submit(value),
  });
}
export type BlastForm = ReturnType<typeof useBlastForm>;

export default function BlastServicePage() {
  const router = useRouter();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isOutputNameValid, setIsOutputNameValid] = useState(true);
  const submitRef = useRef<(data: BlastFormData) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const form = useBlastForm((data) => submitRef.current(data));
  const program = useBlastProgramTracking(form);
  const databaseTypes = useBlastDatabaseTypes(form);
  const database = useSelector(
    form.store,
    (state) => state.values.db_precomputed_database,
  );
  const dbType = useSelector(form.store, (state) => state.values.db_type);
  const source = useSelector(form.store, (state) => state.values.input_source);
  const outputPath = useSelector(
    form.store,
    (state) => state.values.output_path,
  );
  const canSubmit = useSelector(form.store, (state) => state.canSubmit);
  const { fastaValidationResult, isFastaValid, handleFastaValidationChange } =
    useFastaValidation(form, program);
  const previousProgram = useRef(program);
  const applyingRerun = useRef(false);
  useEffect(() => {
    form.setFieldValue(
      "input_type",
      program === "blastp" || program === "tblastn" ? "aa" : "dna",
    );
  }, [program, form]);
  useEffect(() => {
    if (
      previousProgram.current !== program &&
      !applyingRerun.current &&
      form.getFieldValue("input_fasta_file")
    )
      form.setFieldValue("input_fasta_file", "");
    applyingRerun.current = false;
    previousProgram.current = program;
  }, [program, form]);
  const runtime = useServiceRuntime({
    definition: blastService,
    form,
    // "View results" (checked by default) opens the job page, which shows the hits once the job completes.
    onSuccess: (job) => {
      if (job && form.state.values.viewResults) router.push(jobPageHref(job.id));
    },
    rerun: {
      onApply: (data) => {
        const program =
          (data.blast_program as BlastFormData["blast_program"] | undefined) ??
          form.state.values.blast_program;
        const database = data.db_precomputed_database
          ? ((data.db_precomputed_database as string).replace(
              /_/g,
              "-",
            ) as BlastFormData["db_precomputed_database"])
          : form.state.values.db_precomputed_database;
        if (data.blast_program) {
          if (program !== form.state.values.blast_program)
            applyingRerun.current = true;
          form.setFieldValue("blast_program", program);
        }
        if (data.db_precomputed_database) {
          form.setFieldValue("db_precomputed_database", database);
          form.setFieldValue("db_source", resolveDbSource(database));
        }
        if (Array.isArray(data.db_taxon_list)) {
          form.setFieldValue(
            "db_taxon_list",
            data.db_taxon_list.filter(
              (taxonId): taxonId is string => typeof taxonId === "string",
            ),
          );
        }
        form.setFieldValue(
          "db_type",
          getCompatibleBlastDatabaseType(
            form.state.values.db_type,
            program,
            database,
          ) as BlastFormData["db_type"],
        );
        if (data.blast_max_hits != null)
          form.setFieldValue("blast_max_hits", data.blast_max_hits as number);
        if (data.blast_evalue_cutoff != null)
          form.setFieldValue(
            "blast_evalue_cutoff",
            Number(data.blast_evalue_cutoff),
          );
      },
    },
  });
  useEffect(() => {
    submitRef.current = async (data) => {
      if (
        data.input_source === "fasta_data" &&
        data.input_fasta_data &&
        !isFastaValid
      ) {
        toast.error(fastaValidationResult?.message || "Invalid FASTA data");
        return;
      }
      await runtime.submitFormData(data);
    };
  }, [runtime, isFastaValid, fastaValidationResult]);
  // `setFieldValue` validates a mounted field even with `dontUpdateMeta`, and the touched flag survives unmount. Strict Mode hides this in dev.
  const untouched = { dontUpdateMeta: true, dontValidate: true };
  const changeSource = (next: BlastFormData["input_source"]) => {
    const fasta =
      next === "fasta_data" ? form.getFieldValue("input_fasta_data") : "";
    form.setFieldValue("input_fasta_data", "", untouched);
    form.setFieldValue("input_fasta_file", "", untouched);
    form.setFieldValue("input_feature_group", "", untouched);
    if (next === "fasta_data")
      form.setFieldValue("input_fasta_data", fasta, untouched);
  };
  const changeDatabase = (next: BlastFormData["db_precomputed_database"]) => {
    form.setFieldValue("db_source", resolveDbSource(next));
    form.setFieldValue(
      "db_type",
      getCompatibleBlastDatabaseType(
        form.state.values.db_type,
        form.state.values.blast_program,
        next,
      ) as BlastFormData["db_type"],
    );
    form.setFieldValue("db_genome_list", [], untouched);
    form.setFieldValue("db_genome_group", "", untouched);
    form.setFieldValue("db_feature_group", "", untouched);
    form.setFieldValue("db_taxon_list", [], untouched);
    form.setFieldValue("db_fasta_file", "", untouched);
  };
  const inputPreset: WorkspaceSelectorPreset =
    program === "blastp" || program === "tblastn"
      ? "featureProteinFasta"
      : "featureDnaFastaOrContigs";
  const dbPreset: WorkspaceSelectorPreset =
    database !== "selFasta"
      ? "featureFasta"
      : dbType === "faa"
        ? "featureProteinFasta"
        : "featureDnaFastaOrContigs";

  return (
    <section>
      <ServiceHeader
        {...serviceCatalog.blast}
        infoPopupTitle={blastServiceInfo.title}
        infoPopupDescription={blastServiceInfo.description}
        quickReferenceGuide="https://www.bv-brc.org/docs/quick_references/services/blast.html"
        tutorial="https://www.bv-brc.org/docs/tutorial/blast/blast.html"
        instructionalVideo="https://youtu.be/PJ9vdCnozMg"
      />
      <form action={() => form.handleSubmit()} className="service-form-section">
        <SearchProgramCard form={form} />
        <InputSourceCard
          form={form}
          source={source}
          program={program}
          preset={inputPreset}
          onSourceChange={changeSource}
          onValidationChange={handleFastaValidationChange}
        />
        <BlastParameters
          form={form}
          database={database}
          dbPreset={dbPreset}
          databaseTypes={databaseTypes}
          outputPath={outputPath}
          showAdvanced={showAdvanced}
          setShowAdvanced={setShowAdvanced}
          onDatabaseChange={changeDatabase}
          onOutputValidationChange={setIsOutputNameValid}
        />
        <ServiceSubmitError form={form} />
        <div className="service-form-controls">
          <form.Field name="viewResults">
            {(field) => (
              <FieldItem className="flex items-center">
                <Checkbox
                  id="viewResults"
                  name="viewResults"
                  checked={field.state.value}
                  onCheckedChange={field.handleChange}
                />
                <ServiceFieldSubLabel field={field} htmlFor="viewResults">
                  View results
                </ServiceFieldSubLabel>
              </FieldItem>
            )}
          </form.Field>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                form.reset(defaultBlastFormValues);
                setShowAdvanced(false);
              }}
            >
              Reset
            </Button>
            <Button
              type="submit"
              disabled={
                runtime.isSubmitting || !canSubmit || !isOutputNameValid
              }
            >
              {runtime.isSubmitting ? <Spinner /> : null}Submit
            </Button>
          </div>
        </div>
      </form>
      <JobParamsDialog {...runtime.jobParamsDialogProps} />
    </section>
  );
}
