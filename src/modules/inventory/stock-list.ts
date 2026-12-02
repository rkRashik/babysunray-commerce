import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "@/db/database";
import { assertPermission, type Principal } from "../auth/principal";
import { invalidInput } from "../domain-error";

// The inventory list: every size of every product with its stock, as the stock words are used on every screen. On hand is every
// piece in the room; reserved is held for orders; available is on hand less reserved. Returned pieces awaiting inspection are
// not on hand until they pass (counted apart). One state per size, in this order: a size that cannot be sold (deactivated, or its
// product archived) is inactive; an active size with no stock movement ever is never stocked; else none available, low (1 to
// `low`, a view only) or in stock.

export type StockState = "inactive" | "never" | "none" | "low" | "in_stock";
export const STOCK_FILTERS = ["all", "low", "none", "never", "inspection", "inactive"] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number];
export const isStockFilter = (value: unknown): value is StockFilter => typeof value === "string" && (STOCK_FILTERS as readonly string[]).includes(value);

export type InventoryRow = {
  variantId: string;
  sku: string;
  size: string | null;
  colour: string | null;
  productId: string;
  productStatus: "draft" | "published" | "archived";
  nameEn: string | null;
  nameBn: string | null;
  slug: string;
  onHand: number;
  reserved: number;
  available: number;
  awaitingInspection: number;
  state: StockState;
};

/** The most sizes one read returns (a whole shop of this size reads at once). */
export const MAX_INVENTORY_ROWS = 2_000;

const count = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error("stock figure out of range");
  return n;
};

/**
 * Sizes matching a search (SKU, product name in either language or web address), with the count of each filter over that
 * search and the totals. Read in one snapshot. `low` is the view's low-stock line (1 to 99), not a rule.
 */
export async function readInventory(db: Db, principal: Principal, options: { q?: string; filter: StockFilter; low: number }) {
  assertPermission(principal, "stock:read");
  if (!Number.isSafeInteger(options.low) || options.low < 1 || options.low > 99) throw invalidInput("low", "must be 1 to 99");
  const term = (options.q ?? "").trim().slice(0, 100);
  if (/\p{Cc}/u.test(term)) throw invalidInput("q", "must not contain control characters");
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  // shortcut: one bounded read and filtering in memory; page in SQL once a shop has more than MAX_INVENTORY_ROWS sizes.
  const { rows } = await db.execute<Record<string, string | number | null>>(sql`
    select v.id, v.sku, v.size, v.colour, p.id as product_id, p.status as product_status, p.name_en, p.name_bn, p.slug,
           coalesce(b.on_hand, 0) as on_hand, coalesce(b.reserved, 0) as reserved,
           coalesce((select sum(q.quantity) from quarantine_items q where q.variant_id = v.id and q.status = 'awaiting_inspection'), 0) as awaiting,
           case when v.status <> 'active' or p.status = 'archived' then 'inactive'
                when not exists (select 1 from stock_movements m where m.variant_id = v.id) then 'never'
                when coalesce(b.on_hand, 0) - coalesce(b.reserved, 0) <= 0 then 'none'
                when coalesce(b.on_hand, 0) - coalesce(b.reserved, 0) <= ${options.low} then 'low'
                else 'in_stock' end as state
      from variants v join products p on p.id = v.product_id left join inventory_balances b on b.variant_id = v.id
     where ${term ? sql`(v.sku ilike ${like} or p.name_en ilike ${like} or p.name_bn ilike ${like} or p.slug ilike ${like})` : sql`true`}
     order by lower(coalesce(p.name_en, p.name_bn, p.slug)), p.id, v.created_at, v.sku
     limit ${MAX_INVENTORY_ROWS + 1}`);
  const all: InventoryRow[] = rows.slice(0, MAX_INVENTORY_ROWS).map((r) => {
    const onHand = count(r.on_hand);
    const reserved = count(r.reserved);
    return {
      variantId: r.id as string,
      sku: r.sku as string,
      size: r.size as string | null,
      colour: r.colour as string | null,
      productId: r.product_id as string,
      productStatus: r.product_status as InventoryRow["productStatus"],
      nameEn: r.name_en as string | null,
      nameBn: r.name_bn as string | null,
      slug: r.slug as string,
      onHand,
      reserved,
      available: onHand - reserved,
      awaitingInspection: count(r.awaiting),
      state: r.state as StockState,
    };
  });
  const matches: Record<StockFilter, (r: InventoryRow) => boolean> = {
    all: () => true,
    low: (r) => r.state === "low",
    none: (r) => r.state === "none",
    never: (r) => r.state === "never",
    inspection: (r) => r.awaitingInspection > 0,
    inactive: (r) => r.state === "inactive",
  };
  const sellable = all.filter((r) => r.state !== "inactive");
  const sum = (key: "onHand" | "reserved" | "available" | "awaitingInspection", list = all) => list.reduce((n, r) => n + r[key], 0);
  return {
    rows: all.filter(matches[options.filter]),
    counts: Object.fromEntries(STOCK_FILTERS.map((f) => [f, all.filter(matches[f]).length])) as Record<StockFilter, number>,
    // On hand counts every piece in the room; available only what active sizes of live products can sell.
    totals: { onHand: sum("onHand"), reserved: sum("reserved"), available: sum("available", sellable), awaitingInspection: sum("awaitingInspection") },
    truncated: rows.length > MAX_INVENTORY_ROWS,
  };
}
