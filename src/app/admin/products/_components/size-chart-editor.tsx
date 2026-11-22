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
        <p className="text-[0.8125rem] text-gray-600">Untick what this product does not need. An unticked measurement is removed from the chart when you save.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {points.map((p) => (
            <label key={p} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-[1.5px] border-gray-300 bg-white px-3.5 text-[0.9375rem] font-medium hover:border-gray-900 has-[:checked]:border-gray-900 has-[:checked]:bg-amber-100 lg:min-h-9">
              <input type="checkbox" checked={shown.has(p)} onChange={() => toggle(p)} className="h-4.5 w-4.5" />
              {labels[p]}
            </label>
          ))}
        </div>
      </fieldset>
      {columns.length === 0 ? (
        <p className="rounded-xl bg-[var(--color-sf-warn-soft)] px-4 py-3 text-sm">No measurement is ticked: saving now leaves the size chart empty.</p>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="of-table w-auto min-w-full">
          <thead>
            <tr>
              <th scope="col">Size</th>
              {points.map((p) => (
                <th key={p} scope="col" hidden={!shown.has(p)}>
                  {labels[p]} <span className="font-normal">(cm)</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sizes.map((size, i) => (
              <tr key={size}>
                <th scope="row" className="font-medium whitespace-nowrap">
                  {size}
                </th>
                {points.map((p) => (
                  <td key={p} hidden={!shown.has(p)}>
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
