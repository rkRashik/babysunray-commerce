import "server-only";
import type { Db } from "@/db/database";
import { type Permission, roleHasPermission } from "../auth/permissions";
import { assertPermission, type Principal } from "../auth/principal";
import { referencesOnOtherOrders } from "./advance";
import { getOrderDetail, listOrders, ORDER_QUEUES, type OrderDetail, type OrderListOptions, type OrderQueue, orderQueueCounts } from "./queries";
import { advanceRefundDue, allowedActions, amountDue, type OrderAction, owedNow, refundableAdvance, returnedInFull } from "./rules";

// What a signed-in role may read of orders (ADR-0014): the one way for Admin pages, Server Actions and /api/v1. Order work
// (orders:read) gets the order and what is still due on it; the money behind that (what was collected, settled, deducted,
// refunded and verified, payment records, references, costs) is a separate part, read for finance:read and null for anyone
// else. It is never sent and hidden.

const FINANCE: Permission = "finance:read";
export const seesFinance = (principal: Principal) => roleHasPermission(principal.role, FINANCE);

/** Queues that say what happened to money; every other queue is order work. */
const QUEUE_PERMISSION: Partial<Record<OrderQueue, Permission>> = { unsettled: FINANCE, closed_unpaid: FINANCE, refund_due: FINANCE, payment_to_verify: "payments:verify" };
export const queuePermission = (queue: OrderQueue): Permission => QUEUE_PERMISSION[queue] ?? "orders:read";
export const visibleQueues = (principal: Principal): OrderQueue[] =>
  roleHasPermission(principal.role, "orders:read") ? (Object.keys(ORDER_QUEUES) as OrderQueue[]).filter((q) => roleHasPermission(principal.role, queuePermission(q))) : [];

type Money = "codCollectedPaisa" | "codSettledPaisa" | "codDeductedPaisa" | "refundedPaisa" | "advanceReceivedPaisa" | "advanceRefundedPaisa" | "rtoChargePaisa";
const MONEY = ["codCollectedPaisa", "codSettledPaisa", "codDeductedPaisa", "refundedPaisa", "advanceReceivedPaisa", "advanceRefundedPaisa", "rtoChargePaisa"] as const satisfies readonly Money[];
/** Fails to compile when a money column is added to orders and not listed above. */
type Unlisted = Exclude<Extract<keyof OrderDetail, `${string}Paisa`>, Money | "subtotalPaisa" | "deliveryChargePaisa" | "totalPaisa">;
const everyMoneyColumnIsListed: [Unlisted] extends [never] ? true : never = true;
void everyMoneyColumnIsListed;

/** Order history about money itself; order work keeps the rest, the customer's request and the collection included. */
const FINANCE_EVENTS = new Set(["cod_settled", "cod_deducted", "refund_recorded", "rto_charge_recorded", "advance_reference_submitted", "advance_verified", "advance_reference_rejected", "advance_reversed", "advance_refunded"]);
const MONEY_ACTIONS = new Set<OrderAction>(["record_rto_charge", "record_collection", "record_settlement", "record_deduction", "record_advance", "reverse_advance", "refund_advance"]);

type Row = Pick<OrderDetail, Money | "totalPaisa" | "orderStatus" | "fulfilmentStatus" | "paymentStatus" | "paymentMethod">;
export type PaymentState = OrderDetail["paymentStatus"] | "paid";

/** What order work needs to know about an order's payment: what is owed now and why, and nothing about how or where the money moved. */
function payment(o: Row, finance: boolean, everyItemReturned: boolean) {
  return {
    /** "paid" instead of collected or settled for anyone without finance:read. */
    paymentStatus: (finance || (o.paymentStatus !== "collected" && o.paymentStatus !== "settled") ? o.paymentStatus : "paid") as PaymentState,
    /** Owed now: 0 for a cancelled order or a parcel that came back undelivered (rules.ts, owedNow); `dueStatus` says why. */
    ...owedNow(o, everyItemReturned),
    /** Due now from the courier: nothing before dispatch, on a parcel coming back or on a cancelled order. */
    toCollectPaisa: (o.orderStatus === "confirmed" || o.orderStatus === "closed") && (o.fulfilmentStatus === "dispatched" || o.fulfilmentStatus === "delivered") ? amountDue(o) : 0,
    advance: o.paymentMethod === "cod" ? null : o.advanceReceivedPaisa >= o.totalPaisa ? ("full" as const) : o.advanceReceivedPaisa > 0 ? ("part" as const) : ("none" as const),
    /** Cancelling it makes a refund due, so it needs payments:verify. */
    holdsAdvance: o.advanceReceivedPaisa - o.advanceRefundedPaisa > 0,
  };
}

const money = (o: Pick<OrderDetail, Money>) => Object.fromEntries(MONEY.map((k) => [k, o[k]])) as Pick<OrderDetail, Money>;

export type OrderRow = Pick<OrderDetail, "id" | "number" | "source" | "orderStatus" | "fulfilmentStatus" | "returnStatus" | "paymentMethod" | "customerName" | "customerPhone" | "deliveryZone" | "totalPaisa" | "verificationExpiresAt" | "version" | "createdAt" | "updatedAt"> &
  ReturnType<typeof payment> & { openRequest: boolean; /** Null without finance:read. */ advanceRefundDue: boolean | null };

/** A page of orders as this role may see them. A queue or filter about money is refused without its permission. */
export async function readOrders(db: Db, principal: Principal, options: Omit<OrderListOptions, "attentionMoney">) {
  assertPermission(principal, "orders:read");
  if (options.queue) assertPermission(principal, queuePermission(options.queue));
  const finance = seesFinance(principal);
  const page = await listOrders(db, { ...options, attentionMoney: finance });
  return {
    hasMore: page.hasMore,
    items: page.items.map((o) => ({
      key: o.key,
      order: {
        id: o.id,
        number: o.number,
        source: o.source,
        orderStatus: o.orderStatus,
        fulfilmentStatus: o.fulfilmentStatus,
        returnStatus: o.returnStatus,
        paymentMethod: o.paymentMethod,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        deliveryZone: o.deliveryZone,
        totalPaisa: o.totalPaisa,
        verificationExpiresAt: o.verificationExpiresAt,
        version: o.version,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        openRequest: o.openRequest,
        ...payment(o, finance, o.returnedInFull),
        advanceRefundDue: finance ? advanceRefundDue(o) : null,
      } satisfies OrderRow,
    })),
  };
}

/** The counts of the queues this role may see; "needs attention" counts money reasons only with finance:read. */
export async function readQueueCounts(db: Db, principal: Principal): Promise<{ attention: number; queues: Partial<Record<OrderQueue, number>> }> {
  assertPermission(principal, "orders:read");
  return orderQueueCounts(db, visibleQueues(principal), seesFinance(principal));
}

/** One order as this role may see it: `finance` holds its money, or is null without finance:read. */
export function orderView(principal: Principal, order: OrderDetail) {
  assertPermission(principal, "orders:read");
  const finance = seesFinance(principal);
  const { payments, advancePayments, returns, events, paymentStatus, ...rest } = order;
  void paymentStatus;
  const shown = Object.fromEntries(Object.entries(rest).filter(([k]) => !(MONEY as readonly string[]).includes(k))) as Omit<typeof rest, Money>;
  const allowed = allowedActions(
    {
      ...order,
      openCancellationRequest: order.cancellationRequests.some((r) => r.status === "open"),
      openReturn: returns.some((r) => r.status === "requested" || r.status === "received" || r.status === "approved"),
      awaitingInspection: order.quarantine.some((q) => q.status === "awaiting_inspection"),
    },
    new Date(),
  );
  const held = order.codCollectedPaisa + order.advanceReceivedPaisa - order.refundedPaisa - order.advanceRefundedPaisa;
  return {
    ...shown,
    ...payment(order, finance, returnedInFull(order.items, returns)),
    /** A customer's transaction ID waits for whoever may verify it; the ID itself is in `finance`. */
    referenceWaiting: advancePayments.some((a) => a.status === "submitted"),
    /** An approved return with nothing received is completed without a refund. */
    nothingReceived: held === 0,
    // Whether a return shipping cost was entered, so whoever entered it can see that it was; the amount is in `finance`.
    returns: returns.map(({ returnShippingCostPaisa, ...r }) => ({ ...r, costRecorded: returnShippingCostPaisa !== null })),
    // Without each event's detail, which may hold amounts.
    events: events.filter((e) => finance || !FINANCE_EVENTS.has(e.event)).map(({ id, event, actorType, actorRef, actorUserId, createdAt }) => ({ id, event, actorType, actorRef, actorUserId, createdAt })),
    allowed: finance ? allowed : new Set([...allowed].filter((a) => !MONEY_ACTIONS.has(a))),
    finance: finance
      ? {
          ...money(order),
          payments,
          advancePayments,
          returnShippingCosts: Object.fromEntries(returns.map((r) => [r.id, r.returnShippingCostPaisa])),
          /** Money received from the customer (COD collected plus verified advance) not yet refunded. */
          heldPaisa: held,
          unsettledPaisa: order.codCollectedPaisa - order.codSettledPaisa - order.codDeductedPaisa,
          refundDuePaisa: advanceRefundDue(order) ? refundableAdvance(order) : 0,
        }
      : null,
  };
}
export type OrderView = ReturnType<typeof orderView>;

export async function readOrder(db: Db, principal: Principal, orderId: string): Promise<OrderView> {
  assertPermission(principal, "orders:read");
  return orderView(principal, await getOrderDetail(db, orderId));
}

/** "method:reference" of this order's open references that also appear on another order; nothing without finance:read. */
export async function duplicateReferences(db: Db, principal: Principal, orderId: string): Promise<Set<string>> {
  return seesFinance(principal) ? referencesOnOtherOrders(db, orderId) : new Set();
}
