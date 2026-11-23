import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getDb } from "@/db/client";
import { listCategories } from "@/modules/catalogue/service";
import { updateProductAction } from "../../../actions";
import { requireAdmin } from "../../../_lib/session";
import { DetailsEditor } from "../../_components/details-editor";
import { ProductWorkspace } from "../../_components/product-workspace";
import { loadProduct } from "../../_lib/workspace";

export const metadata = { title: "Details · Product · Admin" };

// The Details section: the product's text in English and Bangla and where it appears. The form carries the version it
// was rendered from, so a save after someone else's change is refused instead of silently overwriting it. Nothing is
// translated or generated: an empty language stays empty and the checklist says so.
export default async function EditProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin("catalog:read", "catalog:write");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const back = `/admin/products/${product.id}`;

  if (product.status !== "draft") {
    return (
      <ProductWorkspace w={w} section="details" principal={principal}>
        <p role="status" className="rounded-xl border bg-card px-5 py-4 text-sm shadow-panel">
          This product is {product.status}, so it cannot be edited.{" "}
          <Link href={back} className="font-semibold underline">
            Back to the product
          </Link>
          .
        </p>
      </ProductWorkspace>
    );
  }

  const categories = await listCategories(getDb());
  return (
    <ProductWorkspace w={w} section="details" principal={principal}>
      <div className="mx-auto max-w-5xl space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">Details</h2>
          <p className="text-sm text-muted-foreground">
            Names, description, fabric, care and where the product appears. Web address <span className="font-mono text-[0.8125rem]">{product.slug}</span> (cannot be changed).
          </p>
        </div>
        <DetailsEditor
          action={updateProductAction}
          idempotencyKey={randomUUID()}
          productId={product.id}
          version={product.version}
          values={{
            nameEn: product.nameEn ?? "",
            nameBn: product.nameBn ?? "",
            descriptionEn: product.descriptionEn ?? "",
            descriptionBn: product.descriptionBn ?? "",
            fabricEn: product.fabricEn ?? "",
            fabricBn: product.fabricBn ?? "",
            careEn: product.careEn ?? "",
            careBn: product.careBn ?? "",
            sizeGuidanceEn: product.sizeGuidanceEn ?? "",
            sizeGuidanceBn: product.sizeGuidanceBn ?? "",
          }}
          fabricConfirmed={product.fabricConfirmedAt !== null}
          featured={product.featured}
          categoryId={product.categoryId ?? ""}
          categories={categories.map((c) => ({ id: c.id, label: c.nameEn ?? c.nameBn ?? c.slug, bangla: !c.nameEn && Boolean(c.nameBn) }))}
          backHref={back}
        />
      </div>
    </ProductWorkspace>
  );
}
