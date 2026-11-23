"use client";

import { CircleDot, CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FormState } from "../../actions";
import { ActionForm, Checkbox, Field } from "../../_components/action-form";
import { CategoryPicker } from "./category-picker";

type Values = Record<"nameEn" | "nameBn" | "descriptionEn" | "descriptionBn" | "fabricEn" | "fabricBn" | "careEn" | "careBn" | "sizeGuidanceEn" | "sizeGuidanceBn", string>;

const FIELDS = [
  { key: "name", label: "Name", max: 200, multiline: false, hint: "What customers see in lists and on the product page. A name in either language is enough to save." },
  { key: "description", label: "Description", max: 5000, multiline: true, rows: 5, hint: "What it is, how it fits, what makes it right for a baby." },
  { key: "fabric", label: "Fabric", max: 1000, multiline: true, rows: 2, hint: "Only what you can show: the care label or the supplier's document. No claims such as organic or hypoallergenic without evidence." },
  { key: "care", label: "Care instructions", max: 1000, multiline: true, rows: 2 },
  { key: "sizeGuidance", label: "Size or age guidance, optional", max: 1000, multiline: true, rows: 2 },
] as const;
const LANGS = [
  { code: "en", suffix: "En", name: "English", native: "English" },
  { code: "bn", suffix: "Bn", name: "Bangla", native: "বাংলা" },
] as const;
const COUNTED = ["name", "description", "fabric", "care"];

/**
 * The product's text, one field per row with English and Bangla side by side (one under the other on a phone), so each
 * pair can be compared line by line, with a live count of what each language still lacks; then where the product appears. The form carries the version it was
 * rendered from, so a save after someone else's change is refused instead of overwriting it. Once anything is changed, the
 * save bar says so, and leaving the page or cancelling asks first, in this page's own dialog.
 */
export function DetailsEditor({
  action,
  idempotencyKey,
  productId,
  version,
  values,
  fabricConfirmed,
  featured,
  categoryId,
  categories,
  backHref,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  idempotencyKey: string;
  productId: string;
  version: number;
  values: Values;
  fabricConfirmed: boolean;
  featured: boolean;
  categoryId: string;
  categories: { id: string; label: string; bangla: boolean }[];
  backHref: string;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [dirty, setDirty] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const written = useCallback(
    (suffix: string, current?: HTMLElement | null) =>
      COUNTED.filter((k) => {
        const el = current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${k}${suffix}"]`);
        return (el ? el.value : values[`${k}${suffix}` as keyof Values]).trim() !== "";
      }).length,
    [values],
  );
  const [counts, setCounts] = useState({ En: written("En"), Bn: written("Bn") });

  // Leaving with unsaved changes: closing or reloading the tab asks through the browser; a link on the page asks here.
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.getAttribute("target") === "_blank") return;
      const to = new URL((link as HTMLAnchorElement).href, location.href);
      if (to.pathname === location.pathname && to.search === location.search) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveTo(to.pathname + to.search);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);

  function changed(event: React.SyntheticEvent) {
    if (!(event.target instanceof Node) || !box.current?.contains(event.target)) return;
    setDirty(true);
    setCounts({ En: written("En", box.current), Bn: written("Bn", box.current) });
  }

  return (
    <div ref={box} onInput={changed} onChange={changed}>
      <ActionForm
        action={action}
        idempotencyKey={idempotencyKey}
        hidden={{ productId, version: String(version) }}
        submitLabel="Save changes"
        sticky
        barNote={
          dirty ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-[#7a4a17]" aria-live="polite">
              <CircleDot aria-hidden="true" className="size-4" />
              Unsaved changes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 aria-hidden="true" className="size-4 text-success" />
              No changes yet
            </span>
          )
        }
        secondary={
          <Button type="button" variant="outline" onClick={() => (dirty ? setLeaveTo(backHref) : router.push(backHref))}>
            Cancel
          </Button>
        }
      >
        <section aria-labelledby="text-heading" className="rounded-xl border bg-card shadow-panel">
          <div className="border-b px-5 py-4">
            <h2 id="text-heading" className="text-[0.9375rem] font-semibold">
              Product text
            </h2>
            <p className="text-[0.8125rem] text-muted-foreground">Write each language yourself: nothing is translated automatically. Empty a field to remove it.</p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 border-b bg-muted/50 px-5 py-2.5 text-xs font-semibold">
            {LANGS.map((l) => {
              const count = counts[l.suffix];
              return (
                <span key={l.code} className={cn("tabular-nums", count === COUNTED.length ? "text-success" : "text-[#7a4a17]")} aria-live="polite">
                  {l.name}: {count} of {COUNTED.length} written
                </span>
              );
            })}
          </div>
          <div className="divide-y">
            {FIELDS.map((f) => (
              <fieldset key={f.key} className="min-w-0 px-5 py-4">
                <legend className="float-left mb-2 w-full text-sm font-semibold">{f.label}</legend>
                <div className="clear-left grid gap-x-4 gap-y-3 lg:grid-cols-2">
                  {LANGS.map((l) => (
                    <Field
                      key={l.code}
                      name={`${f.key}${l.suffix}`}
                      label={`${f.label} (${l.name})`}
                      shortLabel={l.native}
                      multiline={f.multiline}
                      rows={"rows" in f ? f.rows : undefined}
                      maxLength={f.max}
                      lang={l.code === "bn" ? "bn" : undefined}
                      placeholder={l.code === "bn" ? "বাংলায় লিখুন" : "Write in English"}
                      defaultValue={values[`${f.key}${l.suffix}` as keyof Values]}
                      wide
                    />
                  ))}
                </div>
                {"hint" in f ? <p className="mt-2 text-[0.8125rem] leading-snug text-muted-foreground">{f.hint}</p> : null}
              </fieldset>
            ))}
          </div>
          <div className="border-t px-5 py-3">
            <Checkbox
              name="fabricConfirmed"
              label="I confirm the fabric statement above is accurate and backed by evidence. Changing the text needs a new confirmation."
              defaultChecked={fabricConfirmed}
            />
          </div>
        </section>

        <section aria-labelledby="where-heading" className="rounded-xl border bg-card px-5 py-4 shadow-panel">
          <h2 id="where-heading" className="pb-3 text-[0.9375rem] font-semibold">
            Where it appears
          </h2>
          <div className="space-y-3">
            <CategoryPicker defaultValue={categoryId} options={categories} canCreate />
            <Checkbox name="featured" label="Featured (shown first in the storefront preview)" defaultChecked={featured} />
          </div>
        </section>
      </ActionForm>

      <AlertDialog open={leaveTo !== null} onOpenChange={(open) => !open && setLeaveTo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>The changes you made on this page have not been saved. If you leave now, they are lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              destructive
              onClick={() => {
                const to = leaveTo;
                setDirty(false);
                setLeaveTo(null);
                if (to) router.push(to);
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
