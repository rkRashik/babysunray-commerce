import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { type Browser, expect, type Page } from "@playwright/test";
import { clearSignInLimits, E2E_OWNER, ensureZones, testDatabase } from "./support";

// Thirty days of fictional shop history for the dashboard, written straight into babysunray_test. Every order's running totals
// equal its payment entries, every reservation is in the balance and every on-hand figure equals the ledger, as the services
// would have left them. Names and phones are fictional (01711 0000xx).

type Db = Awaited<ReturnType<typeof testDatabase>>;
type Entry = { kind: "collected" | "settled" | "deducted" | "refunded" | "advance_received" | "advance_reversed" | "advance_refunded"; amount: number; daysAgo: number };
type Plan = {
  daysAgo: number;
  sku: string;
  quantity?: number;
  status: "pending_verification" | "confirmed" | "cancelled";
  fulfilment?: "unfulfilled" | "packed" | "dispatched" | "delivered" | "rto" | "rto_received";
  method?: "cod" | "bkash";
  overdue?: boolean;
  /** Money recorded for it, given the order total. */
  money?: (total: number) => Entry[];
  source?: "website" | "messenger" | "whatsapp";
};

const DAY = "86400 seconds";

export async function insertOrder(db: Db, owner: string, p: Plan): Promise<{ id: string; total: number; itemId: string; variantId: string }> {
  const quantity = p.quantity ?? 1;
  const { rows } = await db.query<{ id: string; price: string; en: string }>("select v.id, v.price_paisa as price, p.name_en as en from variants v join products p on p.id = v.product_id where v.sku = $1", [p.sku]);
  const v = rows[0];
  const subtotal = Number(v.price) * quantity;
  const total = subtotal + 6_000;
  const entries = p.money?.(total) ?? [];
  const sum = (kind: Entry["kind"]) => entries.filter((e) => e.kind === kind).reduce((n, e) => n + e.amount, 0);
  const advance = sum("advance_received") - sum("advance_reversed");
  const collected = sum("collected");
  const settled = sum("settled");
  const deducted = sum("deducted");
  const payment = collected + advance === 0 ? "unpaid" : collected + advance < total ? "partially_collected" : settled + deducted < collected ? "collected" : "settled";
  const fulfilment = p.fulfilment ?? "unfulfilled";
  const at = `now() - ${p.daysAgo} * interval '${DAY}' - interval '35 minutes'`;
  const order = await db.query<{ id: string }>(
    `insert into orders (source, customer_name, customer_phone, delivery_address, delivery_zone, subtotal_paisa, delivery_charge_paisa, total_paisa, order_status, fulfilment_status, payment_status, return_status,
       cod_collected_paisa, cod_settled_paisa, cod_deducted_paisa, refunded_paisa, payment_method, advance_received_paisa, advance_refunded_paisa, verification_expires_at, confirmed_at, delivered_at, closed_at, created_at, created_by_user_id)
     values ($1, 'Fictional Parent', '01711000042', 'House 4, Fictional Road, Dhaka', 'dhaka_city', $2, 6000, $3, $4, $5, $6, 'none', $7, $8, $9, $10, $11, $12, $13,
       ${p.overdue ? "now() - interval '3 hours'" : `${at} + interval '24 hours'`}, ${p.status === "confirmed" ? `${at} + interval '20 minutes'` : "null"}, ${fulfilment === "delivered" ? `${at} + interval '2 days'` : "null"}, ${p.status === "cancelled" ? `${at} + interval '1 hour'` : "null"}, ${at}, $14)
     returning id`,
    [p.source ?? "website", subtotal, total, p.status, fulfilment, payment, collected, settled, deducted, sum("refunded"), p.method ?? "cod", advance, sum("advance_refunded"), owner],
  );
  const id = order.rows[0].id;
  const item = await db.query<{ id: string }>(
    "insert into order_items (order_id, variant_id, sku, product_name_en, unit_price_paisa, quantity, line_total_paisa) values ($1, $2, $3, $4, $5, $6, $7) returning id",
    [id, v.id, p.sku, v.en, v.price, quantity, subtotal],
  );
  await db.query(`insert into order_events (order_id, event, actor_type, actor_ref, actor_user_id, created_at) values ($1, 'submitted', 'user', $2::text, $2::uuid, ${at})`, [id, owner]);
  const holds = (p.status === "confirmed" && (fulfilment === "unfulfilled" || fulfilment === "packed")) || (p.status === "pending_verification" && !p.overdue);
  if (holds) {
    await db.query("insert into stock_reservations (order_id, variant_id, quantity, status) values ($1, $2, $3, 'active')", [id, v.id, quantity]);
    await db.query("update inventory_balances set reserved = reserved + $2 where variant_id = $1", [v.id, quantity]);
  }
  if (p.status === "confirmed" && !holds) {
    // It left the shop: what went out had come in first, so on hand stays what the catalogue seed set.
    await db.query(`insert into stock_movements (variant_id, movement_type, quantity_delta, reason, actor_type, actor_ref, created_at) values ($1, 'receipt', $2, 'Fictional delivery', 'system', 'dashboard-seed', ${at})`, [v.id, quantity]);
    await db.query(`insert into stock_movements (variant_id, movement_type, quantity_delta, order_id, actor_type, actor_ref, created_at) values ($1, 'dispatch', $2, $3, 'system', 'dashboard-seed', ${at} + interval '1 hour')`, [v.id, -quantity, id]);
  }
  for (const e of entries) {
    const manual = e.kind === "refunded" || e.kind.startsWith("advance_");
    if (e.kind === "refunded") continue; // needs its return: added by the caller
    await db.query(
      `insert into payment_entries (order_id, kind, amount_paisa, occurred_on, method, reference, actor_user_id) values ($1, $2, $3, (now() at time zone 'Asia/Dhaka')::date - $4::int, $5, $6, $7)`,
      [id, e.kind, e.amount, e.daysAgo, manual ? "bkash" : null, manual ? `FIC${randomUUID().slice(0, 8).toUpperCase()}` : null, owner],
    );
  }
  return { id, total, itemId: item.rows[0].id, variantId: v.id };
}

/** About forty orders over the last thirty days in every state the dashboard shows, with their money. */
export async function seedCommerce(skus: string[]): Promise<void> {
  await ensureZones();
  const db = await testDatabase();
  try {
    const owner = (await db.query<{ id: string }>("select id from auth_users where email = $1", [E2E_OWNER.email])).rows[0].id;
    const sku = (n: number) => skus[[0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 15, 16, 17][n % 13]];
    // Delivered and settled (the courier kept a fee), from a month to a week ago.
    const pattern = [29, 28, 28, 26, 25, 24, 24, 23, 21, 20, 19, 19, 18, 17, 16, 15, 14, 14, 13, 12, 11, 10, 9, 8];
    for (const [i, daysAgo] of pattern.entries())
      await insertOrder(db, owner, {
        daysAgo,
        sku: sku(i),
        quantity: 1 + (i % 3 === 0 ? 1 : 0),
        status: "confirmed",
        fulfilment: "delivered",
        source: (["website", "messenger", "whatsapp"] as const)[i % 3],
        money: (t) => [
          { kind: "collected", amount: t, daysAgo: daysAgo - 3 },
          { kind: "settled", amount: t - 5_000, daysAgo: Math.max(0, daysAgo - 6) },
          { kind: "deducted", amount: 5_000, daysAgo: Math.max(0, daysAgo - 6) },
        ],
      });
    // Collected by the courier, not settled yet.
    for (const [i, daysAgo] of [7, 6, 6, 5].entries()) await insertOrder(db, owner, { daysAgo, sku: sku(i + 3), status: "confirmed", fulfilment: "delivered", money: (t) => [{ kind: "collected", amount: t, daysAgo: daysAgo - 3 }] });
    // With the courier, nothing collected.
    for (const [i, daysAgo] of [4, 3, 3].entries()) await insertOrder(db, owner, { daysAgo, sku: sku(i + 6), status: "confirmed", fulfilment: "dispatched", source: "messenger" });
    // Verified advance payments; one verification undone before it was confirmed, one after delivery; one cancelled with the money still to pay back; one paid back.
    await insertOrder(db, owner, { daysAgo: 12, sku: sku(2), status: "confirmed", fulfilment: "delivered", method: "bkash", money: (t) => [{ kind: "advance_received", amount: t, daysAgo: 12 }] });
    await insertOrder(db, owner, { daysAgo: 5, sku: sku(9), status: "confirmed", fulfilment: "delivered", method: "bkash", money: (t) => [{ kind: "advance_received", amount: t, daysAgo: 5 }] });
    await insertOrder(db, owner, { daysAgo: 2, sku: sku(5), status: "confirmed", fulfilment: "packed", method: "bkash", money: (t) => [{ kind: "advance_received", amount: t, daysAgo: 2 }] });
    await insertOrder(db, owner, { daysAgo: 4, sku: sku(1), status: "pending_verification", overdue: true, method: "bkash", money: () => [{ kind: "advance_received", amount: 45_000, daysAgo: 4 }, { kind: "advance_reversed", amount: 45_000, daysAgo: 3 }] });
    await insertOrder(db, owner, { daysAgo: 6, sku: sku(10), status: "confirmed", fulfilment: "delivered", method: "bkash", money: (t) => [{ kind: "advance_received", amount: t, daysAgo: 6 }, { kind: "advance_reversed", amount: 45_000, daysAgo: 4 }] });
    // Closed under the earlier rule with its COD never recorded, as an older record may be.
    const unpaid = await insertOrder(db, owner, { daysAgo: 20, sku: sku(11), status: "confirmed", fulfilment: "delivered" });
    await db.query("update orders set order_status = 'closed', closed_at = delivered_at + interval '8 days' where id = $1", [unpaid.id]);
    await insertOrder(db, owner, { daysAgo: 6, sku: sku(4), status: "cancelled", method: "bkash", money: (t) => [{ kind: "advance_received", amount: t, daysAgo: 6 }] });
    await insertOrder(db, owner, { daysAgo: 9, sku: sku(0), status: "cancelled", method: "bkash", money: (t) => [{ kind: "advance_received", amount: t, daysAgo: 9 }, { kind: "advance_refunded", amount: t, daysAgo: 7 }] });
    await insertOrder(db, owner, { daysAgo: 8, sku: sku(6), status: "cancelled" });
    // A payment reference waiting for the Owner's check, and a customer asking to cancel.
    const ref = await insertOrder(db, owner, { daysAgo: 0, sku: sku(8), status: "pending_verification", method: "bkash" });
    await db.query("insert into advance_payments (order_id, method, reference, source, status) values ($1, 'bkash', 'FICTIONAL01', 'customer', 'submitted')", [ref.id]);
    const asked = await insertOrder(db, owner, { daysAgo: 1, sku: sku(3), status: "confirmed" });
    await db.query("insert into cancellation_requests (order_id, status, reason) values ($1, 'open', 'Fictional reason')", [asked.id]);
    // To verify, overdue, to pack, to dispatch, coming back.
    for (const n of [0, 1]) await insertOrder(db, owner, { daysAgo: 0, sku: sku(n + 9), status: "pending_verification", source: n ? "messenger" : "website" });
    await insertOrder(db, owner, { daysAgo: 2, sku: sku(7), status: "pending_verification", overdue: true });
    for (const n of [0, 1, 2]) await insertOrder(db, owner, { daysAgo: n ? 1 : 0, sku: sku(n + 1), status: "confirmed", source: "whatsapp" });
    await insertOrder(db, owner, { daysAgo: 1, sku: sku(10), status: "confirmed", fulfilment: "packed" });
    await insertOrder(db, owner, { daysAgo: 7, sku: sku(11), status: "confirmed", fulfilment: "rto" });
    // Returned goods waiting for inspection; an approved return still to refund.
    const back = await insertOrder(db, owner, { daysAgo: 10, sku: sku(12), status: "confirmed", fulfilment: "rto_received" });
    await db.query("insert into quarantine_items (order_id, order_item_id, variant_id, source, quantity, status) values ($1, $2, $3, 'rto', 1, 'awaiting_inspection')", [back.id, back.itemId, back.variantId]);
    const owed = await insertOrder(db, owner, { daysAgo: 6, sku: sku(2), status: "confirmed", fulfilment: "delivered", money: (t) => [{ kind: "collected", amount: t, daysAgo: 4 }, { kind: "settled", amount: t, daysAgo: 2 }] });
    await db.query("insert into returns (order_id, kind, reason, shipping_paid_by, status, received_at, decided_at, created_by_user_id) values ($1, 'return', 'wrong_or_defective', 'business', 'approved', now() - interval '1 day', now() - interval '2 hours', $2)", [owed.id, owner]);
    await db.query("update orders set return_status = 'in_progress' where id = $1", [owed.id]);
    // A size sold out after being stocked; a size whose whole stock is held for orders.
    const gone = (await db.query<{ id: string }>("select id from variants where sku = $1", [skus[7]])).rows[0].id;
    await db.query("insert into stock_movements (variant_id, movement_type, quantity_delta, reason, actor_type, actor_ref) values ($1, 'receipt', 2, 'Fictional delivery', 'system', 'dashboard-seed'), ($1, 'adjustment', -2, 'Fictional damage', 'system', 'dashboard-seed')", [gone]);
    // Two of the complete products are in the shop.
    await db.query("update products set status = 'published' where name_en in ('Cloud Bodysuit', 'Rose Print Set')");
  } finally {
    await db.end();
  }
}

const PASSWORD = "fictional dashboard staff password";
/** A signed-in page of a staff role (a fictional account made for this run). */
export async function staffPage(browser: Browser, role: "manager" | "catalogue" | "inventory" | "orders", viewport = { width: 1440, height: 900 }): Promise<Page> {
  const email = `e2e-dash-${role}-${randomUUID().slice(0, 8)}@example.test`;
  const db = await testDatabase();
  try {
    const { id } = (await db.query<{ id: string }>("insert into auth_users (name, email, created_at, updated_at) values ($1, $2, now(), now()) returning id", [`Fictional ${role}`, email])).rows[0];
    await db.query("insert into auth_accounts (account_id, provider_id, user_id, password, created_at, updated_at) values ($1, 'credential', $2, $3, now(), now())", [id, id, await hashPassword(PASSWORD)]);
    await db.query("insert into user_access (user_id, role) values ($1, $2)", [id, role]);
  } finally {
    await db.end();
  }
  await clearSignInLimits();
  const page = await (await browser.newContext({ viewport, ignoreHTTPSErrors: true, locale: "en-GB", timezoneId: "Asia/Dhaka" })).newPage();
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  return page;
}
