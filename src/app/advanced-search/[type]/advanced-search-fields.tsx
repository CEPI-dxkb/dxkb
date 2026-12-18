import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  ServiceCardHeader,
  ServiceCardContent,
  ServiceCardTitle,
} from "@/components/services/form-ui/service-card";
import { ServiceInput } from "@/components/services/form-ui/service-input";
import { ServiceLabel } from "@/components/services/form-ui/service-label";
import {
  rangeInputId,
  type RangeKind,
  type SearchCardSpec,
} from "./advanced-search-specs";

interface FieldProps {
  value: string;
  onChange: (value: string) => void;
}

function SearchCard({
  title,
  grid = false,
  children,
}: {
  title: string;
  grid?: boolean;
  children: ReactNode;
}) {
  return (
    <Card>
      <ServiceCardHeader>
        <ServiceCardTitle>{title}</ServiceCardTitle>
      </ServiceCardHeader>
      <ServiceCardContent>
        {grid ? (
          <div className="service-card-content-grid">{children}</div>
        ) : (
          children
        )}
      </ServiceCardContent>
    </Card>
  );
}

function SearchTextField({
  id,
  label,
  placeholder,
  wide = false,
  value,
  onChange,
}: FieldProps & {
  id: string;
  label: string;
  placeholder: string;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "service-card-row-item md:col-span-2" : "service-card-row-item"}>
      <ServiceLabel htmlFor={id}>{label}</ServiceLabel>
      <ServiceInput
        id={id}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  );
}

export function KeywordCard({ value, onChange }: FieldProps) {
  return (
    <SearchCard title="Keyword">
      <SearchTextField
        id="keyword"
        label="Keyword"
        placeholder="Search term"
        value={value}
        onChange={onChange}
      />
    </SearchCard>
  );
}

export function FieldCard({
  card,
  values,
  onChange,
}: {
  card: SearchCardSpec;
  values: Readonly<Partial<Record<string, string>>>;
  onChange: (id: string, value: string) => void;
}) {
  return (
    <SearchCard title={card.title} grid>
      {card.fields.map((field) => (
        <SearchTextField
          key={field.id}
          id={field.id}
          label={field.label}
          placeholder={field.placeholder}
          wide={field.wide}
          value={values[field.id] ?? ""}
          onChange={(value) => {
            onChange(field.id, value);
          }}
        />
      ))}
    </SearchCard>
  );
}

export function AnyOfCard({
  title,
  id,
  options,
  picked,
  onToggle,
}: {
  title: string;
  id: string;
  options: readonly string[];
  picked: ReadonlySet<string>;
  onToggle: (option: string) => void;
}) {
  return (
    <SearchCard title={title}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
        {options.map((option) => (
          <div key={option} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-${option}`}
              checked={picked.has(option)}
              onCheckedChange={() => {
                onToggle(option);
              }}
            />
            <Label htmlFor={`${id}-${option}`}>{option}</Label>
          </div>
        ))}
      </div>
    </SearchCard>
  );
}

const datePlaceholder = "YYYY or YYYY-MM or YYYY-MM-DD";

const rangeKinds = {
  year: {
    title: "Collection Year",
    unit: "",
    inputProps: { type: "number", min: 1900, max: 2100 },
    placeholders: { from: "e.g. 2010", to: "e.g. 2024" },
  },
  date: {
    title: "Collection Date",
    unit: "",
    inputProps: {},
    placeholders: { from: datePlaceholder, to: datePlaceholder },
  },
  length: {
    title: "Genome Length",
    unit: " (bp)",
    inputProps: { type: "number", min: 0 },
    placeholders: { from: "e.g. 10000", to: "e.g. 50000" },
  },
} as const;

function RangeField({
  kind,
  edge,
  value,
  onChange,
}: FieldProps & {
  kind: RangeKind;
  edge: "from" | "to";
}) {
  const id = rangeInputId(kind, edge);
  const { unit, inputProps, placeholders } = rangeKinds[kind];
  return (
    <div className="service-card-row-item">
      <ServiceLabel htmlFor={id}>{`${edge === "from" ? "From" : "To"}${unit}`}</ServiceLabel>
      <ServiceInput
        id={id}
        {...inputProps}
        placeholder={placeholders[edge]}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
      />
    </div>
  );
}

export function RangeCard({
  kind,
  from,
  to,
  onFromChange,
  onToChange,
}: {
  kind: RangeKind;
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}) {
  return (
    <SearchCard title={rangeKinds[kind].title} grid>
      <RangeField kind={kind} edge="from" value={from} onChange={onFromChange} />
      <RangeField kind={kind} edge="to" value={to} onChange={onToChange} />
    </SearchCard>
  );
}
