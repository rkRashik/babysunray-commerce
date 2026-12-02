"use client";

import { Pencil } from "lucide-react";
import { useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { ActionForm, Field } from "../_components/action-form";
import { FormDialog } from "../_components/form-dialog";
import { updateCategoryAction } from "../content-actions";
import { suggestSlug } from "./slug-suggestion";

/** The new-category fields: the web address follows the English name until it is typed by hand. */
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
    <div ref={box} onInput={changed} className="grid gap-4 sm:grid-cols-2">
      <Field name="nameEn" label="Name (English)" maxLength={100} hint="A name in English or Bangla is required." />
      <Field name="nameBn" label="Name (Bangla)" maxLength={100} lang="bn" />
      <div className="sm:col-span-2">
        <Field name="slug" label="Web address (slug)" required maxLength={100} hint="Filled in from the English name; you can change it. Lowercase letters a-z, digits and single hyphens. Cannot be changed later." />
      </div>
    </div>
  );
}

type Category = { id: string; slug: string; nameEn: string | null; nameBn: string | null; version: number };

/** A missing name, said in words. */
const Missing = ({ language }: { language: string }) => (
  <Badge tone="warning" className="font-medium">
    No {language} name
  </Badge>
);

/**
 * One category as a row of facts. Its names change only in the Edit dialog, which keeps the version check and asks before
 * closing over typed changes; its web address never changes. Nothing here deletes or hides a category.
 */
export function CategoryRow({ category, counts, idempotencyKey }: { category: Category; counts: { drafts: number; published: number }; idempotencyKey: string }) {
  const total = counts.drafts + counts.published;
  const name = category.nameEn ?? category.nameBn ?? category.slug;
  return (
    <li className="grid gap-x-4 gap-y-1.5 px-5 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_9.5rem_auto] md:items-center" data-testid={`category-${category.slug}`}>
      <p className="min-w-0 font-medium break-words">{category.nameEn ?? <Missing language="English" />}</p>
      <p lang="bn" className="min-w-0 break-words">
        {category.nameBn ?? (
          <span lang="en">
            <Missing language="Bangla" />
          </span>
        )}
      </p>
      <p className="min-w-0 font-mono text-[0.8125rem] break-all text-muted-foreground">
        <span className="sr-only">Web address: </span>
        {category.slug}
      </p>
      <p className="text-sm tabular-nums" data-testid="category-count">
        {total === 0 ? <span className="text-muted-foreground">No products</span> : `${counts.published} published · ${counts.drafts} ${counts.drafts === 1 ? "draft" : "drafts"}`}
      </p>
      <div className="md:justify-self-end">
        <FormDialog key={`${category.id}-${category.version}`} label="Edit" name={name} icon={<Pencil aria-hidden="true" />} size="sm" title={`Edit ${name}`} description={`The web address stays ${category.slug}. Products in this category show the new names at once.`}>
          <ActionForm action={updateCategoryAction} idempotencyKey={idempotencyKey} hidden={{ categoryId: category.id, version: String(category.version) }} submitLabel="Save names">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="nameEn" label={`Name (English) of ${category.slug}`} shortLabel="Name (English)" maxLength={100} defaultValue={category.nameEn ?? ""} />
              <Field name="nameBn" label={`Name (Bangla) of ${category.slug}`} shortLabel="Name (Bangla)" maxLength={100} lang="bn" defaultValue={category.nameBn ?? ""} />
            </div>
          </ActionForm>
        </FormDialog>
      </div>
    </li>
  );
}
