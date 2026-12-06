import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../../src/db/database";
import { PERMISSIONS, type Role, roleHasPermission, ROLES } from "../../src/modules/auth/permissions";
import { getPrincipal, type Principal } from "../../src/modules/auth/principal";
import { DomainError } from "../../src/modules/domain-error";
import { createExport } from "../../src/modules/exports/service";
import { receiveStock } from "../../src/modules/inventory/service";
import { duplicateReferences, readOrder, readOrders, readQueueCounts, visibleQueues } from "../../src/modules/orders/access";
import { refundAdvanceOnce, rejectReferenceOnce, reverseAdvanceOnce, verifyAdvanceOnce } from "../../src/modules/orders/advance";
import { cancelOrderOnce, confirmOrderOnce, deliverOrderOnce, dispatchOrderOnce, packOrderOnce, recordPaymentOnce, recordRtoChargeOnce, setDeliveryZoneOnce, submitOrderOnce } from "../../src/modules/orders/operations";
import { getOrderDetail, ORDER_QUEUES, type OrderQueue } from "../../src/modules/orders/queries";
import { dhakaToday } from "../../src/modules/orders/rules";
import { referenceFor } from "../../src/modules/orders/tracking";
import { readDashboard } from "../../src/modules/reports/dashboard";
import { getCodReconciliation, getPeriodReport } from "../../src/modules/reports/summary";
import { clearAuthState, createTestAuth, createTestUser, createVerifiedOwner, headersWith, signIn } from "../support/auth";
import { createTestVariant, TEST_ACTOR } from "../support/fixtures";
import { createTestDb } from "../support/test-database";

// Who may read money (ADR-0014), against PostgreSQL: the Owner reads all of it; the Store Manager and Orders Staff read orders
// and what is still due on them, and nothing about settlements, verified payments, refunds or costs, whatever the order's
// state; the other roles read no order. Refused, never hidden. Fictional data only.

const PASSWORD = "fictional finance long password";
let db: Db;
let pool: Pool;
let owner: Principal;
const who = {} as Record<Role, Principal>;
const key = () => randomUUID();
const today = dhakaToday();

/** Amounts no other figure in these orders equals, so finding one in an answer means that money leaked. */
const AMOUNT = { collected: 31_337, settled: 20_011, deducted: 1_013, advance: 47_017, advanceRefund: 11_003, rto: 9_091 };
const REFERENCE = "FINSECRET77";
const MONEY_FIELDS = /"(cod|advance|refund|rto|settled|collected|deducted|received|held|outstanding|payments|finance|unsettled|money|costs)[A-Za-z]*Paisa"|"payments":|"advancePayments":|"byPaymentStatus"|"outstanding"/i;

let paidCod: string;
let prepaid: string;
let cancelled: string;

beforeAll(async () => {
  ({ db, pool } = await createTestDb(6));
  const auth = createTestAuth(db);
  await clearAuthState(pool);
  ({ principal: owner } = await createVerifiedOwner(auth, db, pool, "finance-owner@example.test"));
  who.owner = owner;
  for (const role of ROLES.filter((r) => r !== "owner")) {
    await pool.query("delete from auth_rate_limits");
    const email = `finance-${role}-${randomUUID().slice(0, 8)}@example.test`;
    await createTestUser(pool, { email, password: PASSWORD, role });
    who[role] = (await getPrincipal(auth, db, headersWith((await signIn(auth, email, PASSWORD)).cookie)))!;
  }
  const { rows } = await pool.query<{ version: number }>("select version from delivery_zones where code = 'dhaka_city'");
  await setDeliveryZoneOnce(db, owner, key(), { code: "dhaka_city", chargePaisa: 6_000, active: true, expectedVersion: rows[0]?.version ?? null });

  // A COD order with every courier amount; a prepaid one part verified with a reference still waiting; a cancelled one part refunded.
  paidCod = await submitted();
  for (const op of [confirmOrderOnce, packOrderOnce, dispatchOrderOnce, deliverOrderOnce]) await step(op, paidCod);
  for (const kind of ["collected", "settled", "deducted"] as const) await recordPaymentOnce(db, owner, key(), { orderId: paidCod, expectedVersion: await v(paidCod), kind, amountPaisa: AMOUNT[kind], occurredOn: today, reference: REFERENCE });
  prepaid = await submitted("bkash");
  await verify(prepaid);
  await referenceFor(db, prepaid, "WAITING0001");
  cancelled = await submitted("bkash");
  await verify(cancelled);
  await cancelOrderOnce(db, owner, key(), { orderId: cancelled, expectedVersion: await v(cancelled) });
  await refundAdvanceOnce(db, owner, key(), { orderId: cancelled, expectedVersion: await v(cancelled), amountPaisa: AMOUNT.advanceRefund, method: "bkash", occurredOn: today, reference: REFERENCE });
});
afterAll(async () => {
  await pool?.end();
});

const v = async (id: string) => (await getOrderDetail(db, id)).version;
const step = async (op: typeof confirmOrderOnce, id: string) => op(db, owner, key(), { orderId: id, expectedVersion: await v(id) });
const verify = async (id: string) =>
  verifyAdvanceOnce(db, owner, key(), { orderId: id, expectedVersion: await v(id), advancePaymentId: null, method: "bkash", reference: `${REFERENCE}${randomUUID().slice(0, 6)}`, amountPaisa: AMOUNT.advance, receivedOn: today });
async function submitted(method: "cod" | "bkash" = "cod") {
  const { variant } = await createTestVariant(db, `fin${randomUUID().slice(0, 6)}`);
  await receiveStock(db, { sku: variant.sku, quantity: 1, actor: TEST_ACTOR });
  const { id } = (
    await submitOrderOnce(db, owner, key(), { source: "whatsapp", customerName: "Finance Tester", customerPhone: "01711000066", deliveryAddress: "House 5, Fictional Road", deliveryZone: "dhaka_city", items: [{ sku: variant.sku, quantity: 1 }] })
  ).value;
  if (method !== "cod") await pool.query("update orders set payment_method = $2 where id = $1", [id, method]);
  return id;
}
const code = async (promise: Promise<unknown>) => promise.then(() => "allowed", (e: unknown) => (e instanceof DomainError ? e.code : String(e)));
const STAFF = ["manager", "orders"] as const;
const NO_ORDERS = ["catalogue", "inventory"] as const;
const MONEY_QUEUES: OrderQueue[] = ["unsettled", "refund_due", "closed_unpaid", "payment_to_verify"];
const text = (value: unknown) => JSON.stringify(value, (_k, x) => (x instanceof Set ? [...x] : x));
const expectNoMoney = (value: unknown, what: string) => {
  const body = text(value);
  expect(body, what).not.toMatch(MONEY_FIELDS);
  expect(body, what).not.toContain(REFERENCE);
  for (const [name, amount] of Object.entries(AMOUNT)) expect(body, `${what}: ${name}`).not.toMatch(new RegExp(`[^0-9]${amount}[^0-9]`));
};

describe("the permission", () => {
  it("finance:read is the Owner's alone, and every other role keeps exactly what it had", () => {
    const held = (role: Role) => PERMISSIONS.filter((p) => roleHasPermission(role, p));
    expect(held("owner")).toEqual([...PERMISSIONS]);
    expect(Object.fromEntries(ROLES.filter((r) => r !== "owner").map((r) => [r, [...held(r)].sort()]))).toEqual({
      manager: ["catalog:read", "catalog:review", "catalog:write", "orders:read", "orders:write", "reports:read", "stock:adjust", "stock:count", "stock:read", "stock:receive", "storefront:preview"],
      orders: ["catalog:read", "orders:read", "orders:write", "stock:read"],
      catalogue: ["catalog:read", "catalog:write", "stock:read", "storefront:preview"],
      inventory: ["catalog:read", "stock:count", "stock:read", "stock:receive"],
    });
  });
});

describe("one order", () => {
  it("the Owner reads all of its money", async () => {
    const cod = await readOrder(db, owner, paidCod);
    expect(cod.finance).toMatchObject({ codCollectedPaisa: AMOUNT.collected, codSettledPaisa: AMOUNT.settled, codDeductedPaisa: AMOUNT.deducted, unsettledPaisa: AMOUNT.collected - AMOUNT.settled - AMOUNT.deducted });
    expect(cod.finance!.payments.map((p) => p.kind)).toEqual(["collected", "settled", "deducted"]);
    expect((await readOrder(db, owner, prepaid)).finance!.advancePayments).toHaveLength(2);
    expect((await readOrder(db, owner, cancelled)).finance).toMatchObject({ advanceRefundedPaisa: AMOUNT.advanceRefund, refundDuePaisa: AMOUNT.advance - AMOUNT.advanceRefund });
  });

  it("staff read the order, its customer and what is due, and no other money, whatever its state", async () => {
    for (const role of STAFF) {
      for (const id of [paidCod, prepaid, cancelled]) {
        const order = await readOrder(db, who[role], id);
        const full = await getOrderDetail(db, id);
        expectNoMoney(order, `${role} ${full.orderStatus}`);
        expect(order).toMatchObject({ customerName: "Finance Tester", totalPaisa: full.totalPaisa, amountDuePaisa: full.orderStatus === "cancelled" ? 0 : full.totalPaisa - full.codCollectedPaisa - full.advanceReceivedPaisa, finance: null });
        // A cancelled order owes nothing now, whatever was not paid (Gate 3 correction); the reason is said, not inferred.
        expect(order.dueStatus).toBe(full.orderStatus === "cancelled" ? "cancelled" : "due");
        for (const e of ["cod_settled", "cod_deducted", "advance_verified", "advance_refunded"]) expect(order.events.map((x) => x.event), e).not.toContain(e);
        for (const a of ["record_collection", "record_settlement", "record_advance", "reverse_advance", "refund_advance"] as const) expect(order.allowed.has(a), a).toBe(false);
      }
      const cod = await readOrder(db, who[role], paidCod);
      expect(cod).toMatchObject({ paymentStatus: "partially_collected", toCollectPaisa: 91_000 - AMOUNT.collected });
      // What order work needs about an advance: how far it is verified, that a reference waits, and that cancelling is the Owner's.
      expect(await readOrder(db, who[role], prepaid)).toMatchObject({ advance: "part", holdsAdvance: true, referenceWaiting: true });
      expect(await duplicateReferences(db, who[role], prepaid)).toEqual(new Set());
    }
    for (const role of NO_ORDERS) expect(await code(readOrder(db, who[role], paidCod)), role).toBe("FORBIDDEN");
    expect(await code(readOrder(db, { userId: randomUUID(), role: "owner" } as Principal, paidCod))).toBe("UNAUTHENTICATED");
  });
});

describe("order lists", () => {
  it("queues about money are refused, uncounted and out of \"needs attention\"; the working queues are not", async () => {
    for (const role of STAFF) {
      for (const queue of Object.keys(ORDER_QUEUES) as OrderQueue[]) {
        const money = MONEY_QUEUES.includes(queue);
        expect(await code(readOrders(db, who[role], { limit: 100, queue })), `${role} ${queue}`).toBe(money ? "FORBIDDEN" : "allowed");
        expect(visibleQueues(who[role]).includes(queue), `${role} ${queue}`).toBe(!money);
      }
      const counts = await readQueueCounts(db, who[role]);
      for (const queue of MONEY_QUEUES) expect(Object.keys(counts.queues), queue).not.toContain(queue);
      const attention = await readOrders(db, who[role], { limit: 100, attention: true });
      expect(attention.items.map((i) => i.order.id)).not.toContain(cancelled);
      expect(attention.items.map((i) => i.order.id)).not.toContain(prepaid);
      if (!attention.hasMore) expect(counts.attention).toBe(attention.items.length);
      const all = await readOrders(db, who[role], { limit: 100 });
      expect(all.items.map((i) => i.order.id)).toEqual(expect.arrayContaining([paidCod, prepaid, cancelled]));
      expectNoMoney(all.items.map((i) => ({ ...i.order, advanceRefundDue: undefined })), role);
      expect(all.items.every((i) => i.order.advanceRefundDue === null)).toBe(true);
      // Deliveries to chase: which orders and how much is due on each, as order work needs.
      expect((await readOrders(db, who[role], { limit: 100, queue: "awaiting_collection" })).items.find((i) => i.order.id === paidCod)?.order.toCollectPaisa).toBe(91_000 - AMOUNT.collected);
    }
    for (const role of NO_ORDERS) {
      expect(await code(readOrders(db, who[role], { limit: 10 })), role).toBe("FORBIDDEN");
      expect(await code(readQueueCounts(db, who[role])), role).toBe("FORBIDDEN");
      expect(visibleQueues(who[role])).toEqual([]);
    }
    const owned = await readOrders(db, owner, { limit: 100, attention: true });
    if (!owned.hasMore) expect(owned.items.map((i) => i.order.id)).toEqual(expect.arrayContaining([cancelled, prepaid]));
    expect((await readOrders(db, owner, { limit: 100, queue: "refund_due" })).items.map((i) => i.order.id)).toContain(cancelled);
    expect(Object.keys((await readQueueCounts(db, owner)).queues).sort()).toEqual(Object.keys(ORDER_QUEUES).sort());
  });
});

describe("reports, dashboard and exports", () => {
  const range = { from: today, to: today };
  it("the Store Manager gets orders, fulfilment and stock; the money is not read; the reconciliation is refused", async () => {
    const manager = await getPeriodReport(db, who.manager, range);
    expect(manager.finance).toBeNull();
    expectNoMoney(manager, "manager report");
    const owned = await getPeriodReport(db, owner, range);
    expect(manager.received).toEqual(owned.received);
    expect(manager.stock).toEqual(owned.stock);
    expect(manager.received.total.amountPaisa).toBeGreaterThan(0);
    expect(owned.finance!.money.settled.amountPaisa).toBeGreaterThanOrEqual(AMOUNT.settled);
    expect(await code(getCodReconciliation(db, who.manager))).toBe("FORBIDDEN");
    for (const role of ["orders", ...NO_ORDERS] as const) {
      expect(await code(getPeriodReport(db, who[role], range)), role).toBe("FORBIDDEN");
      expect(await code(getCodReconciliation(db, who[role])), role).toBe("FORBIDDEN");
    }
    expect((await getCodReconciliation(db, owner)).rows.map((r) => r.id)).toContain(paidCod);
  });

  it("dashboards: the same order figures for the Owner and the Manager, money for the Owner only", async () => {
    const owned = await readDashboard(db, owner, { days: 7, low: 3 });
    const managed = await readDashboard(db, who.manager, { days: 7, low: 3 });
    expect(managed.activity).toEqual(owned.activity);
    expect(managed.activity!.period.orders.count).toBeGreaterThan(0);
    expect(owned.money!.period.settled.amountPaisa).toBeGreaterThanOrEqual(AMOUNT.settled);
    for (const role of [...STAFF, ...NO_ORDERS]) {
      const d = await readDashboard(db, who[role], { days: 7, low: 3 });
      expect(d.money, role).toBeNull();
      // Each queue row carries a refund figure field that is zero everywhere but in the Owner's refund queue.
      expect(text(d).replaceAll('"refundDuePaisa":0', ""), role).not.toMatch(MONEY_FIELDS);
    }
  });

  it("no staff role exports anything or touches money, by the operation itself", async () => {
    for (const role of [...STAFF, ...NO_ORDERS]) {
      const p = who[role];
      for (const dataset of ["orders", "payments", "returns", "stock_levels"]) expect(await code(createExport(db, p, { dataset, format: "csv", filters: {} })), `${role} ${dataset}`).toBe("FORBIDDEN");
      const ref = { orderId: paidCod, expectedVersion: await v(paidCod) };
      const advance = { orderId: prepaid, expectedVersion: await v(prepaid) };
      const id = (await getOrderDetail(db, prepaid)).advancePayments[0].id;
      const tries: [string, () => Promise<unknown>][] = [
        ["collect", () => recordPaymentOnce(db, p, key(), { ...ref, kind: "collected", amountPaisa: 1, occurredOn: today })],
        ["settle", () => recordPaymentOnce(db, p, key(), { ...ref, kind: "settled", amountPaisa: 1, occurredOn: today })],
        ["rto", () => recordRtoChargeOnce(db, p, key(), { ...ref, chargePaisa: AMOUNT.rto })],
        ["verify", () => verifyAdvanceOnce(db, p, key(), { ...advance, advancePaymentId: null, method: "bkash", reference: "STAFFTRY01", amountPaisa: 1, receivedOn: today })],
        ["reject", () => rejectReferenceOnce(db, p, key(), { ...advance, advancePaymentId: id, note: "x" })],
        ["reverse", () => reverseAdvanceOnce(db, p, key(), { ...advance, advancePaymentId: id, note: "x" })],
        ["refund", async () => refundAdvanceOnce(db, p, key(), { orderId: cancelled, expectedVersion: await v(cancelled), amountPaisa: 1, method: "bkash", occurredOn: today, reference: null })],
      ];
      for (const [what, attempt] of tries) expect(await code(attempt()), `${role} ${what}`).toBe("FORBIDDEN");
    }
    expect((await getOrderDetail(db, paidCod)).payments).toHaveLength(3);
  });
});
