import { randomUUID } from "node:crypto";
import { FolderTree } from "lucide-react";
import { getDb } from "@/db/client";
import { categoryProductCounts, listCategories } from "@/modules/catalogue/service";
import { ActionForm } from "../_components/action-form";
import { ActionPanel } from "../_components/panel";
import { noticeFor, AdminShell, Section } from "../_components/shell";
import { createCategoryAction } from "../content-actions";
import { requireAdmin } from "../_lib/session";
import { CategoryItem, NewCategoryFields } from "./category-forms";

export const metadata = { title: "Categories · Admin" };

// Owner-defined product categories, named in English and Bangla. None is built in. A category is chosen on a product's
// edit page (where a missing one can also be created); the shop filters by it. Categories are read as a list and
// edited one at a time; nothing here deletes or hides a category.
export default async function CategoriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin("catalog:read", "catalog:write");
  const { done } = await searchParams;
  const db = getDb();
  const [categories, counts] = await Promise.all([listCategories(db), categoryProductCounts(db)]);
  return (
    <AdminShell title="Categories" current="categories" notice={noticeFor(done)} description="How customers browse the shop. Each product belongs to at most one category.">
      <ActionPanel key={`new-${categories.length}`} label="Add a category" open={categories.length === 0}>
        <ActionForm action={createCategoryAction} idempotencyKey={randomUUID()} submitLabel="Create category">
          <NewCategoryFields />
        </ActionForm>
      </ActionPanel>
      <Section title={`Categories (${categories.length})`}>
        {categories.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-gray-700">
            <FolderTree aria-hidden="true" size={28} className="text-[var(--color-sf-sun-deep)]" />
            <p className="font-semibold text-gray-900">No categories yet</p>
            <p className="max-w-sm">Add your first one above, for example Rompers or Baby sets. You can also add one while editing a product.</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-200">
            {categories.map((c) => (
              <CategoryItem key={`${c.id}-${c.version}`} category={c} counts={counts.get(c.id) ?? { drafts: 0, published: 0 }} idempotencyKey={randomUUID()} />
            ))}
          </ul>
        )}
      </Section>
    </AdminShell>
  );
}
