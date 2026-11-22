"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { suggestSlug } from "../../categories/slug-suggestion";
import { useFieldValue } from "../../_components/action-form";
import { createCategoryInlineAction } from "../../content-actions";

type Option = { id: string; label: string; bangla: boolean };

/**
 * The product's category, with "New category" beside it: a dialog creates the category on the server and adds it to the
 * list, chosen, without leaving the page, so the product's unsaved edits stay. The dialog sits inside the product's
 * form, so its fields have no names (they are never sent with the product) and Enter creates the category instead of
 * saving the product.
 */
export function CategoryPicker({ options: initial, defaultValue, canCreate }: { options: Option[]; defaultValue: string; canCreate: boolean }) {
  const [options, setOptions] = useState(initial);
  const typed = useFieldValue("categoryId", defaultValue);
  const [value, setValue] = useState(typed);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const key = useRef<string>("");
  const id = useId();

  const input = (n: string) => fields.current?.querySelector<HTMLInputElement>(`[data-field="${n}"]`);
  function open() {
    // One key per attempt: a double press or a retry after a lost answer creates the category once.
    key.current = crypto.randomUUID();
    setError(null);
    setSlugTouched(false);
    setOpen(true);
  }
  useEffect(() => {
    if (isOpen && !dialog.current?.open) dialog.current?.showModal();
  }, [isOpen]);
  function nameChanged() {
    const en = input("nameEn")?.value ?? "";
    if (!slugTouched && input("slug")) input("slug")!.value = suggestSlug(en);
  }
  async function create() {
    setPending(true);
    setError(null);
    const form = new FormData();
    form.set("idempotencyKey", key.current);
    for (const n of ["nameEn", "nameBn", "slug"]) form.set(n, input(n)?.value ?? "");
    try {
      const answer = await createCategoryInlineAction(form);
      if (answer.category) {
        const created = answer.category;
        setOptions((current) => [...current.filter((o) => o.id !== created.id), created]);
        setValue(created.id);
        dialog.current?.close();
      } else setError(answer.error ?? "The category could not be created.");
    } catch {
      setError("The server could not be reached. Press Create again: the category is not created twice.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <label htmlFor={`${id}-select`} className="block text-sm font-semibold">
        Category
      </label>
      <div className="mt-1.5 flex max-w-xl flex-wrap gap-2">
        <select id={`${id}-select`} name="categoryId" value={value} onChange={(e) => setValue(e.target.value)} className="of-input min-w-0 flex-1" aria-describedby={`${id}-hint`}>
          <option value="">No category</option>
          {options.map((o) => (
            <option key={o.id} value={o.id} lang={o.bangla ? "bn" : undefined}>
              {o.label}
            </option>
          ))}
        </select>
        {canCreate ? (
          <button type="button" onClick={open} className="of-btn of-btn-line">
            <Plus aria-hidden="true" size={16} />
            New category
          </button>
        ) : null}
      </div>
      <p id={`${id}-hint`} className="mt-1.5 text-[0.8125rem] text-gray-600">
        Where customers find this product in the shop.
      </p>
      {canCreate ? (
        <dialog ref={dialog} aria-labelledby={`${id}-title`} className="of-dialog"
          onCancel={(e) => {
            // Escape while the category is being created: wait for the answer instead of hiding it.
            if (pending) e.preventDefault();
          }}
          onClose={() => {
            setPending(false);
            setOpen(false);
          }}>
          {isOpen ? (
          <div
            ref={fields}
            className="space-y-4"
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
                e.preventDefault();
                if (!pending) void create();
              }
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id={`${id}-title`} className="text-lg font-bold">
                New category
              </h2>
              <button type="button" onClick={() => dialog.current?.close()} disabled={pending} className="of-iconbtn" aria-label="Close">
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            <p className="text-sm text-gray-700">It is added to the list and chosen for this product. Your other changes on this page stay as they are until you save them.</p>
            <div>
              <label htmlFor={`${id}-en`} className="block text-sm font-semibold">
                Name (English)
              </label>
              <input id={`${id}-en`} data-field="nameEn" maxLength={100} autoComplete="off" onInput={nameChanged} className="of-input mt-1.5" />
            </div>
            <div>
              <label htmlFor={`${id}-bn`} className="block text-sm font-semibold">
                Name (Bangla)
              </label>
              <input id={`${id}-bn`} data-field="nameBn" maxLength={100} lang="bn" autoComplete="off" className="of-input mt-1.5" />
            </div>
            <div>
              <label htmlFor={`${id}-slug`} className="block text-sm font-semibold">
                Web address <span className="font-normal text-gray-600">(required)</span>
              </label>
              <input id={`${id}-slug`} data-field="slug" maxLength={100} autoComplete="off" onInput={() => setSlugTouched(true)} className="of-input mt-1.5 font-mono text-sm" aria-describedby={`${id}-slug-hint`} />
              <p id={`${id}-slug-hint`} className="mt-1.5 text-[0.8125rem] text-gray-600">
                Filled in from the English name. Lowercase letters, digits and single hyphens. Cannot be changed later.
              </p>
            </div>
            {error ? (
              <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void create()} disabled={pending} className="of-btn of-btn-primary">
                {pending ? "Creating…" : "Create category"}
              </button>
              <button type="button" onClick={() => dialog.current?.close()} disabled={pending} className="of-btn of-btn-line">
                Cancel
              </button>
            </div>
          </div>
          ) : null}
        </dialog>
      ) : null}
    </div>
  );
}
