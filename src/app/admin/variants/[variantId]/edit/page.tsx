import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { getVariant } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";
import { requireAdmin } from "../../../_lib/session";

// Sizes are edited in the product's "Sizes and stock" section; a link to the old page still finds them.
export default async function EditVariantPage({ params }: { params: Promise<{ variantId: string }> }) {
  await requireAdmin("catalog:read", "catalog:write", "stock:read");
  const { variantId } = await params;
  const variant = await getVariant(getDb(), variantId).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === "VARIANT_NOT_FOUND" || error.code === "INVALID_INPUT")) notFound();
    throw error;
  });
  redirect(`/admin/products/${variant.productId}/variants`);
}
