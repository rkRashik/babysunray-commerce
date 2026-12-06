"use client";

import { Field } from "../../_components/action-form";

const LANGS = [
  { suffix: "En", name: "English", native: "English", lang: undefined },
  { suffix: "Bn", name: "Bangla", native: "বাংলা", lang: "bn" },
] as const;

/** One text in both languages, side by side (one under the other on a phone), so each pair is compared line by line. */
export function BilingualPair({ name, label, max, multiline = false, rows, hint, values }: { name: string; label: string; max: number; multiline?: boolean; rows?: number; hint?: string; values?: Record<string, string> }) {
  return (
    <fieldset className="min-w-0">
      <legend className="float-left mb-1.5 w-full text-sm font-semibold">{label}</legend>
      <div className="clear-left grid gap-x-4 gap-y-3 md:grid-cols-2">
        {LANGS.map((l) => (
          <Field key={l.suffix} name={`${name}${l.suffix}`} label={`${label} (${l.name})`} shortLabel={l.native} maxLength={max} multiline={multiline} rows={rows} lang={l.lang} defaultValue={values?.[`${name}${l.suffix}`]} wide />
        ))}
      </div>
      {hint ? <p className="mt-1.5 text-[0.8125rem] text-muted-foreground">{hint}</p> : null}
    </fieldset>
  );
}
