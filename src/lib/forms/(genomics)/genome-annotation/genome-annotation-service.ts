import { applyTaxonomyIdWithLookup } from "@/lib/forms/taxonomy-lookup";
import { createServiceDefinition } from "@/lib/services/service-definition";

import {
  defaultGenomeAnnotationFormValues,
  type GenomeAnnotationFormData,
} from "./genome-annotation-form-schema";
import {
  generateOutputFileName,
  taxonNameFromScientificName,
  transformGenomeAnnotationParams,
} from "./genome-annotation-form-utils";

export const genomeAnnotationService =
  createServiceDefinition<GenomeAnnotationFormData>({
    serviceName: "GenomeAnnotation",
    displayName: "Genome Annotation",
    defaultValues: defaultGenomeAnnotationFormValues,
    transformParams: transformGenomeAnnotationParams,
    rerun: {
      fields: ["contigs", "recipe", "output_path", "output_file"],
      onApply: (rerunData, form) => {
        // Restore job values first so a taxonomy outage leaves a submittable form.
        const myLabel =
          typeof rerunData.my_label === "string" ? rerunData.my_label : "";
        const outputFile =
          typeof rerunData.output_file === "string" ? rerunData.output_file : "";
        // The Output Name is rebuilt from the taxon and label, never kept from the
        // job: an older job's is the shortened "<last word> <label>" (DXKBCORE-386),
        // and the lookup below can refresh the taxon name.
        const syncOutputName = (taxonName: string) => {
          if (taxonName && myLabel) {
            form.setFieldValue(
              "output_file",
              generateOutputFileName(taxonName, myLabel),
            );
          }
        };
        if (typeof rerunData.scientific_name === "string") {
          const taxonName = taxonNameFromScientificName(
            rerunData.scientific_name,
            myLabel,
            outputFile,
          );
          form.setFieldValue("scientific_name", taxonName);
          syncOutputName(taxonName);
        }
        if (myLabel) {
          form.setFieldValue("my_label", myLabel);
        }
        const taxonomyId =
          typeof rerunData.taxonomy_id === "string"
            ? rerunData.taxonomy_id
            : typeof rerunData.taxonomy_id === "number"
              ? String(rerunData.taxonomy_id)
              : "";
        if (taxonomyId) {
          applyTaxonomyIdWithLookup(taxonomyId, form, {
            onResolved: syncOutputName,
          });
        }
      },
    },
  });
