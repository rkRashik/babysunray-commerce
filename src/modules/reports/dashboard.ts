import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type { Db } from "@/db/database";
import { deliveryZones, orders, quarantineItems, returns } from "@/db/schema";
import { type Permission, roleHasPermission } from "../auth/permissions";
import { assertPermission, type Principal } from "../auth/principal";
import { ORDER_QUEUES, type OrderQueue, queueCondition } from "../orders/queries";
import { DELIVERY_ZONES, type DeliveryZone } from "../orders/rules";
import { type DateRange, lastDays, previousRange, rangeInstants } from "./dates";
import { type Bucket, exactInteger, getOutstanding, type Outstanding } from "./summary";
import { type DailyActivity, getDailyActivity } from "./trend";

// The dashboard (requirement OF-2): what the signed-in role may see, from the database as it is now. No targets, KPIs or derived
// "sales": a placed order is not a sale, and money counts once it is recorded as received. Each part is read only for a role
// that holds its permission, so nothing is fetched to be hidden later. Orders, money and stock come from one read-only
// REPEATABLE READ transaction: every figure describes the same moment (`generatedAt`, the database clock).

const PREVIEW = 5;
const STOCK_PREVIEW = 8;
const LATEST = 7;
export type QueueOrder = { id: string; number: number; createdAt: Date; verificationExpiresAt: Date; totalPaisa: number; paymentMethod: typeof orders.$inferSelect.paymentMethod; refundDuePaisa: number };
export type LatestOrder = Pick<typeof orders.$inferSelect, "id" | "number" | "createdAt" | "source" | "orderStatus" | "fulfilmentStatus" | "paymentStatus" | "totalPaisa">;
export type ReturnRow = { orderId: string; number: number; at: Date };
export type ReturnQueue = { count: number; oldest: ReturnRow[] };

export type Work = {
  /** Only the queues the role may see; a queue that is absent was not read. */
  queues: Partial<Record<OrderQueue, { count: number; oldest: QueueOrder[] }>>;
  returns: { toReceive?: ReturnQueue; toDecide?: ReturnQueue; toRefund?: ReturnQueue; toComplete?: ReturnQueue; toInspect?: ReturnQueue & { units: number } };
  latest: LatestOrder[];
  unconfiguredZones: DeliveryZone[];
};

export type PeriodMoney = {
  range: DateRange;
  orders: Bucket;
  /** Of the orders placed in the range, as they are now. */
  awaitingVerification: number;
  cancelled: number;
  collected: Bucket;
  settled: Bucket;
  deducted: Bucket;
  advanceReceived: Bucket;
  advanceReversed: Bucket;
  returnRefunds: Bucket;
  advanceRefunds: Bucket;
  /** Money in the business's hands: COD settled by couriers plus verified advance payments less verifications undone. */
  receivedPaisa: number;
  refundsPaisa: number;
};
export type Money = {
  period: PeriodMoney;
  previous: PeriodMoney;
  daily: DailyActivity[];
  chart: DateRange;
  /** As of now, whatever the period. */
  outstanding: Outstanding;
  /** Confirmed and not dispatched: what is still to be paid on them (totals less money already received). */
  expectedBeforeDispatch: Bucket;
};

export type StockRow = { variantId: string; sku: string; productId: string; published: boolean; nameEn: string | null; nameBn: string | null; size: string | null; colour: string | null; onHand: number; reserved: number; available: number };
export type StockState = "none" | "low" | "never";
export type Stock = {
  low: number;
  /** Active sizes of products that are not archived. */
  totals: { activeSizes: number; availableSizes: number; onHand: number; reserved: number; available: number };
  /** Stocked before and none available now; 1 to `low` available; no stock movement ever. No size is in two. */
  states: Record<StockState, { count: number; published: number; items: StockRow[] }>;
  bySize: { size: string | null; onHand: number; reserved: number; available: number }[];
};

export type Dashboard = { generatedAt: Date; work: Work | null; money: Money | null; stock: Stock | null };

const can = (principal: Principal, ...any: Permission[]) => any.some((p) => roleHasPermission(principal.role, p));

/** Who may see each order queue: order work for order roles; money queues only for roles that see or handle money. */
const QUEUE_PERMISSIONS: Partial<Record<OrderQueue, Permission[]>> = {
  payment_to_verify: ["payments:verify"],
  refund_due: ["payments:verify", "payments:record"],
  awaiting_collection: ["payments:record", "reports:read"],
  unsettled: ["payments:record", "reports:read"],
};
export const visibleQueues = (principal: Principal): OrderQueue[] =>
  can(principal, "orders:read") ? (Object.keys(ORDER_QUEUES) as OrderQueue[]).filter((q) => can(principal, ...(QUEUE_PERMISSIONS[q] ?? ["orders:read"]))) : [];

const SNAPSHOT = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

/**
 * The parts of the dashboard this role may see, less those its page does not show (`parts`). `days` is the period (1, 7 or 30 Dhaka calendar days up to today); `low` the
 * number the low-stock list goes up to (a view only). A bounded number of statements whatever the volume of data.
 */
export async function readDashboard(db: Db, principal: Principal, options: { days: number; low: number; today?: string; parts?: { stock?: boolean } }): Promise<Dashboard> {
  // Any signed-in role has a dashboard; what it holds is decided part by part.
  const range = lastDays(options.days, options.today);
  return db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ now: string }>(sql`select now() as now`);
    return {
      generatedAt: new Date(rows[0].now),
      work: can(principal, "orders:read") ? await readWork(tx, principal) : null,
      money: can(principal, "reports:read") ? await readMoney(tx, principal, range, lastDays(Math.max(7, options.days), options.today)) : null,
      stock: can(principal, "stock:read") && options.parts?.stock !== false ? await readStock(tx, principal, options.low) : null,
    };
  }, SNAPSHOT);
}

/** Runs one or more bounded selects as a single UNION ALL statement: one round trip whatever their number. */
// The selects all have the same columns; the casts only bridge drizzle's set-operator generics.
async function together<T>(selects: Promise<T[]>[]): Promise<T[]> {
  if (selects.length === 0) return [];
  if (selects.length === 1) return selects[0];
  const [a, b, ...rest] = selects;
  return unionAll(a as never, b as never, ...(rest as never[])) as unknown as Promise<T[]>;
}

async function readWork(tx: Db, principal: Principal): Promise<Work> {
  assertPermission(principal, "orders:read");
  const names = visibleQueues(principal);
  const part = {
    toReceive: can(principal, "orders:write") ? sql`${returns.status} = 'requested'` : null,
    toDecide: can(principal, "returns:decide") ? sql`${returns.status} = 'received'` : null,
    toRefund: can(principal, "payments:record") ? sql`${returns.status} = 'approved' and ${returns.kind} = 'return'` : null,
    toComplete: can(principal, "orders:write") ? sql`${returns.status} = 'approved' and ${returns.kind} = 'exchange'` : null,
  };
  const returnParts = (Object.keys(part) as (keyof typeof part)[]).filter((k) => part[k] !== null);
  const inspects = can(principal, "stock:receive");
  const settings = can(principal, "settings:write");
  const counted = await tx.execute<Record<string, string | null>>(
    sql`select ${sql.join(
      [
        ...names.map((q) => sql`count(*) filter (where ${queueCondition(q)}) as ${sql.identifier(q)}`),
        ...returnParts.map((k) => sql`(select count(*) from ${returns} where ${part[k]!}) as ${sql.identifier(k)}`),
        ...(inspects
          ? [
              sql`(select count(*) from ${quarantineItems} where ${quarantineItems.status} = 'awaiting_inspection') as inspect_lines`,
              sql`(select coalesce(sum(${quarantineItems.quantity}), 0) from ${quarantineItems} where ${quarantineItems.status} = 'awaiting_inspection') as inspect_units`,
            ]
          : []),
        ...(settings ? [sql`(select string_agg(${deliveryZones.code}, ',') from ${deliveryZones} where ${deliveryZones.active}) as active_zones`] : []),
      ],
      sql`, `,
    )} from ${orders}`,
  );
  const row = counted.rows[0];
  const count = (key: string) => exactInteger(row[key] ?? 0);
  const previews = await together(
    names
      .filter((q) => count(q) > 0)
      .map((q) =>
        tx
          .select({
            queue: sql<OrderQueue>`${q}::text`.as("queue"),
            id: orders.id,
            number: orders.number,
            createdAt: orders.createdAt,
            verificationExpiresAt: orders.verificationExpiresAt,
            totalPaisa: orders.totalPaisa,
            paymentMethod: orders.paymentMethod,
            // The same rule as rules.ts, refundableAdvance.
            refundDuePaisa: sql<number>`least(${orders.advanceReceivedPaisa} - ${orders.advanceRefundedPaisa}, ${orders.codCollectedPaisa} + ${orders.advanceReceivedPaisa} - ${orders.refundedPaisa} - ${orders.advanceRefundedPaisa})`.mapWith(Number).as("refund_due"),
          })
          .from(orders)
          .where(queueCondition(q))
          .orderBy(asc(orders.createdAt), asc(orders.id))
          .limit(PREVIEW),
      ),
  );
  const returned = await together<{ part: string; orderId: string; number: number; at: Date }>([
    ...returnParts
      .filter((k) => count(k) > 0)
      .map((k) =>
        tx
          .select({ part: sql<string>`${k}::text`.as("part"), orderId: returns.orderId, number: orders.number, at: returns.createdAt })
          .from(returns)
          .innerJoin(orders, eq(orders.id, returns.orderId))
          .where(part[k]!)
          .orderBy(asc(returns.createdAt), asc(returns.id))
          .limit(PREVIEW),
      ),
    ...(inspects && count("inspect_lines") > 0
      ? [
          tx
            .select({ part: sql<string>`'toInspect'::text`.as("part"), orderId: quarantineItems.orderId, number: orders.number, at: quarantineItems.receivedAt })
            .from(quarantineItems)
            .innerJoin(orders, eq(orders.id, quarantineItems.orderId))
            .where(eq(quarantineItems.status, "awaiting_inspection"))
            .orderBy(asc(quarantineItems.receivedAt), asc(quarantineItems.id))
            .limit(PREVIEW),
        ]
      : []),
  ]);
  const queueOf = (k: string): ReturnQueue => ({ count: count(k), oldest: returned.filter((r) => r.part === k).map(({ orderId, number, at }) => ({ orderId, number, at })) });
  // No customer name, phone or address: the list and the order pages have them.
  const latest = await tx
    .select({ id: orders.id, number: orders.number, createdAt: orders.createdAt, source: orders.source, orderStatus: orders.orderStatus, fulfilmentStatus: orders.fulfilmentStatus, paymentStatus: orders.paymentStatus, totalPaisa: orders.totalPaisa })
    .from(orders)
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(LATEST);
  const active = new Set((row.active_zones ?? "").split(",").filter(Boolean));
  return {
    queues: Object.fromEntries(
      names.map((q) => [q, { count: count(q), oldest: previews.filter((p) => p.queue === q).map(({ id, number, createdAt, verificationExpiresAt, totalPaisa, paymentMethod, refundDuePaisa }) => ({ id, number, createdAt, verificationExpiresAt, totalPaisa, paymentMethod, refundDuePaisa: q === "refund_due" ? refundDuePaisa : 0 })) }]),
    ),
    returns: {
      ...Object.fromEntries(returnParts.map((k) => [k, queueOf(k)])),
      ...(inspects ? { toInspect: { count: count("inspect_lines"), units: count("inspect_units"), oldest: queueOf("toInspect").oldest } } : {}),
    },
    latest,
    unconfiguredZones: settings ? DELIVERY_ZONES.filter((z) => !active.has(z)) : [],
  };
}

async function readMoney(tx: Db, principal: Principal, range: DateRange, chart: DateRange): Promise<Money> {
  assertPermission(principal, "reports:read");
  const previous = previousRange(range);
  const placed = (label: string, r: DateRange) => {
    const { start, end } = rangeInstants(r);
    return sql`select ${label}::text as period, 'orders'::text as kind, count(*) as count, coalesce(sum(total_paisa), 0) as amount,
        count(*) filter (where order_status in ('pending_verification', 'verification_expired')) as waiting, count(*) filter (where order_status = 'cancelled') as cancelled
      from orders where created_at >= ${start} and created_at < ${end}`;
  };
  const entries = (label: string, r: DateRange) =>
    sql`select ${label}::text, kind::text, count(*), coalesce(sum(amount_paisa), 0), 0, 0 from payment_entries where occurred_on between ${r.from}::date and ${r.to}::date group by kind`;
  const { rows } = await tx.execute<{ period: string; kind: string; count: string; amount: string; waiting: string; cancelled: string }>(sql`
    ${placed("now", range)} union all ${entries("now", range)} union all ${placed("previous", previous)} union all ${entries("previous", previous)}
    union all
    select 'expected'::text, 'expected'::text, count(*), coalesce(sum(total_paisa - cod_collected_paisa - advance_received_paisa), 0), 0, 0
      from orders where order_status = 'confirmed' and fulfilment_status in ('unfulfilled', 'packed') and cod_collected_paisa + advance_received_paisa < total_paisa`);
  const bucket = (period: string, kind: string): Bucket => {
    const r = rows.find((x) => x.period === period && x.kind === kind);
    return { count: exactInteger(r?.count ?? 0), amountPaisa: exactInteger(r?.amount ?? 0) };
  };
  const periodOf = (period: string, r: DateRange): PeriodMoney => {
    const placedRow = rows.find((x) => x.period === period && x.kind === "orders");
    const settled = bucket(period, "settled");
    const advanceReceived = bucket(period, "advance_received");
    const advanceReversed = bucket(period, "advance_reversed");
    const returnRefunds = bucket(period, "refunded");
    const advanceRefunds = bucket(period, "advance_refunded");
    return {
      range: r,
      orders: bucket(period, "orders"),
      awaitingVerification: exactInteger(placedRow?.waiting ?? 0),
      cancelled: exactInteger(placedRow?.cancelled ?? 0),
      collected: bucket(period, "collected"),
      settled,
      deducted: bucket(period, "deducted"),
      advanceReceived,
      advanceReversed,
      returnRefunds,
      advanceRefunds,
      receivedPaisa: settled.amountPaisa + advanceReceived.amountPaisa - advanceReversed.amountPaisa,
      refundsPaisa: returnRefunds.amountPaisa + advanceRefunds.amountPaisa,
    };
  };
  return {
    period: periodOf("now", range),
    previous: periodOf("previous", previous),
    daily: await getDailyActivity(tx, chart),
    chart,
    outstanding: await getOutstanding(tx),
    expectedBeforeDispatch: bucket("expected", "expected"),
  };
}

async function readStock(tx: Db, principal: Principal, low: number): Promise<Stock> {
  assertPermission(principal, "stock:read");
  // Active variants of products that are not archived. A size is never stocked when the ledger has no row for it at all.
  const sizes = sql`select v.id, v.sku, v.size, v.colour, p.id as product_id, p.status = 'published' as published, p.name_en, p.name_bn, b.on_hand, b.reserved, b.on_hand - b.reserved as available,
      case when not exists (select 1 from stock_movements m where m.variant_id = v.id) then 'never' when b.on_hand - b.reserved <= 0 then 'none' when b.on_hand - b.reserved <= ${low} then 'low' end as state
    from variants v join products p on p.id = v.product_id join inventory_balances b on b.variant_id = v.id
   where v.status = 'active' and p.status <> 'archived'`;
  const { rows } = await tx.execute<Record<string, string | number | boolean | null>>(sql`
    with s as (${sizes}) select * from (
      select s.*, row_number() over (partition by state order by published desc, available, sku) as place, count(*) over (partition by state) as total, count(*) filter (where published) over (partition by state) as total_published
        from s where state is not null) ranked where place <= ${STOCK_PREVIEW} order by state, place`);
  const { rows: bySize } = await tx.execute<{ size: string | null; sizes: string; with_stock: string; on_hand: string; reserved: string; available: string }>(sql`
    with s as (${sizes}) select size, count(*) as sizes, count(*) filter (where available > 0) as with_stock, sum(on_hand) as on_hand, sum(reserved) as reserved, sum(available) as available from s group by size order by sum(on_hand) desc, size`);
  const total = (key: "sizes" | "with_stock" | "on_hand" | "reserved" | "available") => bySize.reduce((n, r) => n + exactInteger(r[key]), 0);
  const state = (name: StockState) => {
    const of = rows.filter((r) => r.state === name);
    return {
      count: exactInteger(of[0]?.total ?? 0),
      published: exactInteger(of[0]?.total_published ?? 0),
      items: of.map((r) => ({
        variantId: r.id as string,
        sku: r.sku as string,
        productId: r.product_id as string,
        published: r.published as boolean,
        nameEn: r.name_en as string | null,
        nameBn: r.name_bn as string | null,
        size: r.size as string | null,
        colour: r.colour as string | null,
        onHand: exactInteger(r.on_hand),
        reserved: exactInteger(r.reserved),
        available: exactInteger(r.available),
      })),
    };
  };
  return {
    low,
    totals: { activeSizes: total("sizes"), availableSizes: total("with_stock"), onHand: total("on_hand"), reserved: total("reserved"), available: total("available") },
    states: { none: state("none"), low: state("low"), never: state("never") },
    bySize: bySize.map((r) => ({ size: r.size, onHand: exactInteger(r.on_hand), reserved: exactInteger(r.reserved), available: exactInteger(r.available) })),
  };
}

export type Movement = { id: number; sku: string; nameEn: string | null; nameBn: string | null; size: string | null; colour: string | null; type: "receipt" | "adjustment" | "dispatch" | "return_restock"; quantityDelta: number; createdAt: Date };

/** The latest ledger rows, newest first (one query). */
export async function recentMovements(db: Db, principal: Principal, limit = 8): Promise<Movement[]> {
  assertPermission(principal, "stock:read");
  const { rows } = await db.execute<Record<string, string | null>>(sql`
    select m.id, v.sku, p.name_en, p.name_bn, v.size, v.colour, m.movement_type, m.quantity_delta, m.created_at
      from (select * from stock_movements order by id desc limit ${limit}) m join variants v on v.id = m.variant_id join products p on p.id = v.product_id order by m.id desc`);
  return rows.map((r) => ({
    id: exactInteger(r.id),
    sku: r.sku!,
    nameEn: r.name_en,
    nameBn: r.name_bn,
    size: r.size,
    colour: r.colour,
    type: r.movement_type as Movement["type"],
    quantityDelta: exactInteger(r.quantity_delta),
    createdAt: new Date(r.created_at!),
  }));
}
