"use client";

import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { ServiceHeader } from "@/components/services/service-header";
import { serviceCatalog } from "@/lib/services/catalog";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import {
  GeneTreeMetadata,
  GeneTreeParameters,
} from "@/components/services/gene-tree/gene-tree-parameters";
import { dnaModels } from "@/lib/forms/gene-tree/gene-tree-shared";
import { phylogeneticTreeInfo } from "@/lib/services/info/phylogenetic-tree";
import { useViralGenomeTree } from "./use-viral-genome-tree";
import { ViralGenomeTreeInput } from "./viral-genome-tree-input";

export default function ViralGenomeTreePage() {
  const controller = useViralGenomeTree();
  const {
    form,
    isSubmitting,
    canSubmit,
    isOutputNameValid,
    setIsOutputNameValid,
    handleReset,
    jobParamsDialogProps,
  } = controller;
  return (
    <section>
      <ServiceHeader
        {...serviceCatalog["viral-genome-tree"]}
        infoPopupTitle={phylogeneticTreeInfo.title}
        infoPopupDescription={phylogeneticTreeInfo.description}
        quickReferenceGuide="https://www.bv-brc.org/docs/quick_references/services/genetree.html"
        tutorial="https://www.bv-brc.org/docs/tutorial/genetree/genetree.html"
        instructionalVideo="https://www.youtube.com/watch?v=VtXWBRSdXRo"
      />
      <form
        action={() => form.handleSubmit()}
        className="grid grid-cols-1 items-start gap-flow md:grid-cols-2"
      >
        <ViralGenomeTreeInput controller={controller} />
        <GeneTreeParameters
          form={form}
          modelOptions={dnaModels}
          setIsOutputNameValid={setIsOutputNameValid}
        />
        <GeneTreeMetadata controller={controller} />
        <ServiceFormFooter
          form={form}
          onReset={handleReset}
          isSubmitting={isSubmitting}
          submitDisabled={!canSubmit || !isOutputNameValid}
          className="md:col-span-2"
        />
      </form>
      <JobParamsDialog {...jobParamsDialogProps} />
    </section>
  );
}
