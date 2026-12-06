"use client";

import { PackagePlus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { InventoryRow } from "@/modules/inventory/stock-list";
import { ReceiveSheet, type ReceiveTarget, useUnconfirmedReceipts } from "../products/_components/receive-sheet";
import { sizeLabel } from "../products/_components/sizes-editor";

export type Group = { productId: string; title: string; lang?: string; status: InventoryRow["productStatus"]; rows: InventoryRow[] };

const PRODUCT: Record<InventoryRow["productStatus"], { text: string; tone: "success" | "neutral" | "outline" }> = {
  published: { text: "Published", tone: "success" },
  draft: { text: "Draft", tone: "neutral" },
  archived: { text: "Archived", tone: "outline" },
};

/** A size's state in words. None available says why when pieces are in the room but all held for orders. */
function StateBadge({ row }: { row: InventoryRow }) {
  switch (row.state) {
    case "in_stock":
      return <Badge tone="success">In stock</Badge>;
    case "low":
      return <Badge tone="warning">Low</Badge>;
    case "none":
      return <Badge tone="danger">{row.onHand > 0 ? "All reserved" : "None available"}</Badge>;
    case "never":
      return <Badge tone="neutral">Never stocked</Badge>;
    case "inactive":
      return <Badge tone="outline">{row.productStatus === "archived" ? "Product archived" : "Size deactivated"}</Badge>;
  }
}

/**
 * The inventory list, product by product: each size with its figures and state, its history one press away, and receiving for
 * whoever may receive stock (in a side panel, as on the product's own page). Figures are what the server read; a receipt whose
 * outcome is not known marks its size "Not confirmed" until it is checked.
 */
export function InventoryList({ groups, userId, canReceive }: { groups: Group[]; userId: string; canReceive: boolean }) {
  const [receive, setReceive] = useState<ReceiveTarget | null>(null);
  const unconfirmed = useUnconfirmedReceipts(userId, canReceive ? groups.flatMap((g) => g.rows.map((r) => r.sku)) : [], receive);
  const action = (g: Group, r: InventoryRow) => {
    if (!canReceive || r.state === "inactive") return null;
    const open = unconfirmed.includes(r.sku);
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`${open ? "Check the receipt for" : "Receive stock for"} ${g.title}, ${sizeLabel(r)}`}
        onClick={() => setReceive({ sku: r.sku, label: sizeLabel(r), product: g.title, productLang: g.lang, onHand: r.onHand, first: r.state === "never" })}
      >
        {open ? <RefreshCw aria-hidden="true" /> : <PackagePlus aria-hidden="true" />}
        {open ? "Check" : "Receive"}
      </Button>
    );
  };
  const figure = (r: InventoryRow, key: "onHand" | "reserved" | "available") => (unconfirmed.includes(r.sku) ? <span className="text-xs font-normal text-warning">Not confirmed</span> : r[key]);
  return (
    <>
      {/* Desktop and tablet: one table, a heading row per product. */}
      <table className="hidden w-full border-collapse text-sm md:table" aria-label="Stock by size">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="py-2 pr-3 pl-5 font-semibold">
              Size
            </th>
            <th scope="col" className="px-3 py-2 font-semibold">
              SKU
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">
              On hand
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">
              Reserved
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">
              Available
            </th>
            <th scope="col" className="px-3 py-2 font-semibold">
              State
            </th>
            <th scope="col" className="py-2 pr-5 pl-3 text-right font-semibold">
              <span className="sr-only">Receive</span>
            </th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.productId} className="border-b last:border-0">
            <tr className="bg-muted/40">
              <th scope="colgroup" colSpan={7} className="py-2 pr-5 pl-5 text-left font-normal">
                <span className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/products/${g.productId}/variants`} lang={g.lang} className="font-semibold text-foreground underline-offset-4 hover:underline">
                    {g.title}
                  </Link>
                  <Badge tone={PRODUCT[g.status].tone}>{PRODUCT[g.status].text}</Badge>
                </span>
              </th>
            </tr>
            {g.rows.map((r) => (
              <tr key={r.variantId} data-sku={r.sku} className={cn("border-t transition-colors duration-150 hover:bg-[#faf9f7]", r.state === "inactive" && "text-muted-foreground")}>
                <th scope="row" className="py-2 pr-3 pl-5 text-left font-medium">
                  {sizeLabel(r)}
                </th>
                <td className="px-3 py-2">
                  <Link href={`/admin/skus/${encodeURIComponent(r.sku)}`} className="font-mono text-xs text-ring underline underline-offset-2" aria-label={`Stock of ${r.sku}`}>
                    {r.sku}
                  </Link>
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{figure(r, "onHand")}</td>
                <td className="px-3 py-2 text-right tabular-nums">{figure(r, "reserved")}</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.state === "inactive" ? <span className="font-normal">Not for sale</span> : figure(r, "available")}</td>
                <td className="px-3 py-2">
                  <span className="flex flex-wrap items-center gap-1">
                    <StateBadge row={r} />
                    {r.awaitingInspection ? <Badge tone="info">{r.awaitingInspection} awaiting inspection</Badge> : null}
                  </span>
                </td>
                <td className="py-2 pr-5 pl-3 text-right">{action(g, r)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>

      {/* Phone: a card per product, a line per size. */}
      <ul className="divide-y md:hidden" aria-label="Stock by product">
        {groups.map((g) => (
          <li key={g.productId} className="py-3">
            <p className="flex flex-wrap items-center gap-2 px-4">
              <Link href={`/admin/products/${g.productId}/variants`} lang={g.lang} className="inline-flex min-h-11 items-center font-semibold text-foreground">
                {g.title}
              </Link>
              <Badge tone={PRODUCT[g.status].tone}>{PRODUCT[g.status].text}</Badge>
            </p>
            <ul aria-label={`Sizes of ${g.title}`}>
              {g.rows.map((r) => (
                <li key={r.variantId} data-sku={r.sku} className="flex items-center gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <span className="font-medium">{sizeLabel(r)}</span>
                      <StateBadge row={r} />
                      {r.awaitingInspection ? <Badge tone="info">{r.awaitingInspection} to inspect</Badge> : null}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {unconfirmed.includes(r.sku) ? (
                        "Figures not confirmed"
                      ) : (
                        <>
                          <strong className="font-semibold text-foreground">{r.state === "inactive" ? "Not for sale" : `${r.available} available`}</strong> · {r.onHand} on hand · {r.reserved} reserved
                        </>
                      )}
                    </p>
                    <Link href={`/admin/skus/${encodeURIComponent(r.sku)}`} className="inline-flex min-h-11 items-center font-mono text-xs text-ring underline underline-offset-2">
                      {r.sku}
                    </Link>
                  </div>
                  {action(g, r)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {canReceive ? <ReceiveSheet target={receive} userId={userId} onClose={() => setReceive(null)} /> : null}
    </>
  );
}
