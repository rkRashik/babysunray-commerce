import "server-only";
import { and, asc, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/database";
import {
  advancePayments,
  cancellationRequests,
  orderEvents,
  orderItems,
  orders,
  orderTrackingTokens,
  paymentEntries,
  quarantineItems,
  returnItems,
  returns,
  stockReservations,
} from "@/db/schema";
import { validateId } from "../catalogue/rules";
import { DomainError, invalidInput } from "../domain-error";
import { optionalRangeInstants } from "../reports/dates";
import type { Order } from "./internal";
import { normalizeBdPhone, type OrderStatus, parseOrderNumber } from "./rules";

// Read models for the Owner (Admin and API). The guest view is in tracking.ts and shows far less.

export type OrderItem = typeof orderItems.$inferSelect;
export type OrderDetail = Order & {
  items: OrderItem[];
  reservations: (typeof stockReservations.$inferSelect)[];
  events: (typeof orderEvents.$inferSelect)[];
  cancellationRequests: (typeof cancellationRequests.$inferSelect)[];
  returns: ((typeof returns.$inferSelect) & { items: (typeof returnItems.$inferSelect)[] })[];
  quarantine: (typeof quarantineItems.$inferSelect)[];
  payments: (typeof paymentEntries.$inferSelect)[];
  /** Manual advance payment references and their verification (migration 0025), oldest first. */
  advancePayments: (typeof advancePayments.$inferSelect)[];
  trackingLink: { createdAt: Date } | null;
};

/**
 * One order with everything that belongs to it, read from one snapshot: a read-only REPEATABLE READ
 * transaction (a savepoint when `db` is already a transaction), with the queries run one after another, never
 * concurrently on one connection (node-postgres queues them today and pg@9 will refuse it). So the version,
 * the child rows and the totals always describe the same moment. The whole record, money included, and not
 * permission-checked: pages and the API read through access.ts.
 */
export async function getOrderDetail(db: Db, orderId: string): Promise<OrderDetail> {
  const id = validateId(orderId, "orderId");
  return db.transaction(
    async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, id));
      if (!order) throw new DomainError("ORDER_NOT_FOUND", "Order not found.");
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, id)).orderBy(asc(orderItems.sku));
      const reservations = await tx.select().from(stockReservations).where(eq(stockReservations.orderId, id)).orderBy(asc(stockReservations.createdAt));
      const events = await tx.select().from(orderEvents).where(eq(orderEvents.orderId, id)).orderBy(asc(orderEvents.id));
      const requests = await tx.select().from(cancellationRequests).where(eq(cancellationRequests.orderId, id)).orderBy(asc(cancellationRequests.createdAt));
      const rets = await tx.select().from(returns).where(eq(returns.orderId, id)).orderBy(asc(returns.createdAt));
      const lines = rets.length ? await tx.select().from(returnItems).where(inArray(returnItems.returnId, rets.map((r) => r.id))) : [];
      const quarantine = await tx.select().from(quarantineItems).where(eq(quarantineItems.orderId, id)).orderBy(asc(quarantineItems.receivedAt));
      const payments = await tx.select().from(paymentEntries).where(eq(paymentEntries.orderId, id)).orderBy(asc(paymentEntries.id));
      const advance = await tx.select().from(advancePayments).where(eq(advancePayments.orderId, id)).orderBy(asc(advancePayments.createdAt));
      const [link] = await tx
        .select({ createdAt: orderTrackingTokens.createdAt })
        .from(orderTrackingTokens)
        .where(and(eq(orderTrackingTokens.orderId, id), sql`${orderTrackingTokens.revokedAt} is null`));
      return {
        ...order,
        items,
        reservations,
        events,
        cancellationRequests: requests,
        returns: rets.map((r) => ({ ...r, items: lines.filter((l) => l.returnId === r.id) })),
        quarantine,
        payments,
        advancePayments: advance,
        trackingLink: link ?? null,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/**
 * Work queues for the Owner (dashboard and order list). One definition, so a dashboard count and the list it
 * links to always agree. Each is a condition on the order row, evaluated with the database clock.
 */
export const ORDER_QUEUES = {
  pending: "Waiting for verification (within 24 hours)",
  overdue: "Past the 24-hour verification window",
  to_pack: "Confirmed, to pack",
  to_dispatch: "Packed, to dispatch",
  in_transit: "Dispatched, awaiting delivery",
  cancellation_requests: "Cancellation request to review",
  returning: "Returning to sender (RTO), not received yet",
  awaiting_collection: "Dispatched or delivered, COD not fully collected",
  closed_unpaid: "Closed with money still to collect",
  unsettled: "Collected by the courier, not fully settled to you",
  payment_to_verify: "Advance payment reference to verify",
  refund_due: "Cancelled or returned, with advance money to refund",
} as const;
export type OrderQueue = keyof typeof ORDER_QUEUES;
export const isOrderQueue = (value: unknown): value is OrderQueue => typeof value === "string" && Object.hasOwn(ORDER_QUEUES, value);

// The amounts of rules.ts in SQL, one definition for queues, reports and the dashboard. None is cut off at zero: the database
// checks keep them from being negative, and an amount that broke them must show.
/**
 * The order total less money received (rules.ts, amountDue). Owed only while the order is going ahead or was delivered: the
 * queues and reports that sum it select those orders; a cancelled order or a parcel that came back undelivered owes nothing.
 */
export const amountDuePaisa = sql`(${orders.totalPaisa} - ${orders.codCollectedPaisa} - ${orders.advanceReceivedPaisa})`;
/** COD collected that the courier has neither settled nor been recorded as keeping. */
export const heldByCourierPaisa = sql`(${orders.codCollectedPaisa} - ${orders.codSettledPaisa} - ${orders.codDeductedPaisa})`;
/** Verified advance money not yet paid back (rules.ts, refundableAdvance). */
export const refundableAdvancePaisa = sql`least(${orders.advanceReceivedPaisa} - ${orders.advanceRefundedPaisa}, ${orders.codCollectedPaisa} + ${orders.advanceReceivedPaisa} - ${orders.refundedPaisa} - ${orders.advanceRefundedPaisa})`;

const openRequest = sql`exists (select 1 from ${cancellationRequests} where ${cancellationRequests.orderId} = ${orders.id} and ${cancellationRequests.status} = 'open')`;
// Cancelled, or returned to the shop undelivered, while holding verified advance money not paid back (rules.ts, advanceRefundDue).
const refundDue = sql`((${orders.orderStatus} = 'cancelled' or (${orders.orderStatus} = 'confirmed' and ${orders.fulfilmentStatus} = 'rto_received'))
  and ${refundableAdvancePaisa} > 0)`;
const closedUnpaid = sql`(${orders.orderStatus} = 'closed' and ${orders.fulfilmentStatus} = 'delivered' and ${amountDuePaisa} > 0)`;
/**
 * Every unit of every item came back through completed returns (rules.ts, returnedInFull). A delivered order like this with
 * nothing received is a financial exception with no rule yet: it stays to collect, and is shown as such, never written off.
 */
export const returnedInFull = sql`(exists (select 1 from "returns" r where r.order_id = ${orders.id} and r.kind = 'return' and r.status = 'completed')
  and not exists (select 1 from "order_items" i where i.order_id = ${orders.id} and i.quantity > (select coalesce(sum(ri.quantity), 0) from "return_items" ri
    join "returns" r2 on r2.id = ri.return_id where ri.order_item_id = i.id and r2.kind = 'return' and r2.status = 'completed')))`;
/** Delivered, every item returned, nothing (or not all) received: an unresolved exception, apart from ordinary COD to collect. */
export const returnedUnpaid = sql`(${orders.orderStatus} in ('confirmed', 'closed') and ${orders.fulfilmentStatus} = 'delivered' and ${amountDuePaisa} > 0 and ${returnedInFull})`;
const referenceToVerify = sql`exists (select 1 from ${advancePayments} where ${advancePayments.orderId} = ${orders.id} and ${advancePayments.status} = 'submitted')`;

export function queueCondition(queue: OrderQueue): SQL {
  const confirmed = sql`${orders.orderStatus} = 'confirmed'`;
  switch (queue) {
    case "pending":
      return sql`(${orders.orderStatus} = 'pending_verification' and ${orders.verificationExpiresAt} > now())`;
    case "overdue":
      return sql`(${orders.orderStatus} = 'verification_expired' or (${orders.orderStatus} = 'pending_verification' and ${orders.verificationExpiresAt} <= now()))`;
    case "to_pack":
      return sql`(${confirmed} and ${orders.fulfilmentStatus} = 'unfulfilled')`;
    case "to_dispatch":
      return sql`(${confirmed} and ${orders.fulfilmentStatus} = 'packed')`;
    case "in_transit":
      return sql`(${confirmed} and ${orders.fulfilmentStatus} = 'dispatched')`;
    case "cancellation_requests":
      return openRequest;
    case "returning":
      return sql`(${confirmed} and ${orders.fulfilmentStatus} = 'rto')`;
    case "awaiting_collection":
      // A closed order keeps its debt: closing does not collect money (rules.ts refuses it now; older orders may hold one).
      return sql`(${orders.orderStatus} in ('confirmed', 'closed') and ${orders.fulfilmentStatus} in ('dispatched', 'delivered') and ${amountDuePaisa} > 0)`;
    case "closed_unpaid":
      return closedUnpaid;
    case "unsettled":
      return sql`(${heldByCourierPaisa} > 0)`;
    case "payment_to_verify":
      return referenceToVerify;
    case "refund_due":
      return refundDue;
  }
}

/**
 * Needs someone now: past its verification deadline, expired or with an open cancellation request; with `money` also a payment
 * reference to verify, advance money to refund, or an order closed with money still to collect.
 */
const attentionCondition = (money: boolean) => sql`(${orders.orderStatus} = 'verification_expired'
  or (${orders.orderStatus} = 'pending_verification' and ${orders.verificationExpiresAt} <= now())
  or ${openRequest}${money ? sql` or ${referenceToVerify} or ${refundDue} or ${closedUnpaid} or ${returnedUnpaid}` : sql``})`;

/**
 * How many orders each work queue (and "needs attention") holds now: one statement, one pass over the orders, using
 * the same conditions as the list a chip opens, so a count and its list always agree. Not permission-checked: pages and the
 * API read through access.ts.
 */
export async function orderQueueCounts<Q extends OrderQueue = OrderQueue>(db: Db, names = Object.keys(ORDER_QUEUES) as Q[], money = true): Promise<{ attention: number; queues: Record<Q, number> }> {
  const { rows } = await db.execute<Record<string, string>>(
    sql`select count(*) filter (where ${attentionCondition(money)}) as attention, ${sql.join(
      names.map((q) => sql`count(*) filter (where ${queueCondition(q)}) as ${sql.identifier(q)}`),
      sql`, `,
    )} from ${orders}`,
  );
  const row = rows[0];
  return { attention: Number(row.attention), queues: Object.fromEntries(names.map((q) => [q, Number(row[q])])) as Record<Q, number> };
}

export type OrderKey = { createdAt: string; id: string };
const createdAtKey = sql<string>`to_char(${orders.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** What a free-text order search is: an order number, a Bangladesh mobile number, or part of a customer's name. */
export type OrderSearch = { kind: "number"; number: number } | { kind: "phone"; phone: string } | { kind: "name"; name: string };
export const MIN_NAME_SEARCH = 2;
export const MAX_ORDER_SEARCH = 100;

/**
 * Reads a search box: a Bangladesh mobile number in any common form (+880, 880, 0, spaces, hyphens, Bangla digits) is a
 * phone search on the normalized number; "ORD-000042", "#42" or a short number is an order number; anything else of 2 to
 * 100 characters is part of a name. Null for an empty or unusable term.
 */
export function classifyOrderSearch(raw: unknown): OrderSearch | null {
  if (typeof raw !== "string") return null;
  const term = raw.normalize("NFC").trim();
  if (term === "" || term.length > MAX_ORDER_SEARCH || /[\u0000-\u001f\u007f]/.test(term)) return null;
  try {
    return { kind: "phone", phone: normalizeBdPhone(term) };
  } catch {
    // not a phone number
  }
  // Order numbers are short; a long run of digits is neither an order number nor a name. Bare digits starting 01 are an
  // incomplete mobile number (only whole numbers are searched), not an order number.
  if (/^(ORD-?|#)?\s*[0-9]{1,9}$/i.test(term) && !/^01[0-9]{2,}$/.test(term)) {
    const number = parseOrderNumber(term.replace(/\s/g, ""));
    if (number !== null) return { kind: "number", number };
  }
  if (/^[0-9+\s-]+$/.test(term)) return null;
  return term.length >= MIN_NAME_SEARCH ? { kind: "name", name: term } : null;
}

const escapeLike = (term: string) => `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export type OrderListOptions = { limit: number; status?: OrderStatus; attention?: boolean; /** False: "needs attention" without its money reasons. */ attentionMoney?: boolean; queue?: OrderQueue; number?: string; search?: OrderSearch; after?: OrderKey; /** Placed on these Dhaka calendar days (YYYY-MM-DD, inclusive); either may be left out. */ placedFrom?: string; placedTo?: string };

/**
 * Orders newest first, in keyset pages. Filters: commercial status, "needs attention" (pending past its
 * deadline, expired, or with an open cancellation request), a work queue, the order number, the Dhaka days it was placed on, and a search (number, exact
 * normalized phone, or part of the customer's name). Each page is bounded (at most 100 rows) and ordered by the
 * (created_at, id) index; the caller keeps contact details out of URLs. Not permission-checked: pages and the API read
 * through access.ts.
 */
export async function listOrders(
  db: Db,
  options: OrderListOptions,
): Promise<{ items: (Order & { key: OrderKey; openRequest: boolean; returnedInFull: boolean })[]; hasMore: boolean }> {
  const { limit, status, attention, queue, after } = options;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw invalidInput("limit", "must be 1 to 100");
  let number: number | undefined;
  if (options.number !== undefined && options.number.trim() !== "") {
    const parsed = parseOrderNumber(options.number);
    if (parsed === null) throw invalidInput("number", "must be an order number such as ORD-000042");
    number = parsed;
  }
  const search = options.search;
  const placed = optionalRangeInstants(options.placedFrom, options.placedTo);
  const rows = await db
    .select({ order: orders, key: createdAtKey, openRequest: sql<boolean>`${openRequest}`, returnedInFull: sql<boolean>`${returnedInFull}` })
    .from(orders)
    .where(
      and(
        status ? eq(orders.orderStatus, status) : undefined,
        number !== undefined ? eq(orders.number, number) : undefined,
        search?.kind === "number" ? eq(orders.number, search.number) : undefined,
        search?.kind === "phone" ? eq(orders.customerPhone, search.phone) : undefined,
        search?.kind === "name" ? sql`normalize(${orders.customerName}, NFC) ilike ${escapeLike(search.name)}` : undefined,
        queue ? queueCondition(queue) : undefined,
        attention ? attentionCondition(options.attentionMoney !== false) : undefined,
        placed.start ? sql`${orders.createdAt} >= ${placed.start.toISOString()}::timestamptz` : undefined,
        placed.end ? sql`${orders.createdAt} < ${placed.end.toISOString()}::timestamptz` : undefined,
        after ? sql`(${orders.createdAt}, ${orders.id}) < (${after.createdAt}::timestamptz, ${validateId(after.id, "cursor")}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit + 1);
  return {
    items: rows.slice(0, limit).map((r) => ({ ...r.order, key: { createdAt: r.key, id: r.order.id }, openRequest: r.openRequest, returnedInFull: r.returnedInFull })),
    hasMore: rows.length > limit,
  };
}
