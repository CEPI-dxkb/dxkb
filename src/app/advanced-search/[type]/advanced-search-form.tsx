"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { listHref } from "@/lib/views/hrefs";
import { AnyOfCard, FieldCard, KeywordCard, RangeCard } from "./advanced-search-fields";
import {
  advancedSearchRql,
  rangeInputId,
  type AdvancedSearchSpec,
} from "./advanced-search-specs";

const emptySet: ReadonlySet<string> = new Set();

function toggled(set: ReadonlySet<string>, value: string): ReadonlySet<string> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

export function AdvancedSearchForm({ spec }: { spec: AdvancedSearchSpec }) {
  const router = useRouter();

  const [keyword, setKeyword] = useState("");
  const [text, setText] = useState<Readonly<Partial<Record<string, string>>>>({});
  const [flags, setFlags] = useState(emptySet);
  const [picked, setPicked] = useState(emptySet);

  const setField = (id: string, value: string) => {
    setText((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = (e: React.SubmitEvent) => {
    e.preventDefault();
    const rql = advancedSearchRql(spec, { text, flags: [...flags], picked: [...picked] });
    router.push(listHref(spec.listPath, { rql, keyword: keyword.trim() || undefined }));
  };

  const handleReset = () => {
    setKeyword("");
    setText({});
    setFlags(emptySet);
    setPicked(emptySet);
  };

  return (
    <form onSubmit={handleSubmit} onReset={handleReset} className="space-y-flow">
      <KeywordCard value={keyword} onChange={setKeyword} />

      {spec.cards.map((card) => (
        <FieldCard key={card.title} card={card} values={text} onChange={setField} />
      ))}

      {spec.ranges?.map(({ kind }) => {
        const fromId = rangeInputId(kind, "from");
        const toId = rangeInputId(kind, "to");
        return (
          <RangeCard
            key={kind}
            kind={kind}
            from={text[fromId] ?? ""}
            to={text[toId] ?? ""}
            onFromChange={(value) => {
              setField(fromId, value);
            }}
            onToChange={(value) => {
              setField(toId, value);
            }}
          />
        );
      })}

      {spec.flags?.map((flag) => (
        <div key={flag.id} className="flex items-center gap-2">
          <Checkbox
            id={flag.id}
            checked={flags.has(flag.id)}
            onCheckedChange={() => {
              setFlags((prev) => toggled(prev, flag.id));
            }}
          />
          <Label htmlFor={flag.id}>{flag.label}</Label>
        </div>
      ))}

      {spec.anyOf && (
        <AnyOfCard
          title={spec.anyOf.title}
          id={spec.anyOf.id}
          options={spec.anyOf.options}
          picked={picked}
          onToggle={(option) => {
            setPicked((prev) => toggled(prev, option));
          }}
        />
      )}

      <div className="service-form-controls">
        <Button type="reset" variant="outline">Reset</Button>
        <Button type="submit" variant="cta">Search</Button>
      </div>
    </form>
  );
}
