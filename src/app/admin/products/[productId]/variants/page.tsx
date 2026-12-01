import { getDb } from "@/db/client";
import { roleHasPermission } from "@/modules/auth/permissions";
import { usedSizesAndColours } from "@/modules/catalogue/service";
import { formatPaisa } from "@/modules/money";
import { noticeFor, productTitle } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";
import { bdt } from "../../../orders/_components/labels";
import { ProductWorkspace, SectionHeading } from "../../_components/product-workspace";
import { SUGGESTED_SIZES } from "../../_components/size-values";
import { SizesEditor } from "../../_components/sizes-editor";
import { levelOf, loadProduct, sectionNote } from "../../_lib/workspace";

export const metadata = { title: "Sizes and stock · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// Sizes and stock: one SKU per size and colour, with its price and stock, and new rows with their starting stock. The Server
// Actions behind it check each permission again; what the page leaves out for a role is only convenience.
export default async function VariantsPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const [{ done }, used] = await Promise.all([searchParams, usedSizesAndColours(getDb())]);
  const { title, lang } = productTitle(product);

  return (
    <ProductWorkspace w={w} section="variants" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Sizes and stock" note={sectionNote("variants", w)} />
      <SizesEditor
        key={product.id}
        productId={product.id}
        productTitle={title}
        productLang={lang}
        stem={product.slug}
        draft={product.status === "draft"}
        userId={principal.userId}
        canWrite={roleHasPermission(principal.role, "catalog:write")}
        canReceive={roleHasPermission(principal.role, "stock:receive")}
        sizes={[...new Set([...SUGGESTED_SIZES, ...used.sizes])]}
        colours={used.colours}
        saved={product.variants.map((v) => {
          const level = levelOf(w, v.id);
          return {
            id: v.id,
            version: v.version,
            sku: v.sku,
            size: v.size,
            colour: v.colour,
            price: bdt(v.pricePaisa),
            priceTaka: formatPaisa(v.pricePaisa),
            status: v.status,
            onHand: level.onHand,
            reserved: level.reserved,
            available: level.available,
            neverStocked: w.neverStocked.has(v.id),
          };
        })}
      />
    </ProductWorkspace>
  );
}
