import { randomUUID } from "node:crypto";
import { ClipboardCheck, ImagePlus, Layers, Ruler, Shirt } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { listCategories } from "@/modules/catalogue/service";
import { createProductAction } from "../../actions";
import { ActionForm } from "../../_components/action-form";
import { AdminShell } from "../../_components/shell";
import { requireAdmin } from "../../_lib/session";
import { CategoryPicker } from "../_components/category-picker";
import { NewProductText } from "../_components/new-product-text";
import { BilingualPair } from "../_components/bilingual";
import { SlugField } from "../_components/slug-field";
import { UnsavedForm } from "../_components/unsaved-form";
import { UnsavedProvider } from "../../_components/unsaved";

export const metadata = { title: "New product · Admin" };

const NEXT = [
  { icon: ImagePlus, title: "Photos", text: "described in both languages" },
  { icon: Layers, title: "Sizes and stock", text: "a price and starting stock for each size and colour" },
  { icon: Shirt, title: "Fabric and care", text: null },
  { icon: Ruler, title: "Size chart", text: null },
  { icon: ClipboardCheck, title: "Review and publish", text: null },
];

// Starting a product: only what a draft needs to exist. Photos and sizes need a saved product to belong to, so they come
// next, on the product's own page.
export default async function NewProductPage() {
  await requireAdmin("catalog:write");
  const categories = await listCategories(getDb());
  return (
    <AdminShell title="New product" current="products" design="new" breadcrumbs={[{ href: "/admin", label: "Products" }]} description="Start with the name. Photos, sizes and stock come next.">
      <UnsavedProvider>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,48rem)_20rem]">
          <section aria-label="Product details" className="rounded-xl border bg-card p-5">
            <UnsavedForm>
              <ActionForm
                action={createProductAction}
                idempotencyKey={randomUUID()}
                submitLabel="Create draft"
                className="[&>div:last-child]:flex-row-reverse [&>div:last-child]:border-t [&>div:last-child]:pt-4"
                secondary={
                  <Button asChild variant="outline">
                    <Link href="/admin">Cancel</Link>
                  </Button>
                }
              >
                <BilingualPair name="name" label="Name" max={200} />
                <div className="grid items-start gap-4 md:grid-cols-2">
                  <CategoryPicker defaultValue="" options={categories.map((c) => ({ id: c.id, label: c.nameEn ?? c.nameBn ?? c.slug, bangla: !c.nameEn && Boolean(c.nameBn) }))} canCreate />
                  <SlugField />
                </div>
                <NewProductText />
              </ActionForm>
            </UnsavedForm>
          </section>

          <aside aria-labelledby="then-heading" className="rounded-xl border bg-card p-5">
            <h2 id="then-heading" className="text-[0.9375rem] font-semibold">
              Then, on the product&apos;s page
            </h2>
            <ol className="mt-3.5 space-y-3">
              {NEXT.map(({ icon: Icon, title, text }) => (
                <li key={title} className="grid grid-cols-[1.125rem_minmax(0,1fr)] gap-x-2.5 text-sm">
                  <Icon aria-hidden="true" className="mt-0.5 size-4.5 text-muted-foreground" strokeWidth={1.6} />
                  <span>
                    <span className="block font-medium">{title}</span>
                    {text ? <span className="block text-[0.8125rem] text-muted-foreground">{text}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-[0.8125rem] text-muted-foreground">Customers never see a draft.</p>
          </aside>
        </div>
      </UnsavedProvider>
    </AdminShell>
  );
}
