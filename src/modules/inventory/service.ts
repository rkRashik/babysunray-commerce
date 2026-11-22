import "server-only";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { type Db, PG_NUMERIC_OUT_OF_RANGE, pgErrorCode } from "@/db/database";
import { inventoryBalances, stockMovements, variants } from "@/db/schema";
import { type Actor, validateActor } from "../actor";
import { normalizeSku } from "../catalogue/rules";
import { DomainError, invalidInput } from "../domain-error";
import { validateAdjustmentDelta, validateReason, validateReceiptQuantity } from "./rules";

export type StockMovement = typeof stockMovements.$inferSelect;
export type StockChange = { onHand: number; movement: StockMovement };

export type StockReceipt = { sku: string; quantity: number; reason?: string | null; actor: Actor };
export type StockAdjustment = { sku: string; quantityDelta: number; reason: string; actor: Actor };

/** Adds received units to a SKU's on-hand stock and records the receipt. */
export async function receiveStock(db: Db, input: StockReceipt): Promise<StockChange> {
  return recordMovement(db, {
    sku: normalizeSku(input.sku),
    movementType: "receipt",
    quantityDelta: validateReceiptQuantity(input.quantity),
    reason: validateReason(input.reason, false),
    actor: validateActor(input.actor),
  });
}

/** Corrects a SKU's on-hand stock up or down with a required reason. Never below the units reserved for orders. */
export async function adjustStock(db: Db, input: StockAdjustment): Promise<StockChange> {
  return recordMovement(db, {
    sku: normalizeSku(input.sku),
    movementType: "adjustment",
    quantityDelta: validateAdjustmentDelta(input.quantityDelta),
    reason: validateReason(input.reason, true),
    actor: validateActor(input.actor),
  });
}

type Movement = {
  sku: string;
  movementType: StockMovement["movementType"];
  quantityDelta: number;
  reason: string | null;
  actor: Actor;
};

// The only write path for stock: the balance change and its ledger row commit together or not at all.
async function recordMovement(db: Db, m: Movement): Promise<StockChange> {
  try {
    return await db.transaction(async (tx) => {
      const variantId = await findVariantId(tx, m.sku);

      // Conditional atomic update. A concurrent change to the same row waits for the row lock, then
      // PostgreSQL re-checks the condition against the committed balance (READ COMMITTED).
      const [balance] = await tx
        .update(inventoryBalances)
        .set({ onHand: sql`${inventoryBalances.onHand} + ${m.quantityDelta}`, updatedAt: sql`now()` })
        .where(
          and(
            eq(inventoryBalances.variantId, variantId),
            // Reserved units belong to orders: a decrease may not take on-hand below them (and never below zero).
            sql`${inventoryBalances.onHand} + ${m.quantityDelta} >= ${inventoryBalances.reserved}`,
          ),
        )
        .returning({ onHand: inventoryBalances.onHand });
      // Every variant gets a balance row at creation, so a failed increase means that invariant broke.
      if (!balance && m.quantityDelta > 0) throw new Error("Inventory balance row is missing for this variant.");
      if (!balance) throw new DomainError("INSUFFICIENT_STOCK", "Not enough stock on hand for this change (units reserved for orders cannot be removed).");

      const [movement] = await tx
        .insert(stockMovements)
        .values({
          variantId,
          movementType: m.movementType,
          quantityDelta: m.quantityDelta,
          reason: m.reason,
          actorType: m.actor.type,
          actorRef: m.actor.ref,
          actorUserId: m.actor.type === "user" ? m.actor.ref : null,
        })
        .returning();
      return { onHand: balance.onHand, movement };
    });
  } catch (error) {
    if (pgErrorCode(error) === PG_NUMERIC_OUT_OF_RANGE) {
      throw new DomainError("STOCK_LIMIT_EXCEEDED", "The resulting stock quantity is too large.");
    }
    throw error;
  }
}

export type StockLevel = { variantId: string; onHand: number; reserved: number; available: number };

/** Current stock for a SKU: physical on-hand, units reserved for orders, and what is still available. */
export async function getStockLevel(db: Db, rawSku: string): Promise<StockLevel> {
  const [row] = await db
    .select({
      variantId: inventoryBalances.variantId,
      onHand: inventoryBalances.onHand,
      reserved: inventoryBalances.reserved,
      available: sql<number>`${inventoryBalances.onHand} - ${inventoryBalances.reserved}`.mapWith(Number),
    })
    .from(variants)
    .innerJoin(inventoryBalances, eq(inventoryBalances.variantId, variants.id))
    .where(eq(variants.sku, normalizeSku(rawSku)));
  if (!row) throw new DomainError("VARIANT_NOT_FOUND", "No variant has this SKU.");
  return row;
}

/** Current stock of several variants in one query (a product page), keyed by variant id; read-only. */
export async function getStockLevels(db: Db, variantIds: string[]): Promise<Map<string, StockLevel>> {
  if (variantIds.length === 0) return new Map();
  const rows = await db
    .select({
      variantId: inventoryBalances.variantId,
      onHand: inventoryBalances.onHand,
      reserved: inventoryBalances.reserved,
      available: sql<number>`${inventoryBalances.onHand} - ${inventoryBalances.reserved}`.mapWith(Number),
    })
    .from(inventoryBalances)
    .where(inArray(inventoryBalances.variantId, variantIds));
  return new Map(rows.map((r) => [r.variantId, r]));
}

/** Stock movements for a SKU, oldest first. */
export async function listStockMovements(db: Db, rawSku: string): Promise<StockMovement[]> {
  const variantId = await findVariantId(db, normalizeSku(rawSku));
  return db.select().from(stockMovements).where(eq(stockMovements.variantId, variantId)).orderBy(asc(stockMovements.id));
}

/**
 * One page of a SKU's movements, oldest first. The identity id is unique and increases with every insert,
 * so it alone is a stable order; `afterId` continues from the last row of the previous page.
 */
export async function listStockMovementsPage(
  db: Db,
  rawSku: string,
  options: { limit: number; afterId?: number },
): Promise<{ items: StockMovement[]; hasMore: boolean }> {
  const { limit, afterId } = options;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw invalidInput("limit", "must be 1 to 100");
  if (afterId !== undefined && (!Number.isSafeInteger(afterId) || afterId < 0)) throw invalidInput("cursor", "is not valid");
  const variantId = await findVariantId(db, normalizeSku(rawSku));
  const rows = await db
    .select()
    .from(stockMovements)
    .where(and(eq(stockMovements.variantId, variantId), afterId === undefined ? undefined : gt(stockMovements.id, afterId)))
    .orderBy(asc(stockMovements.id))
    .limit(limit + 1);
  return { items: rows.slice(0, limit), hasMore: rows.length > limit };
}

/** One ledger row with its SKU. Ledger rows never change, so this is exactly what was committed. */
export async function getStockMovement(db: Db, movementId: number): Promise<{ sku: string; movement: StockMovement }> {
  const [row] = await db
    .select({ sku: variants.sku, movement: stockMovements })
    .from(stockMovements)
    .innerJoin(variants, eq(variants.id, stockMovements.variantId))
    .where(eq(stockMovements.id, movementId));
  if (!row) throw new Error("Stock movement not found.");
  return row;
}

async function findVariantId(db: Pick<Db, "select">, sku: string): Promise<string> {
  const [variant] = await db.select({ id: variants.id }).from(variants).where(eq(variants.sku, sku));
  if (!variant) throw new DomainError("VARIANT_NOT_FOUND", "No variant has this SKU.");
  return variant.id;
}
