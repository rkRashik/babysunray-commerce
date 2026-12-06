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

/** The most sizes one read lists. The counts and totals always cover every matching size, listed or not. */
export const MAX_INVENTORY_ROWS = 2_000;

const count = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error("stock figure out of range");
  return n;
};

/**
 * Sizes matching a search (SKU, product name in either language or web address) and a filter, with the count of each filter
 * over that search and the totals, both over every matching size. At most `limit` rows are listed (`truncated` says when more
 * matched). Read in one statement, so one snapshot. `low` is the view's low-stock line (1 to 99), not a rule.
 */
export async function readInventory(db: Db, principal: Principal, options: { q?: string; filter: StockFilter; low: number; limit?: number }) {
  assertPermission(principal, "stock:read");
  if (!Number.isSafeInteger(options.low) || options.low < 1 || options.low > 99) throw invalidInput("low", "must be 1 to 99");
  const limit = options.limit ?? MAX_INVENTORY_ROWS;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_INVENTORY_ROWS) throw invalidInput("limit", `must be 1 to ${MAX_INVENTORY_ROWS}`);
  const term = (options.q ?? "").trim().slice(0, 100);
  if (/\p{Cc}/u.test(term)) throw invalidInput("q", "must not contain control characters");
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const where = {
    all: sql`true`,
    low: sql`s.state = 'low'`,
    none: sql`s.state = 'none'`,
    never: sql`s.state = 'never'`,
    inspection: sql`s.awaiting > 0`,
    inactive: sql`s.state = 'inactive'`,
  }[options.filter];
  // One row per listed size, each carrying the figures over every matching size (one row of nulls when none is listed).
  const { rows } = await db.execute<Record<string, string | number | null>>(sql`
    with s as (
      select v.id, v.sku, v.size, v.colour, p.id as product_id, p.status as product_status, p.name_en, p.name_bn, p.slug,
             lower(coalesce(p.name_en, p.name_bn, p.slug)) as sort_name, v.created_at,
             coalesce(b.on_hand, 0) as on_hand, coalesce(b.reserved, 0) as reserved,
             coalesce((select sum(q.quantity) from quarantine_items q where q.variant_id = v.id and q.status = 'awaiting_inspection'), 0) as awaiting,
             case when v.status <> 'active' or p.status = 'archived' then 'inactive'
                  when not exists (select 1 from stock_movements m where m.variant_id = v.id) then 'never'
                  when coalesce(b.on_hand, 0) - coalesce(b.reserved, 0) <= 0 then 'none'
                  when coalesce(b.on_hand, 0) - coalesce(b.reserved, 0) <= ${options.low} then 'low'
                  else 'in_stock' end as state
        from variants v join products p on p.id = v.product_id left join inventory_balances b on b.variant_id = v.id
       where ${term ? sql`(v.sku ilike ${like} or p.name_en ilike ${like} or p.name_bn ilike ${like} or p.slug ilike ${like})` : sql`true`}
    ), agg as (
      select count(*) as n_all, count(*) filter (where state = 'low') as n_low, count(*) filter (where state = 'none') as n_none,
             count(*) filter (where state = 'never') as n_never, count(*) filter (where awaiting > 0) as n_inspection,
             count(*) filter (where state = 'inactive') as n_inactive,
             coalesce(sum(on_hand), 0) as t_on_hand, coalesce(sum(reserved), 0) as t_reserved,
             coalesce(sum(on_hand - reserved) filter (where state <> 'inactive'), 0) as t_available, coalesce(sum(awaiting), 0) as t_awaiting
        from s
    )
    select agg.*, r.* from agg left join lateral (
      select s.* from s where ${where} order by s.sort_name, s.product_id, s.created_at, s.sku limit ${limit}
    ) r on true`);
  const first = rows[0]!;
  const list: InventoryRow[] = rows
    .filter((r) => r.id !== null)
    .map((r) => {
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
  const counts = Object.fromEntries(STOCK_FILTERS.map((f) => [f, count(first[`n_${f}`])])) as Record<StockFilter, number>;
  return {
    rows: list,
    counts,
    // On hand counts every piece in the room; available only what active sizes of live products can sell.
    totals: { onHand: count(first.t_on_hand), reserved: count(first.t_reserved), available: count(first.t_available), awaitingInspection: count(first.t_awaiting) },
    /** More sizes match this search and filter than are listed (`counts[filter]` of them). */
    truncated: counts[options.filter] > list.length,
  };
}
