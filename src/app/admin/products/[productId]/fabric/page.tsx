import { randomUUID } from "node:crypto";
import { updateFabricAction } from "../../../actions";
import { formatTime, noticeFor } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";
import { FabricFields } from "../../_components/fabric-fields";
import { NotEditable } from "../../_components/not-editable";
import { ProductWorkspace, SectionHeading, Surface } from "../../_components/product-workspace";
import { SectionForm } from "../../_components/section-form";
import { loadProduct } from "../../_lib/workspace";

export const metadata = { title: "Fabric and care · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// The fabric statement, its confirmation (who and when are recorded on the server) and the care instructions.
export default async function FabricPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "catalog:write", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const { done } = await searchParams;

  return (
    <ProductWorkspace w={w} section="fabric" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Fabric and care" note={<span data-testid="fabric-confirmation">{product.fabricConfirmedAt ? `Fabric confirmed ${formatTime(product.fabricConfirmedAt)}` : "Fabric not confirmed"}</span>} />
      {product.status !== "draft" ? (
        <NotEditable product={product} what="its fabric and care" />
      ) : (
        <SectionForm key={product.version} action={updateFabricAction} idempotencyKey={randomUUID()} hidden={{ productId: product.id, version: String(product.version) }}>
          <Surface aria-label="Fabric and care" className="space-y-5 p-5">
            <FabricFields
              confirmed={product.fabricConfirmedAt !== null}
              values={{ fabricEn: product.fabricEn ?? "", fabricBn: product.fabricBn ?? "", careEn: product.careEn ?? "", careBn: product.careBn ?? "" }}
            />
          </Surface>
        </SectionForm>
      )}
    </ProductWorkspace>
  );
}
