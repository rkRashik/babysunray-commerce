import { randomUUID } from "node:crypto";
import { getDb } from "@/db/client";
import { listCategories } from "@/modules/catalogue/service";
import { updateDetailsAction } from "../../../actions";
import { Checkbox } from "../../../_components/action-form";
import { noticeFor } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";
import { BilingualPair } from "../../_components/bilingual";
import { CategoryPicker } from "../../_components/category-picker";
import { NotEditable } from "../../_components/not-editable";
import { ProductWorkspace, SectionHeading, Surface } from "../../_components/product-workspace";
import { SectionForm } from "../../_components/section-form";
import { loadProduct } from "../../_lib/workspace";

export const metadata = { title: "Name and description · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// The product's name, description and place in the shop. The form carries the version it was rendered from, so a save after
// someone else's change is refused instead of silently overwriting it. Nothing is translated or generated.
export default async function EditProductPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "catalog:write", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const [categories, { done }] = await Promise.all([listCategories(getDb()), searchParams]);
  const values = {
    nameEn: product.nameEn ?? "",
    nameBn: product.nameBn ?? "",
    descriptionEn: product.descriptionEn ?? "",
    descriptionBn: product.descriptionBn ?? "",
    sizeGuidanceEn: product.sizeGuidanceEn ?? "",
    sizeGuidanceBn: product.sizeGuidanceBn ?? "",
  };

  return (
    <ProductWorkspace w={w} section="details" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Name and description" />
      {product.status !== "draft" ? (
        <NotEditable product={product} what="its text" />
      ) : (
        <SectionForm key={product.version} action={updateDetailsAction} idempotencyKey={randomUUID()} hidden={{ productId: product.id, version: String(product.version) }}>
          <Surface aria-label="Product text" className="space-y-5 p-5">
            <BilingualPair name="name" label="Name" max={200} values={values} />
            <BilingualPair name="description" label="Description" max={5000} multiline rows={5} values={values} />
            <BilingualPair name="sizeGuidance" label="Size or age guidance (optional)" max={1000} multiline rows={2} values={values} />
          </Surface>
          <Surface aria-label="Where it appears" className="grid items-start gap-x-6 gap-y-4 p-5 md:grid-cols-2">
            <CategoryPicker defaultValue={product.categoryId ?? ""} options={categories.map((c) => ({ id: c.id, label: c.nameEn ?? c.nameBn ?? c.slug, bangla: !c.nameEn && Boolean(c.nameBn) }))} canCreate />
            <div className="space-y-1.5 text-sm">
              <p className="font-semibold">Web address</p>
              <p className="flex min-h-11 items-center font-mono text-[0.8125rem] break-all lg:min-h-9" data-testid="slug">
                /{product.slug}
              </p>
              <p className="text-[0.8125rem] text-muted-foreground">Fixed when the product was created.</p>
            </div>
            <div className="md:col-span-2">
              <Checkbox name="featured" label="Featured (shown first in the shop)" defaultChecked={product.featured} />
            </div>
          </Surface>
        </SectionForm>
      )}
    </ProductWorkspace>
  );
}
