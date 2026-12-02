"use client";

import { Download, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";

export type DatasetInfo = { name: string; title: string; personalData: boolean; dateFilter: string | null; orderFilters: boolean };
type Choice = { name: string; label: string; options: { value: string; label: string }[] };

/**
 * The export form: the dataset first, then what that dataset holds and which filters apply to it, said beside the form before
 * anything is downloaded. Filters that do not apply are disabled (the server refuses them too). It posts to the download route,
 * which records the request before reading any data and streams the file back; nothing is kept on the server.
 */
export function ExportForm({ datasets, choices, maxRangeDays, maxRows }: { datasets: DatasetInfo[]; choices: Choice[]; maxRangeDays: number; maxRows: number }) {
  const [name, setName] = useState("");
  const chosen = datasets.find((d) => d.name === name) ?? null;
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <form method="post" action="/admin/exports/download" className="space-y-5 rounded-xl border bg-card px-5 py-4 shadow-panel" aria-label="New export">
        <h2 className="text-[0.9375rem] font-semibold">New export</h2>
        <div className="space-y-1.5">
          <Label htmlFor="dataset">
            Dataset <span className="font-normal text-muted-foreground">(required)</span>
          </Label>
          <NativeSelect id="dataset" name="dataset" required value={name} onChange={(e) => setName(e.target.value)} aria-describedby="dataset-about">
            <option value="" disabled>
              Choose a dataset
            </option>
            {datasets.map((d) => (
              <option key={d.name} value={d.name}>
                {d.title}
                {d.personalData ? " (contains customer contact details)" : ""}
              </option>
            ))}
          </NativeSelect>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold">
            Format <span className="font-normal text-muted-foreground">(required)</span>
          </legend>
          <div className="flex flex-wrap gap-x-5">
            {[
              ["xlsx", "Excel (.xlsx)"],
              ["csv", "CSV (UTF-8)"],
              ["json", "JSON"],
            ].map(([value, text]) => (
              <label key={value} className="flex min-h-11 items-center gap-2 text-sm lg:min-h-9">
                <input type="radio" name="format" value={value} required defaultChecked={value === "xlsx"} className="size-4 accent-primary" />
                {text}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">
            Filters <span className="font-normal text-muted-foreground">(optional; empty for everything)</span>
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="from">From (Bangladesh date)</Label>
              <Input id="from" name="from" type="date" disabled={chosen !== null && !chosen.dateFilter} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="to">To (included)</Label>
              <Input id="to" name="to" type="date" aria-describedby="to-hint" disabled={chosen !== null && !chosen.dateFilter} />
              <p id="to-hint" className="text-xs text-muted-foreground">
                Both dates or neither; at most {maxRangeDays} days.
              </p>
            </div>
            {choices.map((c) => (
              <div key={c.name} className="space-y-1.5">
                <Label htmlFor={c.name}>{c.label}</Label>
                <NativeSelect id={c.name} name={c.name} defaultValue="" disabled={chosen !== null && !chosen.orderFilters}>
                  <option value="">Any</option>
                  {c.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            ))}
          </div>
        </fieldset>
        <Button type="submit">
          <Download aria-hidden="true" />
          Download
        </Button>
      </form>

      <section aria-labelledby="dataset-about-heading" className="rounded-xl border bg-card shadow-panel lg:sticky lg:top-20">
        <h2 id="dataset-about-heading" className="px-5 pt-4 pb-3 text-[0.9375rem] font-semibold">
          About this export
        </h2>
        <div id="dataset-about" aria-live="polite" className="space-y-3 border-t px-5 py-4 text-sm">
          {chosen ? (
            <>
              <p className="font-medium">{chosen.title}</p>
              {chosen.personalData ? (
                <p className="flex items-start gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[#5c3a14]">
                  <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  Contains customer names, phone numbers and addresses. Keep the file private and delete it when done.
                </p>
              ) : (
                <Badge tone="neutral">No customer contact details</Badge>
              )}
              <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5">
                <dt className="text-muted-foreground">Dates</dt>
                <dd>{chosen.dateFilter ? `Filtered by ${chosen.dateFilter}` : "No date filter: always every record"}</dd>
                <dt className="text-muted-foreground">Order filters</dt>
                <dd>{chosen.orderFilters ? "Source and statuses apply" : "Do not apply"}</dd>
              </dl>
            </>
          ) : (
            <p className="text-muted-foreground">Choose a dataset to see what it contains and which filters apply.</p>
          )}
          <ul className="list-disc space-y-1 border-t pt-3 pl-4 text-xs text-muted-foreground">
            <li>The file downloads at once and nothing is kept on the server. Each request is recorded below with who made it.</li>
            <li>At most {maxRows.toLocaleString("en-IN")} rows; a larger export is refused, not cut short.</li>
            <li>Amounts are whole paisa (100 paisa = ৳1). Excel and CSV show Bangladesh time; JSON shows UTC.</li>
            <li>For phone numbers use Excel: a CSV opened in Excel drops the leading zero.</li>
            <li>Not a backup: an export cannot restore the system.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
