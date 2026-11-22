import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getProductWithVariants, listCategories } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";
import { updateProductAction } from "../../../actions";
import { ActionForm, Checkbox, Field } from "../../../_components/action-form";
import { CategoryPicker } from "../../_components/category-picker";
import { UnsavedChangesGuard } from "../../../_components/editable-section";
import { LanguageTabs } from "../../../_components/language-tabs";
import { AdminShell, Section, productTitle } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";

export const metadata = { title: "Edit product · Admin" };

const empty = (values: (string | null)[]) => values.filter((v) => !v || v.trim() === "").length;

// Edits a draft product's content in both languages. The form carries the version it was rendered from, so a
// save after someone else's change is refused instead of silently overwriting it. Nothing is translated or
// generated: an empty language stays empty and the readiness checklist says so.
export default async function EditProductPage({ params }: { params: Promise<{ productId: string }> }) {
  await requireAdmin("catalog:read", "catalog:write");
  const cancelLink = (href: string) => (
    <Link href={href} className="of-btn of-btn-line">
      Cancel
    </Link>
  );
  const { productId } = await params;
  const db = getDb();
  const product = await getProductWithVariants(db, productId).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "PRODUCT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  const categories = await listCategories(db);
  const { title, lang } = productTitle(product);
  const back = `/admin/products/${product.id}`;
  const crumbs = [
    { href: "/admin", label: "Products" },
    { href: back, label: title, lang },
  ];

  if (product.status !== "draft") {
    return (
      <AdminShell title="Edit details" breadcrumbs={crumbs}>
        <p role="status" className="text-sm text-gray-700">
          This product is {product.status}, so it cannot be edited. <Link href={back} className="underline">Back to the product</Link>.
        </p>
      </AdminShell>
    );
  }

  return (
    <AdminShell title="Edit details" breadcrumbs={crumbs} description="Names, description, fabric, care and where the product appears, in English and Bangla.">
      <Section title="Product details">
        <p className="text-sm text-gray-700">
          Web address: <span className="font-mono">{product.slug}</span> (cannot be changed). Empty a field to remove it; at least one name must remain. Write each language yourself:
          nothing is translated automatically.
        </p>
        <UnsavedChangesGuard>
        <ActionForm action={updateProductAction} idempotencyKey={randomUUID()} hidden={{ productId: product.id, version: String(product.version) }} submitLabel="Save changes" secondary={cancelLink(back)} sticky>
          <LanguageTabs
            emptyEn={empty([product.nameEn, product.descriptionEn, product.fabricEn, product.careEn])}
            emptyBn={empty([product.nameBn, product.descriptionBn, product.fabricBn, product.careBn])}
            english={
              <>
                <Field name="nameEn" label="Name (English)" maxLength={200} defaultValue={product.nameEn ?? ""} hint="A name in English or Bangla is required." />
                <Field name="descriptionEn" label="Description (English)" multiline maxLength={5000} defaultValue={product.descriptionEn ?? ""} />
                <Field
                  name="fabricEn"
                  label="Fabric (English)"
                  multiline
                  maxLength={1000}
                  defaultValue={product.fabricEn ?? ""}
                  hint="Only what you can show: the care label or the supplier's document. No claims such as organic, hypoallergenic or certified without evidence."
                />
                <Field name="careEn" label="Care instructions (English)" multiline maxLength={1000} defaultValue={product.careEn ?? ""} />
                <Field name="sizeGuidanceEn" label="Size or age guidance, optional (English)" multiline maxLength={1000} defaultValue={product.sizeGuidanceEn ?? ""} />
              </>
            }
            bangla={
              <>
                <Field name="nameBn" label="Name (Bangla)" maxLength={200} lang="bn" defaultValue={product.nameBn ?? ""} />
                <Field name="descriptionBn" label="Description (Bangla)" multiline maxLength={5000} lang="bn" defaultValue={product.descriptionBn ?? ""} />
                <Field name="fabricBn" label="Fabric (Bangla)" multiline maxLength={1000} lang="bn" defaultValue={product.fabricBn ?? ""} />
                <Field name="careBn" label="Care instructions (Bangla)" multiline maxLength={1000} lang="bn" defaultValue={product.careBn ?? ""} />
                <Field name="sizeGuidanceBn" label="Size or age guidance, optional (Bangla)" multiline maxLength={1000} lang="bn" defaultValue={product.sizeGuidanceBn ?? ""} />
              </>
            }
          />
          <Checkbox
            name="fabricConfirmed"
            label="I confirm the fabric statement above is accurate and backed by evidence. Changing the text needs a new confirmation."
            defaultChecked={product.fabricConfirmedAt !== null}
          />
          <h3 className="border-t border-gray-200 pt-4 text-sm font-bold">Where it appears</h3>
          <CategoryPicker
            defaultValue={product.categoryId ?? ""}
            options={categories.map((c) => ({ id: c.id, label: c.nameEn ?? c.nameBn ?? c.slug, bangla: !c.nameEn && Boolean(c.nameBn) }))}
            canCreate
          />
          <Checkbox name="featured" label="Featured (shown first in the storefront preview)" defaultChecked={product.featured} />
        </ActionForm>
        </UnsavedChangesGuard>
      </Section>
    </AdminShell>
  );
}
