import { randomUUID } from "node:crypto";
import { FolderTree, Plus } from "lucide-react";
import { getDb } from "@/db/client";
import { categoryProductCounts, listCategories } from "@/modules/catalogue/service";
import { ActionForm } from "../_components/action-form";
import { FormDialog } from "../_components/form-dialog";
import { AdminShell, noticeFor } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { createCategoryAction } from "../content-actions";
import { CategoryRow, NewCategoryFields } from "./category-forms";

export const metadata = { title: "Categories · Admin" };

// Owner-defined product categories, named in English and Bangla. None is built in. A category is chosen on a product's
// page (where a missing one can also be created); the shop filters by it. Categories are read as a list and edited one at
// a time, in a dialog; nothing here deletes or hides a category.
export default async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin("catalog:read", "catalog:write");
  const { done } = await searchParams;
  const db = getDb();
  const [categories, counts] = await Promise.all([listCategories(db), categoryProductCounts(db)]);
  const add = (
    <FormDialog key={`new-${categories.length}`} label="Add a category" variant="default" icon={<Plus aria-hidden="true" />} wide description="How customers browse the shop. Each product belongs to at most one category.">
      <ActionForm action={createCategoryAction} idempotencyKey={randomUUID()} submitLabel="Create category">
        <NewCategoryFields />
      </ActionForm>
    </FormDialog>
  );
  return (
    <AdminShell title="Categories" current="categories" design="new" notice={noticeFor(done)} description="How customers browse the shop. Each product belongs to at most one category." actions={add}>
      <section aria-labelledby="categories-heading" className="rounded-xl border bg-card shadow-panel">
        <h2 id="categories-heading" className="px-5 pt-4 pb-3 text-[0.9375rem] font-semibold">
          {categories.length === 1 ? "1 category" : `${categories.length} categories`}
        </h2>
        {categories.length === 0 ? (
          <div className="flex flex-col items-center gap-2 border-t px-5 py-10 text-center text-sm">
            <FolderTree aria-hidden="true" className="size-7 text-tape-strong" />
            <p className="font-semibold">No categories yet</p>
            <p className="max-w-sm text-muted-foreground">Add your first one, for example Rompers or Baby sets. You can also add one while editing a product.</p>
          </div>
        ) : (
          <>
            <div aria-hidden="true" className="hidden border-t px-5 py-2 text-xs font-semibold text-muted-foreground md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.9fr)_9.5rem_auto] md:gap-x-4">
              <span>Name (English)</span>
              <span>Name (Bangla)</span>
              <span>Web address</span>
              <span>Products</span>
              <span className="w-16" />
            </div>
            <ul className="divide-y border-t" aria-label="Categories">
              {categories.map((c) => (
                <CategoryRow key={`${c.id}-${c.version}`} category={c} counts={counts.get(c.id) ?? { drafts: 0, published: 0 }} idempotencyKey={randomUUID()} />
              ))}
            </ul>
          </>
        )}
      </section>
    </AdminShell>
  );
}
