"use client";

import { Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { inputClass } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { MeasurementPoint } from "@/modules/catalogue/content";
import { useFormError } from "../../_components/action-form";

const CHIP =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors duration-150 lg:min-h-9 [&_svg]:size-4 [&_svg]:text-muted-foreground";

/**
 * The size chart: one row per size and one column per measurement in use; on a phone, one card per size with two fields a
 * row. A measurement with values always has its column, so nothing saved is ever out of sight, and taking it out asks first.
 * Saving replaces the whole chart; an empty field is no value.
 */
export function SizeChartEditor({
  sizes,
  points,
  start,
  labels,
  values: saved,
}: {
  sizes: string[];
  points: readonly MeasurementPoint[];
  /** The columns an empty chart opens with. */
  start: MeasurementPoint[];
  labels: Record<MeasurementPoint, string>;
  /** Saved values in centimetres, keyed `${size}|${point}`. */
  values: Record<string, string>;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState(saved);
  const used = points.filter((p) => sizes.some((s) => saved[`${s}|${p}`]));
  const [shown, setShown] = useState(() => new Set(used.length ? used : start));
  const [removing, setRemoving] = useState<MeasurementPoint | null>(null);
  const error = useFormError();
  const columns = points.filter((p) => shown.has(p));
  const spare = points.filter((p) => !shown.has(p));
  const filled = (p: MeasurementPoint) => sizes.filter((s) => values[`${s}|${p}`]?.trim()).length;

  function add(p: MeasurementPoint) {
    setShown((current) => new Set([...current, p]));
    requestAnimationFrame(() => root.current?.querySelector<HTMLInputElement>(`[data-point="${p}"]`)?.focus());
  }
  function remove(p: MeasurementPoint) {
    setShown((current) => new Set([...current].filter((x) => x !== p)));
    setValues((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.endsWith(`|${p}`))));
    setRemoving(null);
    // Values went with it: the section has something to save.
    if (filled(p)) root.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }

  return (
    <div ref={root} className="space-y-5">
      <div className="space-y-2">
        <p id="chart-points" className="text-sm font-semibold">
          Measurements
        </p>
        <ul aria-labelledby="chart-points" className="flex flex-wrap gap-2">
          {columns.map((p) => (
            <li key={p}>
              <button type="button" aria-label={`Remove ${labels[p]}`} onClick={() => (filled(p) ? setRemoving(p) : remove(p))} className={cn(CHIP, "border-input bg-card hover:bg-accent")}>
                {labels[p]}
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
          {spare.map((p) => (
            <li key={p}>
              <button type="button" aria-label={`Add ${labels[p]}`} onClick={() => add(p)} className={cn(CHIP, "border-dashed border-input text-muted-foreground hover:bg-accent hover:text-foreground")}>
                <Plus aria-hidden="true" />
                {labels[p]}
              </button>
            </li>
          ))}
        </ul>
      </div>

      {columns.length === 0 ? (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm">Add what you measure, such as {labels[points[0]]}. Each gets a field for every size.</p>
      ) : (
        <div className="relative -mx-5 overflow-x-auto px-5" tabIndex={columns.length > 6 ? 0 : undefined} role="region" aria-label="Size chart">
          <table className="w-full text-sm max-md:block">
            <thead className="text-xs text-muted-foreground max-md:hidden">
              <tr>
                <th scope="col" className="py-2 pr-3 text-left align-bottom font-medium">
                  Size
                </th>
                {columns.map((p) => (
                  <th key={p} scope="col" className="min-w-[4.5rem] px-1 py-2 text-left align-bottom leading-tight font-medium">
                    {labels[p]} <span className="font-normal">(cm)</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-md:block">
              {sizes.map((size, i) => (
                <tr key={size} className="border-t max-md:grid max-md:grid-cols-2 max-md:gap-x-3 max-md:gap-y-2.5 max-md:py-4">
                  <th scope="row" className="py-2 pr-3 text-left font-semibold whitespace-nowrap max-md:col-span-2 max-md:p-0 max-md:text-base max-md:whitespace-normal">
                    {size}
                  </th>
                  {columns.map((p) => {
                    const id = `m${i}${p}`;
                    const label = `${labels[p]} (cm), size ${size}`;
                    const invalid = Boolean(error?.startsWith(`${labels[p]} for size ${size} `));
                    return (
                      <td key={p} className="min-w-0 px-1 py-2 max-md:p-0">
                        <label htmlFor={`f-${id}`} className="mb-1 block text-xs text-muted-foreground md:hidden">
                          <span aria-hidden="true">{labels[p]} (cm)</span>
                          <span className="sr-only">{label}</span>
                        </label>
                        <input
                          id={`f-${id}`}
                          type="text"
                          name={id}
                          data-point={p}
                          aria-label={label}
                          aria-invalid={invalid || undefined}
                          inputMode="decimal"
                          autoComplete="off"
                          value={values[`${size}|${p}`] ?? ""}
                          onChange={(e) => setValues({ ...values, [`${size}|${p}`]: e.target.value })}
                          className={cn(inputClass, "h-11 px-2 text-right tabular-nums lg:h-9")}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing ? labels[removing] : ""} from the chart?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing ? `${filled(removing)} ${filled(removing) === 1 ? "value is" : "values are"} removed from every size when you save. Discard brings them back until then.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction destructive onClick={() => removing && remove(removing)}>
              Remove {removing ? labels[removing] : ""}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
