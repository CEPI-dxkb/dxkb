import { useWorkspaceDu } from "@/hooks/services/workspace/use-workspace-du";

import { genomeFields } from "@/constants/datafields/genome";
import { genomeSequenceFields } from "@/constants/datafields/genome_sequence";
import { genomeAmrFields } from "@/constants/datafields/genome_amr";
import { genomeFeatureFields } from "@/constants/datafields/genome_feature";
import { biosetFields } from "@/constants/datafields/bioset";
import { proteinFeatureFields } from "@/constants/datafields/protein_feature";
import { epitopeFields } from "@/constants/datafields/epitope";
import { experimentFields } from "@/constants/datafields/experiment";
import { proteinStructureFields } from "@/constants/datafields/protein_structure";
import { sequenceFeatureFields } from "@/constants/datafields/sequence_feature";
import { serologyFields } from "@/constants/datafields/serology";
import { strainFields } from "@/constants/datafields/strain";
import { surveillanceFields } from "@/constants/datafields/surveillance";
import { taxonomyFields } from "@/constants/datafields/taxonomy";
import { ppiFields } from "@/constants/datafields/ppi";
import type { DataFieldMap } from "@/constants/datafields/types";
import type { ReactNode } from "react";
import {
  DetailPanel,
  DetailRow,
  DetailRows,
  PanelBand,
  PanelChip,
  PanelSection,
  detailFieldDisplay,
  hasDetailFieldValue,
  type DetailField,
} from "./index";
import { dataResources, type DataResource } from "@/lib/data-api/types";
import { bandTone } from "@/lib/grid/band-tones";
import { viewIcons } from "@/components/views/view-icons";
import { resourceSingularLabels } from "@/lib/views/resource-singular-labels";
import { isLinkValue, resolveLink } from "./metadata-link-policy";
import { MetadataLink, MetadataLinkButton } from "./metadata-link";
import { formatOwner, formatFileSize } from "@/lib/services/workspace/helpers";
import type { WorkspaceItem } from "@/lib/services/workspace/domain";
import {
  isStrainAccessionField,
  strainAccessionUrlTemplate,
} from "@/lib/strain-view/link-policy";
import { getItemFullPath } from "./info-panel-utils";
import { cleanFeatureProduct } from "@/lib/feature-view/display";
import { cleanProteinFeatureValue } from "@/lib/protein-feature-view/display";
import { fieldNumberFormat, formatNumber } from "@/lib/number-format";
import { WorkspaceItemHeader } from "@/components/workspace/workspace-item-header";
import { WorkspaceItemDetails } from "@/components/workspace/workspace-item-details";

export type InfoPanelProps =
  | {
      variant: "workspace";
      selection: WorkspaceItem[];
      onClose?: () => void;
      onAction?: (actionId: string, selection: WorkspaceItem[]) => void;
    }
  | {
      variant?: "search";
      selectedIds: string[];
      activeTab: string;
      selectedRow?: Record<string, unknown> | null;
      isLoading?: boolean;
      isAllPagesSelected?: boolean;
      totalItems?: number;
      /**
       * Leave out a section with no field values instead of showing "None
       * available".
       */
      hideEmptySections?: boolean;
      hideHeader?: boolean;
    };

function WorkspaceItemDetailContent({
  workspaceItem,
  onClose,
}: {
  workspaceItem: WorkspaceItem;
  onClose?: () => void;
  onAction?: (actionId: string, selection: WorkspaceItem[]) => void;
}) {
  const fullPath = getItemFullPath(workspaceItem);

  const {
    data: diskUsage,
    isPending: isDiskUsageLoading,
    error: diskUsageError,
  } = useWorkspaceDu(fullPath || null);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <WorkspaceItemHeader item={workspaceItem} onClose={onClose} />

      <WorkspaceItemDetails item={workspaceItem}>
        <div>
          <dt className="text-muted-foreground">Workspace Members</dt>
          <dd>
            {formatOwner(workspaceItem.ownerId ?? "")}
            {workspaceItem.permissions?.user === "o"
              ? " (me) – Owner"
              : " – Owner"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Disk Usage</dt>
          <dd>
            {isDiskUsageLoading
              ? "Loading…"
              : diskUsageError
                ? "—"
                : formatFileSize(diskUsage.sizeBytes, { showZero: true })}
          </dd>
        </div>
        {diskUsage !== undefined && (
          <>
            <div>
              <dt className="text-muted-foreground">Files</dt>
              <dd>{diskUsage.files.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Folders</dt>
              <dd>{diskUsage.folders.toLocaleString()}</dd>
            </div>
          </>
        )}
      </WorkspaceItemDetails>
    </div>
  );
}

export function InfoPanel(props: InfoPanelProps) {
  if (props.variant === "workspace") {
    const { selection } = props;
    const isMultiSelect = selection.length > 1;
    const hasSingleSelection = selection.length === 1;

    return (
      <div className="flex size-full flex-col overflow-hidden">
        {isMultiSelect ? (
          <div className="px-4 py-2">
            <DetailPanel.Header
              title={`${String(selection.length)} items selected`}
            />
            <DetailPanel.EmptyState message="Select a single item to view details" />
          </div>
        ) : hasSingleSelection ? (
          <WorkspaceItemDetailContent
            workspaceItem={selection[0]}
            onClose={props.onClose}
            onAction={props.onAction}
          />
        ) : (
          <div className="px-4 py-2">
            <DetailPanel.EmptyState message="Select an item to view details" />
          </div>
        )}
      </div>
    );
  }

  return renderSearchInfoPanel(props);
}

/** A row's stored value for the panel, without the Data API's "undefined <feature_type>" Feature product placeholder or Domains and Motifs' lone "-" InterPro ID (which would otherwise link to `/InterPro/-/`). */
function detailValue(
  activeTab: string,
  fieldId: string,
  row: Record<string, unknown> | null | undefined,
): unknown {
  const value = row?.[fieldId];
  if (activeTab === "genome_feature" && fieldId === "product") {
    return cleanFeatureProduct(value, row?.feature_type) || undefined;
  }
  if (activeTab === "protein_feature" && fieldId === "interpro_id") {
    return cleanProteinFeatureValue(value) || undefined;
  }
  return value;
}

interface SearchDetailField extends DetailField {
  id: string;
}

const dataResourceNames: ReadonlySet<string> = new Set(dataResources);

function isPanelResource(value: string): value is DataResource {
  return dataResourceNames.has(value);
}

/** A scalar shown as text: a string or number as is, anything else (an array, an object, nothing) as "". */
function textValue(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

/** IDs, accessions, checksums and sequences: set in monospace, with a copy button when the value is one string. */
const codeLikeField =
  /(^|_)(id|ids|identifier|accession|accessions|md5|locus_tag|sequence)(_[ab])?$/;

/**
 * The record's band: tinted by its driving field (plan §5.1, `bandTone`),
 * with that value as the first chip, in its tone, and the record's other
 * status-like values after it as neutral chips.
 */
function SearchPanelBand({
  activeTab,
  row,
  kicker,
  emblem,
  title,
  chipFields,
}: {
  activeTab: string;
  row: Record<string, unknown> | null | undefined;
  kicker: string;
  emblem: ReactNode;
  title: string;
  chipFields: readonly string[];
}) {
  const { tone, value } = isPanelResource(activeTab)
    ? bandTone(activeTab, row ?? null)
    : { tone: "neutral" as const, value: null };
  const otherChips = chipFields
    .map((field) => ({ field, text: textValue(row?.[field]).trim() }))
    .filter(({ text }) => text !== "" && text !== value);
  const chips =
    value !== null || otherChips.length > 0 ? (
      <>
        {value !== null && <PanelChip tone={tone}>{value}</PanelChip>}
        {otherChips.map(({ field, text }) => (
          <PanelChip key={field}>{text}</PanelChip>
        ))}
      </>
    ) : undefined;
  return (
    <PanelBand
      tone={tone}
      emblem={emblem}
      kicker={kicker}
      title={title}
      chips={chips}
    />
  );
}

/** A section's rows, or "None available" when none of its fields has a value. */
function SearchDetailRows({ fields }: { fields: SearchDetailField[] }) {
  if (fields.length === 0) {
    return (
      <p className="px-3 py-1.5 text-xs text-muted-foreground italic">
        None available
      </p>
    );
  }
  return (
    <DetailRows pairs>
      {fields.map((field) => {
        const codeLike = codeLikeField.test(field.id);
        const copyable =
          codeLike &&
          (typeof field.value === "string" || typeof field.value === "number");
        return (
          <DetailRow
            key={field.id}
            label={field.label}
            mono={codeLike}
            copyValue={copyable ? String(field.value) : undefined}
          >
            {detailFieldDisplay(field)}
          </DetailRow>
        );
      })}
    </DetailRows>
  );
}

function renderSearchInfoPanel(
  props: Exclude<InfoPanelProps, { variant: "workspace" }>,
) {
  const { selectedIds, activeTab, selectedRow, isLoading } = props;

  if (selectedIds.length === 1 && isLoading) {
    // Busy, so a heading focus Enter asked for waits for the record (`ActionPanelShell`).
    return (
      <div aria-busy="true" className="p-4 text-sm">
        Loading...
      </div>
    );
  }

  let order: string[] = [];
  let fieldFile: DataFieldMap = {};
  let allowedFields: string[] = [];
  let panelTitleField = "";
  let emblem: ReactNode = viewIcons.overview;
  /** Status-like fields shown as neutral chips after the band's driving value. */
  let chipFields: string[] = [];

  switch (activeTab) {
    case "genome":
      panelTitleField = "genome_name";
      emblem = viewIcons.genomes;
      chipFields = ["genome_quality"];
      fieldFile = genomeFields;
      allowedFields = [
        "genome_id",
        "genome_name",
        "other_names",
        "taxon_id",
        "superkingdom",
        "kingdom",
        "phylum",
        "class",
        "order",
        "family",
        "genus",
        "species",
        "genome_status",
        "strain",
        "serovar",
        "biovar",
        "pathovar",
        "mlst",
        "segment",
        "subtype",
        "h_type",
        "n_type",
        "h1_clade_gobal",
        "h1_clade_us",
        "h3_clade",
        "h5_clade",
        "ph1n1_like",
        "lineage",
        "clade",
        "subclade",
        "other_typing",
        "culture_collection",
        "type_strain",
        "reference_genome",
        "completion_date",
        "publication",
        "authors",
        "bioproject_accession",
        "biosample_accession",
        "assembly_accession",
        "sra_accession",
        "genbank_accessions",
        "sequencing_centers",
        "sequencing_status",
        "sequencing_platform",
        "sequencing_depth",
        "assembly_method",
        "chromosomes",
        "plasmids",
        "contigs",
        "genome_length",
        "gc_content",
        "contig_l50",
        "contig_n50",
        "trna",
        "rrna",
        "mat_peptide",
        "cds",
        "genome_quality",
        "coarse_consistency",
        "fine_consistency",
        "checkm_completeness",
        "checkm_contamination",
        "genome_quality_flags",
        "isolation_source",
        "isolation_comments",
        "collection_date",
        "collection_year",
        "season",
        "isolation_country",
        "state_province",
        "geographic_group",
        "geographic_location",
        "other_environmental",
        "host_name",
        "host_common_name",
        "host_gender",
        "host_age",
        "host_health",
        "host_group",
        "lab_host",
        "passage",
        "other_clinical",
        "additional_metadata",
        "comments",
        "date_inserted",
        "date_modified",
      ];
      order = [
        "General Info",
        "Taxonomy Info",
        "Status",
        "Type Info",
        "DB Cross Reference",
        "Sequence Info",
        "Genome Statistics",
        "Annotation Statistics",
        "Genome Quality",
        "Isolate Info",
        "Host Info",
        "Additional Info",
      ];
      break;
    case "genome_sequence":
      panelTitleField = "sequence_id";
      emblem = viewIcons.sequences;
      chipFields = ["sequence_status"];
      fieldFile = genomeSequenceFields;
      allowedFields = [
        "genome_id",
        "genome_name",
        "taxon_id",
        "sequence_id",
        "accession",
        "sequence_status",
        "topology",
        "description",
        "gc_content",
        "length",
        "sequence_md5",
        "release_date",
        "version",
        "date_inserted",
        "date_modified",
      ];
      order = [
        "General Info",
        "Taxonomy Info",
        "Sequence Info",
        "Additional Info",
      ];
      break;
    case "genome_amr":
      panelTitleField = "antibiotic";
      emblem = viewIcons.amrPhenotypes;
      fieldFile = genomeAmrFields;
      allowedFields = [
        "taxon_id",
        "genome_id",
        "genome_name",
        "antibiotic",
        "resistant_phenotype",
        "measurement_sign",
        "measurement_value",
        "measurement_unit",
        "laboratory_typing_method",
        "laboratory_typing_method_version",
        "laboratory_typing_platform",
        "vendor",
        "testing_standard",
        "testing_standard_year",
        "computational_method",
        "computational_method_version",
        "computational_method_performance",
        "evidence",
        "pmid",
      ];
      order = [
        "Summary",
        "Measurement",
        "Laboratory Method",
        "Computational Method",
      ];
      break;
    case "genome_feature":
      panelTitleField = "patric_id";
      emblem = viewIcons.features;
      fieldFile = genomeFeatureFields;
      allowedFields = [
        "genome_id",
        "genome_name",
        "taxon_id",
        "sequence_id",
        "accession",
        "annotation",
        "feature_type",
        "feature_id",
        "alt_locus_tag",
        "patric_id",
        "refseq_locus_tag",
        "protein_id",
        "gene_id",
        "uniprotkb_accession",
        "pdb_accession",
        "start",
        "end",
        "strand",
        "location",
        "segments",
        "codon_start",
        "na_length",
        "aa_length",
        "na_sequence_md5",
        "aa_sequence_md5",
        "gene",
        "date_inserted",
        "product",
        "plfam_id",
        "pgfam_id",
        "sog_id",
        "og_id",
        "go",
        "property",
        "notes",
        "classifier_score",
        "classifier_round",
      ];
      order = [
        "Genome",
        "Source",
        "Identifiers",
        "DB Cross References",
        "Location",
        "Sequences",
        "Annotation",
        "Families",
        "Misc",
        "Provenance",
      ];
      break;
    case "strain":
      panelTitleField = "strain";
      emblem = viewIcons.strains;
      chipFields = ["status"];
      fieldFile = strainFields;
      allowedFields = [
        "taxon_id",
        "family",
        "genus",
        "species",
        "strain",
        "subtype",
        "h_type",
        "n_type",
        "genome_ids",
        "genbank_accessions",
        "segment_count",
        "status",
        "host_group",
        "host_common_name",
        "host_name",
        "lab_host",
        "passage",
        "geographic_group",
        "isolation_country",
        "collection_year",
        "collection_date",
        "season",
        "1_pb2",
        "2_pb1",
        "3_pa",
        "4_ha",
        "5_np",
        "6_na",
        "7_mp",
        "8_ns",
        "s",
        "m",
        "l",
        "other_segments",
        "date_inserted",
      ];
      order = ["Genome Info", "Strain Info"];
      break;
    case "protein_feature":
      panelTitleField = "genome_id";
      emblem = viewIcons.domainsAndMotifs;
      fieldFile = proteinFeatureFields;
      allowedFields = [
        "genome_id",
        "genome_name",
        "taxon_id",
        "patric_id",
        "refseq_locus_tag",
        "gene",
        "product",
        "interpro_id",
        "interpro_description",
        "feature_type",
        "source",
        "source_id",
        "description",
        "classification",
        "score",
        "e_value",
        "evidence",
        "publication",
        "start",
        "end",
        "segments",
        "length",
        "sequence",
        "comments",
        "date_inserted",
      ];
      order = [
        "Genome Info",
        "Sequence Info",
        "Feature Info",
        "Additional Info",
      ];
      break;
    case "epitope":
      panelTitleField = "epitope_id";
      emblem = viewIcons.epitopes;
      fieldFile = epitopeFields;
      allowedFields = [
        "epitope_id",
        "epitope_type",
        "epitope_sequence",
        "organism",
        "taxon_id",
        "protein_name",
        "protein_id",
        "protein_accession",
        "start",
        "end",
        "host_name",
        "total_assays",
        "assay_results",
        "bcell_assays",
        "tcell_assays",
        "mhc_assays",
        "comments",
        "date_inserted",
      ];
      order = ["Epitope Info", "Additional Info"];
      break;
    case "protein_structure":
      panelTitleField = "pdb_id";
      emblem = viewIcons.proteinStructures;
      fieldFile = proteinStructureFields;
      allowedFields = [
        "pdb_id",
        "title",
        "organism_name",
        "taxon_id",
        "genome_id",
        "patric_id",
        "uniprotkb_accession",
        "gene",
        "product",
        "method",
        "resolution",
        "pmid",
        "institution",
        "authors",
        "release_date",
        "file_path",
        "date_inserted",
      ];
      order = ["General Info", "Structure Info", "Additional Info"];
      break;
    case "surveillance":
      panelTitleField = "sample_identifier";
      emblem = viewIcons.surveillance;
      fieldFile = surveillanceFields;
      allowedFields = [
        "project_identifier",
        "contributing_institution",
        "sample_identifier",
        "sample_accession",
        "sample_material",
        "sample_transport_medium",
        "sample_receipt_date",
        "longitudinal_study",
        "embargo_end_date",
        "collector_name",
        "collector_institution",
        "contact_email_address",
        "collection_date",
        "collection_year",
        "collection_season",
        "collection_country",
        "collection_state_province",
        "collection_city",
        "collection_poi",
        "collection_latitude",
        "collection_longitude",
        "geographic_group",
        "pathogen_test_type",
        "pathogen_test_interpretation",
        "species",
        "pathogen_type",
        "subtype",
        "strain",
        "host_identifier",
        "host_id_type",
        "host_species",
        "host_common_name",
        "host_group",
        "host_sex",
        "host_age",
        "host_habitat",
        "host_natural_state",
        "host_capture_status",
        "host_health",
        "exposure",
        "duration_of_exposure",
        "exposure_type",
        "use_of_personal_protective_equipment",
        "primary_living_situation",
        "nursing_home_residence",
        "daycare_attendance",
        "travel_history",
        "profession",
        "pregnancy",
        "trimester_of_pregnancy",
        "breastfeeding",
        "hospitalized",
        "hospitalization_duration",
        "intensive_care_unit",
        "chest_imaging_interpretation",
        "ventilation",
        "oxygen_saturation",
        "ecmo",
        "dialysis",
        "disease_status",
        "days_elapsed_to_disease_status",
        "tobacco_use",
        "packs_per_day_for_how_many_years",
        "chronic_conditions",
        "maintenance_medication",
        "types_of_allergies",
        "influenza_like_illness_over_the_past_year",
        "infections_within_five_years",
        "human_leukocyte_antigens",
        "symptoms",
        "onset_hours",
        "sudden_onset",
        "diagnosis",
        "pre_visit_medication",
        "post_visit_medication",
        "treatment_type",
        "treatment",
        "initiation_of_treatment",
        "duration_of_treatment",
        "treatment_dosage",
        "vaccination_type",
        "days_elapsed_to_vaccination",
        "source_of_vaccine_information",
        "vaccine_lot_number",
        "vaccine_manufacturer",
        "vaccine_dosage",
        "other_vaccinations",
        "additional_metadata",
        "comments",
      ];
      order = [
        "Sample Info",
        "Sample Collection",
        "Sample Tests",
        "Host Info",
        "Environmental Exposure",
        "Clinical Data",
        "Medical History",
        "Symptoms/Diagnosis",
        "Treatment",
        "Vaccination",
        "Other",
      ];
      break;
    case "serology":
      panelTitleField = "sample_identifier";
      emblem = viewIcons.serology;
      fieldFile = serologyFields;
      allowedFields = [
        "project_identifier",
        "contributing_institution",
        "sample_identifier",
        "host_identifier",
        "host_type",
        "host_species",
        "host_common_name",
        "host_sex",
        "host_age",
        "host_age_group",
        "host_health",
        "collection_country",
        "collection_state",
        "collection_city",
        "collection_date",
        "collection_year",
        "geographic_group",
        "test_type",
        "test_result",
        "test_interpretation",
        "serotype",
        "comments",
      ];
      order = [
        "Sample Info",
        "Host Info",
        "Sample Collection",
        "Sample Tests",
        "Other",
      ];
      break;
    case "ppi":
      panelTitleField = "interactor_a";
      emblem = viewIcons.interactions;
      fieldFile = ppiFields;
      allowedFields = [
        "genome_id_a",
        "genome_name_a",
        "interactor_a",
        "interactor_type_a",
        "feature_id_a",
        "refseq_locus_tag_a",
        "gene_a",
        "interactor_desc_a",
        "taxon_id_a",
        "genome_id_b",
        "genome_name_b",
        "interactor_b",
        "interactor_type_b",
        "feature_id_b",
        "refseq_locus_tag_b",
        "gene_b",
        "interactor_desc_b",
        "taxon_id_b",
        "category",
        "interaction_type",
        "detection_method",
        "evidence",
        "pubmed",
        "score",
        "source_db",
        "domain_a",
        "domain_b",
        "date_inserted",
        "date_modified",
      ];
      order = ["Interactor A", "Interactor B", "Interaction", "Other"];
      break;
    case "taxonomy":
      panelTitleField = "taxon_name";
      emblem = viewIcons.taxonomy;
      fieldFile = taxonomyFields;
      allowedFields = [
        "taxon_id",
        "taxon_name",
        "taxon_rank",
        "other_names",
        "genetic_code",
        "lineage_ids",
        "lineage_names",
        "parent_id",
        "division",
        "description",
        "genomes",
      ];
      order = ["Taxon Info", "Lineage"];
      break;
    case "experiment":
      panelTitleField = "exp_name";
      emblem = viewIcons.experiments;
      fieldFile = experimentFields;
      allowedFields = [
        "exp_id",
        "study_name",
        "study_title",
        "study_description",
        "study_pi",
        "study_institution",
        "exp_name",
        "exp_title",
        "exp_description",
        "exp_poc",
        "experimenters",
        "public_repository",
        "public_identifier",
        "exp_type",
        "measurement_technique",
        "organism",
        "strain",
        "treatment_type",
        "treatment_name",
        "treatment_amount",
        "treatment_duration",
        "samples",
        "biosets",
        "genome_id",
        "additional_metadata",
      ];
      order = ["Study Info", "Experiment Info", "Additional Metadata"];
      break;
    case "bioset":
      panelTitleField = "bioset_name";
      emblem = viewIcons.biosets;
      fieldFile = biosetFields;
      allowedFields = [
        "exp_id",
        "exp_name",
        "exp_title",
        "exp_type",
        "bioset_id",
        "bioset_name",
        "bioset_description",
        "bioset_type",
        "analysis_method",
        "bioset_criteria",
        "result_type",
        "protocol",
        "bioset_result",
        "organism",
        "strain",
        "treatment_type",
        "treatment_name",
        "treatment_amount",
        "treatment_duration",
        "entity_count",
        "additional_metadata",
      ];
      order = [
        "Experiment Info",
        "Bioset Info",
        "Treatment",
        "Additional Metadata",
      ];
      break;
    case "sequence_feature":
      panelTitleField = "sf_name";
      emblem = viewIcons.sfvt;
      fieldFile = sequenceFeatureFields;
      allowedFields = [
        "sf_name",
        "sf_id",
        "gene",
        "length",
        "variant_types",
        "sf_category",
        "segments",
        "source_strain",
        "product",
        "evidence_code",
        "source",
        "additional_metadata",
        "segment",
        "subtype",
        "comments",
      ];
      order = ["Sequence Feature", "Variant Type"];
      break;
  }

  interface DisplayColumn {
    id: string;
    label: string;
    visible: boolean;
    group: string;
    link?: string;
    linkType?: string;
    linkText?: string;
  }
  const allowedFieldIds = new Set(allowedFields);
  const displayColumns: DisplayColumn[] = Object.values(fieldFile).map((o) => ({
    id: o.field,
    label: o.label,
    visible: !o.hidden,
    group: o.group,
    link:
      o.link ??
      (activeTab === "strain" && isStrainAccessionField(o.field)
        ? strainAccessionUrlTemplate
        : undefined),
    linkType: o.linkType,
    linkText: o.linkText,
  }));

  const grouped = displayColumns.reduce<
    Record<string, DisplayColumn[] | undefined>
  >((acc: Record<string, DisplayColumn[] | undefined>, item) => {
    const g = (item.group as string | undefined) ?? "";
    if (!acc[g]) acc[g] = [];
    acc[g].push(item);
    return acc;
  }, {});

  return (
    <DetailPanel>
      {selectedIds.length === 1 ? (
        <>
          {!props.hideHeader && (
            <SearchPanelBand
              activeTab={activeTab}
              row={selectedRow}
              kicker={
                isPanelResource(activeTab)
                  ? resourceSingularLabels[activeTab]
                  : "Record"
              }
              emblem={emblem}
              // Never an empty heading (Enter focuses it): a record missing its
              // title field is named by its id.
              title={
                textValue(selectedRow?.[panelTitleField]).trim() ||
                selectedIds[0]
              }
              chipFields={chipFields}
            />
          )}
          {order.map((group) => {
            const items = (grouped[group] || []).filter((item) =>
              allowedFieldIds.has(item.id),
            );
            if (items.length === 0) return null;

            function detailField(item: DisplayColumn): DetailField {
              const fieldId = item.id;
              const rawValue = detailValue(activeTab, fieldId, selectedRow);
              // Separators, GC content or e-value (DXKBCORE-407); links still
              // resolve from the stored value.
              const format = fieldNumberFormat(fieldId);

              if (!item.link) {
                return { label: item.label, value: rawValue, format };
              }
              const linkTemplate = item.link;

              if (Array.isArray(rawValue)) {
                const resolvedValues = rawValue
                  .filter(isLinkValue)
                  .map((value) => ({
                    value,
                    href: resolveLink(
                      linkTemplate,
                      { ...selectedRow, [fieldId]: value },
                      fieldId,
                    ),
                  }));
                // Every item resolved to nothing: use `undefined` so the row is
                // suppressed.
                if (!resolvedValues.some((entry) => entry.href !== undefined)) {
                  return { label: item.label, value: undefined };
                }
                return {
                  label: item.label,
                  value: rawValue,
                  render: function renderArrayLinks() {
                    return (
                      <span className="flex flex-wrap gap-x-2 gap-y-1">
                        {resolvedValues.map(function renderLink(
                          { value, href },
                          index,
                        ) {
                          if (href === undefined) return null;
                          return (
                            <MetadataLink
                              key={`${String(value)}-${String(index)}`}
                              href={href}
                            >
                              {String(value)}
                            </MetadataLink>
                          );
                        })}
                      </span>
                    );
                  },
                };
              }

              const href = resolveLink(
                linkTemplate,
                selectedRow ?? {},
                fieldId,
              );
              if (href === undefined) {
                return { label: item.label, value: rawValue, format };
              }

              if (item.linkType === "button") {
                return {
                  label: item.label,
                  value: rawValue,
                  render: () => (
                    <MetadataLinkButton href={href}>
                      {item.linkText ?? "View"}
                    </MetadataLinkButton>
                  ),
                };
              }

              return {
                label: item.label,
                value: rawValue,
                render: () => (
                  <MetadataLink href={href}>
                    {format ? formatNumber(format, rawValue) : String(rawValue)}
                  </MetadataLink>
                ),
              };
            }
            const fields: SearchDetailField[] = items.map((item) => ({
              id: item.id,
              ...detailField(item),
            }));

            const visibleFields = fields.filter(hasDetailFieldValue);
            if (props.hideEmptySections && visibleFields.length === 0) {
              return null;
            }

            return (
              <PanelSection key={group} title={group}>
                <SearchDetailRows fields={visibleFields} />
              </PanelSection>
            );
          })}
        </>
      ) : (
        <p className="truncate px-3 py-2 text-sm font-semibold">
          {props.isAllPagesSelected && props.totalItems
            ? `All ${props.totalItems.toLocaleString()} rows selected`
            : `${String(selectedIds.length)} rows selected`}
        </p>
      )}
    </DetailPanel>
  );
}
