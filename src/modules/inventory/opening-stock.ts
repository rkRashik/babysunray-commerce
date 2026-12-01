import "server-only";
import { and, asc, eq, ne, notExists, sql } from "drizzle-orm";
import type { Db } from "@/db/database";
import { products, stockMovements, variants } from "@/db/schema";
import { assertPermission, type Principal } from "../auth/principal";
import { createVariantOnce } from "../catalogue/operations";
import { validateId } from "../catalogue/rules";
import { DomainError, invalidInput } from "../domain-error";
import { receiveStockOnce } from "./operations";

// A product's new sizes and their opening stock. Creating a SKU and receiving stock stay two operations, each with its own
// permission, idempotency key, actor and ledger row; they only share one commit, so either every row of a save is recorded
// or none is. Stock changes only through receiveStockOnce; a quantity of 0 makes no receipt.

/** One row of the sizes editor. Both keys are made once by the client and reused on every retry of that row. */
export type NewSize = { variantKey: string; receiptKey: string; sku: string; size: string | null; colour: string | null; pricePaisa: number; quantity: number };
export type SavedSize = { sku: string; variantId: string; received: number; replayed: boolean };

export const MAX_NEW_SIZES = 60;
export const OPENING_STOCK_REASON = "Opening stock";

/** A refused row: its position in the request and the reason. Nothing of the request was saved. */
export class NewSizeError extends DomainError {
  constructor(
    readonly row: number,
    cause: DomainError,
  ) {
    super(cause.code, cause.message);
  }
}

/** Creates every row's SKU and records its opening receipt, all or nothing. A repeated request answers with what was saved the first time. */
export async function addSizesOnce(db: Db, principal: Principal, rawProductId: string, rows: NewSize[]): Promise<SavedSize[]> {
  assertPermission(principal, "catalog:write");
  const productId = validateId(rawProductId, "productId");
  if (rows.length < 1 || rows.length > MAX_NEW_SIZES) throw invalidInput("rows", `must be 1 to ${MAX_NEW_SIZES}`);
  for (const [i, r] of rows.entries()) {
    if (!Number.isSafeInteger(r.quantity) || r.quantity < 0) throw new NewSizeError(i, invalidInput("quantity", "must be a whole number, 0 or more"));
  }
  if (rows.some((r) => r.quantity > 0)) assertPermission(principal, "stock:receive");

  return db.transaction(async (tx) => {
    // Two saves for one product run one after the other, so neither misses the other's duplicate size and colour.
    await tx.select({ id: products.id }).from(products).where(eq(products.id, productId)).for("update");
    const saved: SavedSize[] = [];
    for (const [i, r] of rows.entries()) {
      try {
        const { value: variant, replayed } = await createVariantOnce(tx, principal, r.variantKey, { productId, sku: r.sku, size: r.size, colour: r.colour, pricePaisa: r.pricePaisa });
        if (!replayed) await refuseDuplicate(tx, variant);
        if (r.quantity > 0) await receiveStockOnce(tx, principal, r.receiptKey, { sku: variant.sku, quantity: r.quantity, reason: OPENING_STOCK_REASON });
        saved.push({ sku: variant.sku, variantId: variant.id, received: r.quantity, replayed });
      } catch (error) {
        throw error instanceof DomainError ? new NewSizeError(i, error) : error;
      }
    }
    return saved;
  });
}

/** Two active sizes may not share a size and colour. An inactive one does not count: selling it again needs a new SKU. */
async function refuseDuplicate(tx: Db, v: { id: string; productId: string; size: string | null; colour: string | null }): Promise<void> {
  const same = (column: typeof variants.size | typeof variants.colour, value: string | null) => sql`lower(coalesce(${column}, '')) = lower(${value ?? ""})`;
  const [other] = await tx
    .select({ sku: variants.sku })
    .from(variants)
    .where(and(eq(variants.productId, v.productId), eq(variants.status, "active"), ne(variants.id, v.id), same(variants.size, v.size), same(variants.colour, v.colour)));
  if (other) throw new DomainError("INVALID_INPUT", `${v.size ?? "No size"}, ${v.colour ?? "no colour"} already exists for this product (${other.sku}).`);
}

export type NeverStockedSize = { variantId: string; sku: string; size: string | null; colour: string | null; productId: string; nameEn: string | null; nameBn: string | null; slug: string };

/** The most sizes one read of the list returns. */
export const MAX_NEVER_STOCKED = 200;

/**
 * Active sizes of draft and published products that have no stock movement of any kind. That is all the ledger can say: it
 * holds no receipt of zero and no record of stock being expected, so a size left at 0 on purpose and one waiting for its
 * first delivery look the same here, and neither is called a pending task. The first movement takes a size off the list.
 */
export async function neverStocked(db: Db, productId?: string): Promise<NeverStockedSize[]> {
  return db
    .select({ variantId: variants.id, sku: variants.sku, size: variants.size, colour: variants.colour, productId: products.id, nameEn: products.nameEn, nameBn: products.nameBn, slug: products.slug })
    .from(variants)
    .innerJoin(products, eq(products.id, variants.productId))
    .where(
      and(
        eq(variants.status, "active"),
        ne(products.status, "archived"),
        productId ? eq(products.id, productId) : undefined,
        notExists(db.select({ one: sql`1` }).from(stockMovements).where(eq(stockMovements.variantId, variants.id))),
      ),
    )
    .orderBy(asc(products.createdAt), asc(products.id), asc(variants.createdAt), asc(variants.sku))
    .limit(MAX_NEVER_STOCKED);
}
