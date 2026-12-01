"use client";

import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { ServiceHeader } from "@/components/services/service-header";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import { phylogeneticTreeInfo } from "@/lib/services/info/phylogenetic-tree";
import { useViralGenomeTree } from "./use-viral-genome-tree";
import { ViralGenomeTreeInput } from "./viral-genome-tree-input";
import { ViralGenomeTreeMetadata } from "./viral-genome-tree-metadata";
import { ViralGenomeTreeParameters } from "./viral-genome-tree-parameters";

export default function ViralGenomeTreePage() {
  const controller = useViralGenomeTree();
  const {
    form,
    isSubmitting,
    canSubmit,
    isOutputNameValid,
    handleReset,
    jobParamsDialogProps,
  } = controller;
  return (
    <section>
      <ServiceHeader
        title="Viral Genome Tree"
        description="The Viral Genome Tree Service enables construction of whole genome alignment based phylogenetic trees for user-selected viral genomes."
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
        <ViralGenomeTreeParameters controller={controller} />
        <ViralGenomeTreeMetadata controller={controller} />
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
