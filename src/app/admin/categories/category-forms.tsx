"use client";

import { Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { suggestSlug } from "./slug-suggestion";
import { ActionForm, CancelEdit, Field } from "../_components/action-form";
import { LanguageStatus } from "../_components/content";
import { useLeaveGuard } from "../_components/editable-section";
import { updateCategoryAction } from "../content-actions";

/** The new-category fields: the web address follows the English name until the Owner types one. */
export function NewCategoryFields() {
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  function changed(event: React.FormEvent<HTMLDivElement>) {
    const target = event.target as HTMLInputElement;
    if (target.name === "slug") touched.current = target.value !== "";
    if (target.name !== "nameEn" || touched.current) return;
    const slug = box.current?.querySelector<HTMLInputElement>('input[name="slug"]');
    if (slug) slug.value = suggestSlug(target.value);
  }
  return (
    <div ref={box} onInput={changed} className="grid gap-3 sm:grid-cols-2">
      <Field name="nameEn" label="Name (English)" maxLength={100} hint="A name in English or Bangla is required." />
      <Field name="nameBn" label="Name (Bangla)" maxLength={100} lang="bn" />
      <div className="sm:col-span-2">
        <Field name="slug" label="Web address (slug)" required maxLength={100} hint="Filled in from the English name; you can change it. Lowercase letters a-z, digits and single hyphens. Cannot be changed later." />
      </div>
    </div>
  );
}

const DISCARD = "Discard your changes? Nothing you changed here will be saved.";

/**
 * One category: its names and web address as text, with Edit. Only Edit turns it into a form (a click elsewhere on the
 * row never does); Cancel and leaving the page ask before typed changes are lost. The form keeps its version check.
 */
export function CategoryItem({
  category,
  counts,
  idempotencyKey,
}: {
  category: { id: string; slug: string; nameEn: string | null; nameBn: string | null; version: number };
  counts: { drafts: number; published: number };
  idempotencyKey: string;
}) {
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  useLeaveGuard(editing && dirty);
  useEffect(() => {
    if (editing) body.current?.querySelector<HTMLElement>("input:not([type=hidden])")?.focus();
    else if (restore.current) editButton.current?.focus();
    restore.current = false;
  }, [editing]);
  const cancel = () => {
    if (dirty && !window.confirm(DISCARD)) return;
    restore.current = true;
    setDirty(false);
    setEditing(false);
  };
  const total = counts.drafts + counts.published;
  return (
    <li className="py-3.5 first:pt-0 last:pb-0" data-testid={`category-${category.slug}`} data-editing={editing ? "true" : undefined}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{category.nameEn ?? <span lang="bn">{category.nameBn}</span>}</p>
          {category.nameEn && category.nameBn ? (
            <p lang="bn" className="text-[0.9375rem] text-gray-700">
              {category.nameBn}
            </p>
          ) : null}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
            <span className="font-mono text-[0.8125rem]">{category.slug}</span>
            <LanguageStatus en={category.nameEn} bn={category.nameBn} />
          </p>
        </div>
        <p className="text-sm text-gray-700 tabular-nums" data-testid="category-count">
          {total === 0 ? "No products" : `${counts.published} published · ${counts.drafts} ${counts.drafts === 1 ? "draft" : "drafts"}`}
        </p>
        {editing ? (
          <span className="of-pill" data-tone="wait">
            Editing
          </span>
        ) : (
          <button ref={editButton} type="button" onClick={() => setEditing(true)} className="of-btn of-btn-line of-btn-sm">
            <Pencil aria-hidden="true" size={15} />
            Edit<span className="sr-only"> {category.nameEn ?? category.nameBn ?? category.slug}</span>
          </button>
        )}
      </div>
      {editing ? (
        <div ref={body} onInput={() => setDirty(true)} className="mt-3 rounded-xl border border-gray-200 bg-[var(--color-sf-paper)] p-4">
          <CancelEdit.Provider value={cancel}>
            <ActionForm action={updateCategoryAction} idempotencyKey={idempotencyKey} hidden={{ categoryId: category.id, version: String(category.version) }} submitLabel="Save names">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="nameEn" label={`Name (English) of ${category.slug}`} maxLength={100} defaultValue={category.nameEn ?? ""} />
                <Field name="nameBn" label={`Name (Bangla) of ${category.slug}`} maxLength={100} lang="bn" defaultValue={category.nameBn ?? ""} />
              </div>
              <p className="text-[0.8125rem] text-gray-600">The web address stays {category.slug}. Products in this category show the new names at once.</p>
            </ActionForm>
          </CancelEdit.Provider>
        </div>
      ) : null}
    </li>
  );
}
