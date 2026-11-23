"use client";

import { AlertCircle, Plus } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { suggestSlug } from "../../categories/slug-suggestion";
import { useFieldValue } from "../../_components/action-form";
import { createCategoryInlineAction } from "../../content-actions";

type Option = { id: string; label: string; bangla: boolean };

/**
 * The product's category, with "New category" beside it: a dialog creates the category on the server and adds it to the
 * list, chosen, without leaving the page, so the product's unsaved edits stay. The dialog's fields have no names (it
 * renders outside the product's form), so they are never sent with the product, and Enter creates the category instead
 * of saving the product.
 */
export function CategoryPicker({ options: initial, defaultValue, canCreate }: { options: Option[]; defaultValue: string; canCreate: boolean }) {
  const [options, setOptions] = useState(initial);
  const typed = useFieldValue("categoryId", defaultValue);
  const [value, setValue] = useState(typed);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [en, setEn] = useState("");
  const [bn, setBn] = useState("");
  const [slug, setSlug] = useState("");
  const slugTouched = useRef(false);
  const key = useRef("");
  const select = useRef<HTMLSelectElement>(null);
  const id = useId();

  function start() {
    // One key per attempt: a double press or a retry after a lost answer creates the category once.
    key.current = crypto.randomUUID();
    slugTouched.current = false;
    setEn("");
    setBn("");
    setSlug("");
    setError(null);
    setOpen(true);
  }
  async function create() {
    setPending(true);
    setError(null);
    const form = new FormData();
    form.set("idempotencyKey", key.current);
    form.set("nameEn", en);
    form.set("nameBn", bn);
    form.set("slug", slug);
    try {
      const answer = await createCategoryInlineAction(form);
      if (answer.category) {
        const created = answer.category;
        setOptions((current) => [...current.filter((o) => o.id !== created.id), created]);
        setValue(created.id);
        setOpen(false);
        // The product form has changed (a new category is chosen): tell its unsaved-changes tracking.
        requestAnimationFrame(() => select.current?.dispatchEvent(new Event("change", { bubbles: true })));
      } else setError(answer.error ?? "The category could not be created.");
    } catch {
      setError("The server could not be reached. Press Create again: the category is not created twice.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={`${id}-select`} className="block">
        Category
      </Label>
      <div className="flex max-w-xl flex-wrap gap-2">
        <NativeSelect ref={select} id={`${id}-select`} name="categoryId" value={value} onChange={(e) => setValue(e.target.value)} className="min-w-0 flex-1" aria-describedby={`${id}-hint`}>
          <option value="">No category</option>
          {options.map((o) => (
            <option key={o.id} value={o.id} lang={o.bangla ? "bn" : undefined}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
        {canCreate ? (
          <Button type="button" variant="outline" onClick={start}>
            <Plus aria-hidden="true" />
            New category
          </Button>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="text-[0.8125rem] text-muted-foreground">
        Where customers find this product in the shop.
      </p>
      {canCreate ? (
        <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New category</DialogTitle>
              <DialogDescription>It is added to the list and chosen for this product. Your other changes on this page stay as they are until you save them.</DialogDescription>
            </DialogHeader>
            <div
              className="space-y-4"
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                  e.preventDefault();
                  if (!pending) void create();
                }
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-en`} className="block">
                  Name (English)
                </Label>
                <Input
                  id={`${id}-en`}
                  value={en}
                  maxLength={100}
                  autoComplete="off"
                  onChange={(e) => {
                    setEn(e.target.value);
                    if (!slugTouched.current) setSlug(suggestSlug(e.target.value));
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-bn`} className="block">
                  Name (Bangla)
                </Label>
                <Input id={`${id}-bn`} value={bn} maxLength={100} lang="bn" autoComplete="off" onChange={(e) => setBn(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-slug`} className="block">
                  Web address <span className="font-normal text-muted-foreground">(required)</span>
                </Label>
                <Input
                  id={`${id}-slug`}
                  value={slug}
                  maxLength={100}
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono text-sm"
                  aria-describedby={`${id}-slug-hint`}
                  onChange={(e) => {
                    slugTouched.current = true;
                    setSlug(e.target.value);
                  }}
                />
                <p id={`${id}-slug-hint`} className="text-[0.8125rem] text-muted-foreground">
                  Filled in from the English name. Lowercase letters, digits and single hyphens. Cannot be changed later.
                </p>
              </div>
              {error ? (
                <p role="alert" className="flex items-start gap-2 rounded-lg border border-[#efc6bd] bg-destructive-soft px-3.5 py-3 text-sm font-semibold text-destructive">
                  <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {error}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="button" onClick={() => void create()} disabled={pending}>
                {pending ? "Creating…" : "Create category"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
