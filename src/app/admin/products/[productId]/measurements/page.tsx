import { randomUUID } from "node:crypto";
import Link from "next/link";
import { getDb } from "@/db/client";
import { formatCentimetres, MEASUREMENT_POINTS } from "@/modules/catalogue/content";
import { usualMeasurementPoints } from "@/modules/catalogue/service";
import { noticeFor } from "../../../_components/shell";
import { replaceMeasurementsAction } from "../../../content-actions";
import { MEASUREMENT_LABELS } from "../../../_lib/labels";
import { requireAdmin } from "../../../_lib/session";
import { NotEditable } from "../../_components/not-editable";
import { ProductWorkspace, SectionHeading, Surface } from "../../_components/product-workspace";
import { SectionForm } from "../../_components/section-form";
import { SizeChartEditor } from "../../_components/size-chart-editor";
import { loadProduct, sectionHref } from "../../_lib/workspace";

export const metadata = { title: "Size chart · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// The size chart: one row per size on the product's active SKUs (and any size already measured), one column per
// measuring point, in centimetres with at most one decimal. Saving replaces the whole chart; an empty cell has no
// value. Stored exactly as whole millimetres.
export default async function MeasurementsPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "catalog:write", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const [{ done }, usual] = await Promise.all([searchParams, product.measurements.length ? ([] as string[]) : usualMeasurementPoints(getDb(), product.categoryId)]);
  const sizes = [...new Set([...product.variants.filter((v) => v.status === "active" && v.size).map((v) => v.size as string), ...product.measurements.map((m) => m.size)])];

  return (
    <ProductWorkspace w={w} section="sizechart" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Size chart" note="Centimetres, for example 42 or 42.5. Empty fields are not shown." />
      {product.status !== "draft" ? (
        <NotEditable product={product} what="its size chart" />
      ) : sizes.length === 0 ? (
        <Surface aria-label="Measurements in centimetres" className="px-5 py-6 text-sm">
          Each size gets a row here. Add sizes first in{" "}
          <Link href={sectionHref(product.id, "variants")} className="font-semibold underline">
            Sizes and stock
          </Link>
          .
        </Surface>
      ) : (
        // A new size adds a row without a new product version, so the rows are part of the key.
        <SectionForm
          key={`${product.version}:${sizes.join("|")}`}
          action={replaceMeasurementsAction}
          idempotencyKey={randomUUID()}
          hidden={{ productId: product.id, version: String(product.version), rows: String(sizes.length), ...Object.fromEntries(sizes.map((s, i) => [`size${i}`, s])) }}
        >
          <Surface aria-label="Measurements in centimetres" className="p-5">
            <SizeChartEditor sizes={sizes} points={MEASUREMENT_POINTS} start={MEASUREMENT_POINTS.filter((p) => usual.includes(p))} labels={MEASUREMENT_LABELS} values={Object.fromEntries(product.measurements.map((m) => [`${m.size}|${m.point}`, formatCentimetres(m.valueMm)]))} />
          </Surface>
        </SectionForm>
      )}
    </ProductWorkspace>
  );
}
