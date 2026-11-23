import { randomUUID } from "node:crypto";
import { PackagePlus, Pencil } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { roleHasPermission } from "@/modules/auth/permissions";
import { getStockLevels } from "@/modules/inventory/service";
import { createVariantAction } from "../../../actions";
import { noticeFor } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";
import { bdt } from "../../../orders/_components/labels";
import { AddVariantForm, AddVariantSheet } from "../../_components/add-variant";
import { ProductWorkspace } from "../../_components/product-workspace";
import { loadProduct } from "../../_lib/workspace";

export const metadata = { title: "Sizes and prices · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// Sizes and prices: one variant per size and colour, each with its own SKU, price and stock. Stock changes only through
// the SKU's page (receipts and adjustments in the stock ledger); editing a variant and deactivating it happen on its own
// page, where its version is checked.
export default async function VariantsPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product } = w;
  const [levels, { done }] = await Promise.all([getStockLevels(getDb(), product.variants.map((v) => v.id)), searchParams]);
  const canWrite = roleHasPermission(principal.role, "catalog:write");
  const draft = product.status === "draft";
  const stock = (id: string) => levels.get(id) ?? { onHand: 0, reserved: 0, available: 0 };
  const form = { action: createVariantAction, idempotencyKey: randomUUID(), productId: product.id, stem: product.slug };
  const sizeColour = (v: (typeof product.variants)[number]) => [v.size, v.colour].filter(Boolean).join(" · ");

  return (
    <ProductWorkspace w={w} section="variants" principal={principal} notice={noticeFor(done)}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.01em]">Sizes and prices</h2>
            <p className="max-w-[70ch] text-sm text-muted-foreground">
              One variant per size and colour, with its own SKU, price and stock. Available is what new orders can still take: on hand minus units reserved for orders.
            </p>
          </div>
          {draft && canWrite && product.variants.length ? <AddVariantSheet {...form} /> : null}
        </div>

        {product.variants.length === 0 ? (
          <section aria-labelledby="first-variant" className="grid gap-6 rounded-xl border bg-card p-5 shadow-panel lg:grid-cols-[18rem_minmax(0,1fr)] lg:p-6">
            <div className="space-y-2">
              <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-lg bg-tape-soft text-[#7a4a17]">
                <PackagePlus className="size-5" />
              </span>
              <h3 id="first-variant" className="font-semibold">
                Add the first size
              </h3>
              <p className="text-sm text-muted-foreground">Each variant is one size or colour customers can choose, with its own price. Add one now; you can add the others after.</p>
            </div>
            {draft && canWrite ? (
              <div role="region" aria-label="Add a variant">
                <AddVariantForm {...form} />
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No variants.</p>
            )}
          </section>
        ) : (
          <Card className="overflow-hidden" role="region" aria-label="Variants and stock">
            <Table className="hidden md:table">
              <caption className="sr-only">Variants and their stock</caption>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Size and colour</TableHead>
                  <TableHead>SKU</TableHead>
                  <TableHead num>Price</TableHead>
                  <TableHead num>Available</TableHead>
                  <TableHead num>Reserved</TableHead>
                  <TableHead num>On hand</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {product.variants.map((v) => {
                  const s = stock(v.id);
                  return (
                    <TableRow key={v.id} data-status={v.status} className={cn(v.status !== "active" && "text-muted-foreground")}>
                      <TableCell className="font-medium">{sizeColour(v) || <span className="text-muted-foreground">Not set</span>}</TableCell>
                      <TableCell>
                        <Link href={`/admin/skus/${encodeURIComponent(v.sku)}`} className="font-mono text-[0.8125rem] whitespace-nowrap">
                          {v.sku}
                        </Link>
                      </TableCell>
                      <TableCell num>{bdt(v.pricePaisa)}</TableCell>
                      <TableCell num className={cn("font-semibold", s.available === 0 && v.status === "active" && "text-destructive")}>
                        {s.available}
                      </TableCell>
                      <TableCell num>{s.reserved}</TableCell>
                      <TableCell num>{s.onHand}</TableCell>
                      <TableCell>
                        <Badge tone={v.status === "active" ? "success" : "neutral"} dot>
                          {v.status === "active" ? "Active" : "Inactive"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className="flex justify-end gap-1.5">
                          {v.status === "active" ? (
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/admin/skus/${encodeURIComponent(v.sku)}`} aria-label={`Stock of ${v.sku}`}>
                                Stock
                              </Link>
                            </Button>
                          ) : null}
                          {v.status === "active" && canWrite ? (
                            <Button asChild variant="ghost" size="sm">
                              <Link href={`/admin/variants/${v.id}/edit`} aria-label={`${draft ? "Edit" : "Manage"} ${v.sku}`}>
                                <Pencil aria-hidden="true" />
                                {draft ? "Edit" : "Manage"}
                              </Link>
                            </Button>
                          ) : null}
                        </span>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {/* On a phone: one row per variant with its figures and actions, instead of a sideways-scrolling table. */}
            <ul aria-label="Variants" className="divide-y md:hidden">
              {product.variants.map((v) => {
                const s = stock(v.id);
                return (
                  <li key={v.id} className="space-y-3 px-4 py-4" data-variant={v.sku}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">{sizeColour(v) || "No size or colour"}</p>
                        <p className="font-mono text-xs break-all text-muted-foreground">{v.sku}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold tabular-nums">{bdt(v.pricePaisa)}</p>
                        <Badge tone={v.status === "active" ? "success" : "neutral"} dot>
                          {v.status === "active" ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>
                    <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border text-center text-sm">
                      {(
                        [
                          ["Available", s.available],
                          ["Reserved", s.reserved],
                          ["On hand", s.onHand],
                        ] as const
                      ).map(([term, n]) => (
                        <div key={term} className="bg-card px-2 py-1.5">
                          <dt className="text-xs text-muted-foreground">{term}</dt>
                          <dd className={cn("font-semibold tabular-nums", term === "Available" && n === 0 && v.status === "active" && "text-destructive")}>{n}</dd>
                        </div>
                      ))}
                    </dl>
                    {v.status === "active" ? (
                      <div className="flex gap-2">
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/admin/skus/${encodeURIComponent(v.sku)}`} aria-label={`Stock of ${v.sku}`}>
                            Stock
                          </Link>
                        </Button>
                        {canWrite ? (
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/admin/variants/${v.id}/edit`} aria-label={`${draft ? "Edit" : "Manage"} ${v.sku}`}>
                              {draft ? "Edit" : "Manage"}
                            </Link>
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        <p className="text-[0.8125rem] text-muted-foreground">Stock changes only through a SKU&apos;s page (receive, adjust or count), where each change is recorded in the stock history.</p>
      </div>
    </ProductWorkspace>
  );
}
