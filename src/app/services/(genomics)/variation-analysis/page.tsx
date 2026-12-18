"use client";

import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { ServiceHeader } from "@/components/services/service-header";
import { serviceCatalog } from "@/lib/services/catalog";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import { variationAnalysisInfo } from "@/lib/services/info/variation-analysis";
import { LibraryInputSection } from "./library-input-section";
import { ParametersSection } from "./parameters-section";
import { SelectedLibrariesSection } from "./selected-libraries-section";
import { useVariationAnalysisForm } from "./use-variation-analysis-form";

export default function VariationAnalysisPage() {
  const controller = useVariationAnalysisForm();
  const { form, runtime, canSubmit, isOutputNameValid, handleReset } =
    controller;
  return (
    <section>
      <ServiceHeader
        {...serviceCatalog["variation-analysis"]}
        infoPopupTitle={variationAnalysisInfo.title}
        infoPopupDescription={variationAnalysisInfo.description}
        quickReferenceGuide="https://www.bv-brc.org/docs/quick_references/services/variation_analysis_service.html"
        tutorial="https://www.bv-brc.org/docs/tutorial/variation_analysis/variation_analysis.html"
      />
      <form
        action={() => form.handleSubmit()}
        className="grid grid-cols-1 gap-flow md:grid-cols-12"
      >
        <div className="space-y-flow md:col-span-7">
          <LibraryInputSection controller={controller} />
          <SelectedLibrariesSection
            controller={controller}
            className="md:hidden"
          />
          <ParametersSection controller={controller} />
        </div>
        <SelectedLibrariesSection
          controller={controller}
          className="hidden md:col-span-5 md:block"
        />
        <ServiceFormFooter
          form={form}
          onReset={handleReset}
          isSubmitting={runtime.isSubmitting}
          submitDisabled={!canSubmit || !isOutputNameValid}
          className="md:col-span-12"
        />
      </form>
      <JobParamsDialog {...runtime.jobParamsDialogProps} />
    </section>
  );
}
