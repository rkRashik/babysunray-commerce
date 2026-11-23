import { randomUUID } from "node:crypto";
import Link from "next/link";
import { formatCentimetres, MEASUREMENT_POINTS } from "@/modules/catalogue/content";
import { ActionForm } from "../../../_components/action-form";
import { replaceMeasurementsAction } from "../../../content-actions";
import { MEASUREMENT_LABELS } from "../../../_lib/labels";
import { requireAdmin } from "../../../_lib/session";
import { ProductWorkspace } from "../../_components/product-workspace";
import { SizeChartEditor } from "../../_components/size-chart-editor";
import { loadProduct, sectionHref } from "../../_lib/workspace";

export const metadata = { title: "Size chart · Product · Admin" };

// The size chart: one row per size on the product's active SKUs (and any size already measured), one column per
// measuring point, in centimetres with at most one decimal. Saving replaces the whole chart; an empty cell has no
// value. Stored exactly as whole millimetres.
export default async function MeasurementsPage({ params }: { params: Promise<{ productId: string }> }) {
  const principal = await requireAdmin("catalog:read", "catalog:write");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const sizes = [...new Set([...product.variants.filter((v) => v.status === "active" && v.size).map((v) => v.size as string), ...product.measurements.map((m) => m.size)])];

  return (
    <ProductWorkspace w={w} section="sizechart" principal={principal}>
      <div className="max-w-5xl space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-[-0.01em]">Size chart</h2>
          <p className="max-w-[70ch] text-sm text-muted-foreground">One row per size of the product&apos;s active variants, in centimetres. Customers see only the measurements you fill in.</p>
        </div>
        <section aria-label="Measurements in centimetres" className="rounded-xl border bg-card p-5 shadow-panel">
          {product.status !== "draft" ? (
            <p className="text-sm text-muted-foreground">This product is {product.status}, so its size chart cannot be changed here.</p>
          ) : sizes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active variant has a size yet. Give each variant a size first in{" "}
              <Link href={sectionHref(product.id, "variants")} className="font-semibold underline">
                Sizes and prices
              </Link>
              .
            </p>
          ) : (
            <ActionForm
              action={replaceMeasurementsAction}
              idempotencyKey={randomUUID()}
              hidden={{ productId: product.id, version: String(product.version), rows: String(sizes.length), ...Object.fromEntries(sizes.map((s, i) => [`size${i}`, s])) }}
              submitLabel="Save size chart"
            >
              <p className="text-sm text-muted-foreground">
                For example 42 or 42.5. Leave a cell empty when a measurement does not apply to a size. Measure the same way for every size and say how in the size guidance.
              </p>
              <SizeChartEditor sizes={sizes} points={MEASUREMENT_POINTS} labels={MEASUREMENT_LABELS} values={Object.fromEntries(product.measurements.map((m) => [`${m.size}|${m.point}`, formatCentimetres(m.valueMm)]))} />
            </ActionForm>
          )}
        </section>
      </div>
    </ProductWorkspace>
  );
}
