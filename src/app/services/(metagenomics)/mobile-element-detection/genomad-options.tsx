"use client";

import type { MobileElementDetectionForm } from "./use-mobile-element-detection-controller";
import {
  AssemblyAdvancedSection,
  AssemblyNumberField,
  asAssemblyParamsForm,
} from "@/components/services/assembly/assembly-advanced-options";
import { ServiceFieldLabel } from "@/components/services/form-ui/service-field";
import { ServiceSelectTrigger } from "@/components/services/form-ui/service-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FieldErrors, FieldItem } from "@/components/ui/tanstack-form";
import {
  genomadCompositionOptions,
  genomadFilteringPresetOptions,
  genomadSwitchFields,
} from "@/lib/forms/(metagenomics)/mobile-element-detection/mobile-element-detection-form-utils";
import { mobileElementDetectionGenomadInfo } from "@/lib/services/info/mobile-element-detection";

/** The geNomad group of Advanced Options (Reads mode only, as legacy). */
export function GenomadOptions({ form }: { form: MobileElementDetectionForm }) {
  return (
    <AssemblyAdvancedSection info={mobileElementDetectionGenomadInfo}>
      <div className="space-y-4">
        <div className="service-card-content-grid">
          <form.Field name="filtering_preset">
            {(field) => (
              <FieldItem>
                <ServiceFieldLabel field={field}>Filtering preset</ServiceFieldLabel>
                <Select
                  items={genomadFilteringPresetOptions}
                  value={field.state.value}
                  onValueChange={(value) => {
                    const option = genomadFilteringPresetOptions.find(
                      (item) => item.value === value,
                    );
                    if (option) field.handleChange(option.value);
                  }}
                >
                  <ServiceSelectTrigger id={field.name} aria-label="Filtering preset">
                    <SelectValue />
                  </ServiceSelectTrigger>
                  <SelectContent>
                    {genomadFilteringPresetOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldErrors field={field} />
              </FieldItem>
            )}
          </form.Field>
          <form.Field name="composition">
            {(field) => (
              <FieldItem>
                <ServiceFieldLabel field={field}>Composition</ServiceFieldLabel>
                <Select
                  items={genomadCompositionOptions}
                  value={field.state.value}
                  onValueChange={(value) => {
                    const option = genomadCompositionOptions.find(
                      (item) => item.value === value,
                    );
                    if (option) field.handleChange(option.value);
                  }}
                >
                  <ServiceSelectTrigger id={field.name} aria-label="Composition">
                    <SelectValue />
                  </ServiceSelectTrigger>
                  <SelectContent>
                    {genomadCompositionOptions.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldErrors field={field} />
              </FieldItem>
            )}
          </form.Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {genomadSwitchFields.map(([name, label]) => (
            <form.Field key={name} name={name}>
              {(field) => (
                <FieldItem className="flex flex-col items-start justify-between">
                  <ServiceFieldLabel field={field}>{label}</ServiceFieldLabel>
                  <Switch
                    id={field.name}
                    checked={field.state.value}
                    onCheckedChange={field.handleChange}
                  />
                </FieldItem>
              )}
            </form.Field>
          ))}
        </div>
        <div className="service-card-content-grid">
          <AssemblyNumberField
            form={asAssemblyParamsForm(form)}
            name="debug"
            label="Debug level"
            min={0}
            max={3}
            stepper={1}
          />
        </div>
      </div>
    </AssemblyAdvancedSection>
  );
}
