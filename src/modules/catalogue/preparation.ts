import "server-only";
import { desc, inArray, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/database";
import { productMeasurements, productMedia, products, variants } from "@/db/schema";
import { assertPermission, type Principal } from "../auth/principal";
import { type PreparationItem, READINESS_ITEMS } from "./readiness";

// The readiness checklist (readiness.ts) as SQL, so Admin can count and filter products by what they still
// need without loading every product. Each expression is true when the item is MET for the product row; an
// integration test checks that they agree with evaluateReadiness for real rows. Like the checklist, this is
// advisory: it never makes a product eligible for publication (no publication rule is approved).

const activeVariant = (extra?: SQL) => sql`exists (select 1 from ${variants} v where v.product_id = ${products.id} and v.status = 'active'${extra ? sql` and ${extra}` : sql``})`;
const hasMedia = sql`exists (select 1 from ${productMedia} m where m.product_id = ${products.id})`;

export const MET: Record<PreparationItem, SQL> = {
  name: sql`(${products.nameEn} is not null and ${products.nameBn} is not null)`,
  description: sql`(${products.descriptionEn} is not null and ${products.descriptionBn} is not null)`,
  variant: activeVariant(),
  measurements: sql`(${activeVariant(sql`v.size is not null`)} and not ${activeVariant(sql`v.size is not null and not exists (select 1 from ${productMeasurements} pm where pm.product_id = ${products.id} and pm.size = v.size)`)})`,
  fabric: sql`(${products.fabricEn} is not null and ${products.fabricBn} is not null and ${products.fabricConfirmedAt} is not null)`,
  care: sql`(${products.careEn} is not null and ${products.careBn} is not null)`,
  sizes: sql`(${activeVariant()} and not ${activeVariant(sql`v.size is null`)})`,
  category: sql`(${products.categoryId} is not null)`,
  photo: hasMedia,
  alt: sql`(${hasMedia} and not exists (select 1 from ${productMedia} m where m.product_id = ${products.id} and (m.alt_en is null or m.alt_bn is null)))`,
};

export const isPreparationItem = (value: unknown): value is PreparationItem => typeof value === "string" && Object.hasOwn(MET, value);

/** Which items each of these products meets (for list indicators). One query, whatever the number of products. */
export async function readinessFlags(db: Db, productIds: string[]): Promise<Map<string, Record<PreparationItem, boolean>>> {
  if (productIds.length === 0) return new Map();
  const columns = Object.fromEntries(READINESS_ITEMS.map((i) => [i.id, sql<boolean>`${MET[i.id]}`.mapWith(Boolean)])) as Record<PreparationItem, SQL.Aliased<boolean> | SQL<boolean>>;
  const rows = await db
    .select({ id: products.id, ...(columns as Record<PreparationItem, SQL<boolean>>) })
    .from(products)
    .where(inArray(products.id, productIds));
  return new Map(rows.map(({ id, ...flags }) => [id, flags as Record<PreparationItem, boolean>]));
}

/** What a draft needs to be published: the founder-stated items, and the rule's (without a rule, the proposed ones). */
export function requiredItems(rule: { items: readonly string[] } | null): Set<PreparationItem> {
  return new Set(READINESS_ITEMS.filter((i) => i.basis === "approved" || (rule ? rule.items.includes(i.id) : i.basis === "pending")).map((i) => i.id));
}

export type DraftRow = { id: string; nameEn: string | null; nameBn: string | null; updatedAt: Date; mediaId: string | null; missing: PreparationItem[] };

/** The drafts changed last with what each still needs, and how many drafts need nothing more. Two queries, read-only. */
export async function draftsInProgress(db: Db, principal: Principal, required: Set<PreparationItem>, limit = 6): Promise<{ complete: number; drafts: DraftRow[] }> {
  assertPermission(principal, "catalog:write");
  const flags = Object.fromEntries([...required].map((id) => [id, sql<boolean>`${MET[id]}`.mapWith(Boolean)])) as Record<PreparationItem, SQL<boolean>>;
  const all = sql.join([...required].map((id) => MET[id]), sql` and `);
  const rows = await db
    .select({
      id: products.id,
      nameEn: products.nameEn,
      nameBn: products.nameBn,
      updatedAt: products.updatedAt,
      mediaId: sql<string | null>`(select m.id from ${productMedia} m where m.product_id = ${sql.raw('"products"."id"')} order by m.position, m.created_at limit 1)`,
      ...flags,
    })
    .from(products)
    .where(sql`${products.status} = 'draft'`)
    .orderBy(desc(products.updatedAt), desc(products.id))
    .limit(limit);
  const [{ complete }] = await db.select({ complete: sql<number>`count(*)`.mapWith(Number) }).from(products).where(sql`${products.status} = 'draft' and ${all}`);
  return {
    complete,
    drafts: rows.map((r) => ({ id: r.id, nameEn: r.nameEn, nameBn: r.nameBn, updatedAt: r.updatedAt, mediaId: r.mediaId, missing: READINESS_ITEMS.map((i) => i.id).filter((id) => required.has(id) && !(r as unknown as Record<string, boolean>)[id]) })),
  };
}

export type PreparationOverview = { drafts: number; published: number; unmet: Record<PreparationItem, number> };

/** How many draft products do not yet meet each item, and how many products are published. One query, read-only. */
export async function preparationOverview(db: Db, principal: Principal): Promise<PreparationOverview> {
  assertPermission(principal, "catalog:read");
  const draft = sql`${products.status} = 'draft'`;
  const counts = Object.fromEntries(READINESS_ITEMS.map((i) => [i.id, sql<number>`count(*) filter (where ${draft} and not ${MET[i.id]})`.mapWith(Number)])) as Record<PreparationItem, SQL<number>>;
  const [row] = await db
    .select({ drafts: sql<number>`count(*) filter (where ${draft})`.mapWith(Number), published: sql<number>`count(*) filter (where ${products.status} = 'published')`.mapWith(Number), ...counts })
    .from(products)
    .where(sql`${products.status} in ('draft', 'published')`);
  const { drafts, published, ...unmet } = row;
  return { drafts, published, unmet: unmet as Record<PreparationItem, number> };
}
