"use client";

import { useState } from "react";
import type { MeasurementPoint } from "@/modules/catalogue/content";
import { CellInput } from "../../_components/action-form";

/**
 * The size chart grid with a choice of measurements: only the ticked columns are shown and sent. A column with saved
 * values starts ticked; on an empty chart every column starts ticked, so the Owner removes what does not apply rather
 * than the system guessing a garment type. Saving replaces the whole chart, so an unticked column's values are removed.
 */
export function SizeChartEditor({
  sizes,
  points,
  labels,
  values,
}: {
  sizes: string[];
  points: readonly MeasurementPoint[];
  labels: Record<MeasurementPoint, string>;
  /** Saved values in centimetres, keyed `${size}|${point}`. */
  values: Record<string, string>;
}) {
  const used = points.filter((p) => sizes.some((s) => values[`${s}|${p}`]));
  const [shown, setShown] = useState<Set<MeasurementPoint>>(() => new Set(used.length ? used : points));
  const columns = points.filter((p) => shown.has(p));
  const toggle = (p: MeasurementPoint) =>
    setShown((current) => {
      const next = new Set(current);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-sm font-semibold">Measurements in this chart</legend>
        <p className="text-[0.8125rem] text-muted-foreground">Untick what this product does not need. An unticked measurement is removed from the chart when you save.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {points.map((p) => (
            <label key={p} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[#d6d0c6] bg-card px-3 text-sm font-medium transition-colors duration-150 hover:border-input has-[:checked]:border-primary has-[:checked]:bg-tape-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring lg:min-h-9">
              <input type="checkbox" checked={shown.has(p)} onChange={() => toggle(p)} className="size-4 focus:outline-none" />
              {labels[p]}
            </label>
          ))}
        </div>
      </fieldset>
      {columns.length === 0 ? (
        <p className="rounded-lg border border-[#ecd9a8] bg-warning-soft px-4 py-3 text-sm text-[#4f3500]">No measurement is ticked: saving now leaves the size chart empty.</p>
      ) : null}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-auto min-w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="sticky left-0 bg-[#f7f6f3] px-4 py-2.5 text-left font-semibold">
                Size
              </th>
              {points.map((p) => (
                <th key={p} scope="col" hidden={!shown.has(p)} className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">
                  {labels[p]} <span className="font-normal">(cm)</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sizes.map((size, i) => (
              <tr key={size} className="border-t">
                <th scope="row" className="sticky left-0 bg-card px-4 py-2 text-left font-semibold whitespace-nowrap">
                  {size}
                </th>
                {points.map((p) => (
                  <td key={p} hidden={!shown.has(p)} className="px-3 py-2">
                    <CellInput name={`m${i}${p}`} label={`${labels[p]} (cm), size ${size}`} defaultValue={values[`${size}|${p}`] ?? ""} disabled={!shown.has(p)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
