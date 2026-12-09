"use client";

import {
  ContigsCard,
  InputTypeCard,
  ReadsInputCards,
} from "./mobile-element-detection-input-cards";
import {
  AssemblyParametersCard,
  OutputCard,
} from "./mobile-element-detection-parameters-card";
import { useMobileElementDetectionController } from "./use-mobile-element-detection-controller";
import { JobParamsDialog } from "@/components/services/job-params-dialog";
import { ServiceHeader } from "@/components/services/service-header";
import { ServiceFormFooter } from "@/components/services/form-ui/service-form-footer";
import { serviceCatalog } from "@/lib/services/catalog";
import { mobileElementDetectionInfo } from "@/lib/services/info/mobile-element-detection";

export default function MobileElementDetectionPage() {
  const controller = useMobileElementDetectionController();
  return (
    <section>
      <ServiceHeader
        {...serviceCatalog["mobile-element-detection"]}
        infoPopupTitle={mobileElementDetectionInfo.title}
        infoPopupDescription={mobileElementDetectionInfo.description}
        quickReferenceGuide="https://www.bv-brc.org/docs/quick_references/services/mobile_element/mobile_element_service.html"
        tutorial="https://www.bv-brc.org/docs/tutorial/mobile_element/mobile_element.html"
      />
      <form
        action={() => controller.form.handleSubmit()}
        className="grid grid-cols-1 gap-flow md:grid-cols-12"
      >
        <InputTypeCard controller={controller} />
        {controller.inputType === "reads" ? (
          <>
            <ReadsInputCards controller={controller} />
            <AssemblyParametersCard controller={controller} />
          </>
        ) : (
          <ContigsCard controller={controller} />
        )}
        <OutputCard controller={controller} />
        <div className="space-y-flow md:col-span-12">
          <ServiceFormFooter
            form={controller.form}
            onReset={controller.handleReset}
            isSubmitting={controller.isSubmitting}
            submitDisabled={!controller.canSubmit || !controller.state.isOutputNameValid}
            spinnerClassName="mr-2 size-4"
          />
        </div>
      </form>
      <JobParamsDialog {...controller.jobParamsDialogProps} />
    </section>
  );
}
