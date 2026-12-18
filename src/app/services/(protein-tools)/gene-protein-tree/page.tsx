"use client";

import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { ServiceHeader } from "@/components/services/service-header";
import { serviceCatalog } from "@/lib/services/catalog";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import {
  GeneTreeMetadata,
  GeneTreeParameters,
} from "@/components/services/gene-tree/gene-tree-parameters";
import { phylogeneticTreeInfo } from "@/lib/services/info/phylogenetic-tree";
import { GeneProteinTreeInput } from "./gene-protein-tree-input";
import { useGeneProteinTree } from "./use-gene-protein-tree";

export default function GeneProteinTreePage() {
  const controller = useGeneProteinTree();
  const {
    form,
    isSubmitting,
    canSubmit,
    isOutputNameValid,
    setIsOutputNameValid,
    substitutionModelOptions,
    handleReset,
    jobParamsDialogProps,
  } = controller;
  return (
    <section>
      <ServiceHeader
        {...serviceCatalog["gene-protein-tree"]}
        infoPopupTitle={phylogeneticTreeInfo.title}
        infoPopupDescription={phylogeneticTreeInfo.description}
        quickReferenceGuide="https://www.bv-brc.org/docs/quick_references/services/genetree.html"
        tutorial="https://www.bv-brc.org/docs/tutorial/genetree/genetree.html"
        instructionalVideo="https://youtu.be/VtXWBRSdXRo"
      />
      <form
        action={() => form.handleSubmit()}
        className="grid grid-cols-1 items-start gap-flow md:grid-cols-2"
      >
        <GeneProteinTreeInput controller={controller} />
        <GeneTreeParameters
          form={form}
          modelOptions={substitutionModelOptions}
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
