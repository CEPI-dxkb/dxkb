export interface TimelineItemType {
    id: number;
    title: string;
    description?: string;
    time: string;
  }

export interface TaxonomyItem {
  taxon_id: number;
  taxon_name: string;
  taxon_rank?: string;
  lineage_names?: string[];
  division?: string;
}

export interface TaxonomySelectorProps {
  value?: TaxonomyItem | null;
  onChange?: (item: TaxonomyItem | null) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
}