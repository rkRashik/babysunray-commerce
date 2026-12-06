# ADR-0014: Who sees detailed money figures

**Status:** Draft — Founder Review
**Date:** 2026-12-01
**Deciders:** Founder
**Related:** [ADR-0013](0013-staff-access-and-manual-payments.md) (roles and permissions), [Launch decisions](../product/storefront-launch-decisions.md) (P2, P9), [Order policy](../product/order-policy-decisions.md), [API](../api/README.md) (1.8.0), [Requirements](../product/requirements.md) (OF-2, OF-3, OF-8)

**In short:** The founder authorised this policy on 1 Dec 2026 and it is built: a permission `finance:read`, the Owner's alone, for detailed money; the Store Manager keeps operational and aggregate business reports without it. It narrows P2 of 22 Nov 2026 (aggregate reports yes) and leaves every other permission as it was. It also records how money on a delivered order stays visible until it is resolved. The founder approves this document itself separately.

## Policy, as built

`reports:read` is orders (counts and order value), fulfilment and stock. `finance:read` is what was received, settled, kept, refunded, verified or is held, payment records and references, the COD reconciliation, RTO and return-shipping costs, and the lists of orders by them. No other permission moved between roles.

| | Owner | Store Manager | Orders Staff | Catalogue, Inventory Staff |
|---|---|---|---|---|
| `finance:read` | Yes | No | No | No |
| `reports:read`, `orders:read`, `orders:write` | Yes | Yes | Orders only | No |
| Recording, verifying, undoing, refunding money; return decisions; exports | Yes | No | No | No |

| Where | Owner | Store Manager | Orders Staff |
|---|---|---|---|
| Dashboard: orders placed, order value, orders per day, queues, stock | Yes | Yes | Order work only |
| Dashboard: money received, refunds, money per day, expected and held amounts, refunds owed, "Records agree" | Yes | No | No |
| Reports: orders by source, order and fulfilment status; stock movements | Yes | Yes | Refused |
| Reports: payment status, COD and advance money, RTO and return-shipping costs; the COD tab; the printed reconciliation | Yes | Refused or absent | Refused |
| Order queues: to verify, pack, dispatch, in transit, returning, cancellation requests, **COD to collect** | Yes | Yes | Yes |
| Order queues: **Not settled, Refunds due, Closed not collected, Payments to verify**; those reasons in "Needs attention" | Yes | Refused, not counted | Refused, not counted |
| One order: items, customer, total, **what is owed now and why** (`amountDuePaisa`, `dueStatus`: nothing for a cancelled or returned-undelivered order; see order-policy-decisions.md), how far an advance is verified, whether a reference waits | Yes | Yes | Yes |
| One order: collected, settled, deducted, refunded and verified amounts, payment records, references, RTO and return-shipping costs, the history of them | Yes | No | No |
| Payment status | As stored | "Paid" for collected and settled | "Paid" for collected and settled |
| Packing and shipping document: what is paid and what to collect | Yes | Yes | Yes |
| `/api/v1` orders | Everything | Without the money fields | Without the money fields |

Catalogue and Inventory Staff read no order anywhere.

## How it is enforced

- Orders reach a page, a Server Action or `/api/v1` only through `src/modules/orders/access.ts`. It checks the principal and builds what that role may see: `finance` is an object for `finance:read` and `null` otherwise. It is a projection, not a hidden element. A type check fails to compile if a money column is added to orders and not listed there.
- A queue about money is refused by its address and by `readOrders`; its chip and count are not produced. "Needs attention" leaves out money reasons without `finance:read`.
- `getPeriodReport`, `getCodReconciliation` and `readDashboard` take the principal. Without `finance:read` the payment entries and outstanding amounts are not queried.
- Every `/api/v1` answer that holds an order, writes included, is projected for the caller.
- A unit test fails if a page or the API imports one of the reads that check nothing.
- **Found and closed:** Orders Staff and the Store Manager could open "Refunds due" and "Not settled" by address and read every payment record of an order on its page, in the quick view and through `/api/v1`; a role with `stock:receive` and without `orders:read` (Inventory Staff) got the whole order, customer included, as the answer to `POST …/inspections/{id}`. That endpoint now also needs `orders:read`, checked before anything changes; Inventory Staff had no page for it.
- No migration, no change to payment accounting, idempotency, audit or stock.

## Delivered orders with money still to collect

Until now a delivered order could be closed with no collection recorded, and then left every "to collect" list, with no way to record the money later.

| Rule | Now |
|---|---|
| Closing a delivered order | Also needs the full amount: collected by the courier or verified in advance (`amountDue` is 0). A late courier settlement keeps an order open as before. Parcels returned to the shop close as before. |
| Where it shows | "To collect" (list, reconciliation rows, totals, dashboard) counts confirmed **and closed** orders that were dispatched or delivered and are not fully paid. |
| Orders closed before this rule | Unchanged in the database. They appear in those lists marked "closed", in the Owner's queue "Closed, not collected", in "Needs attention" and as their own line in the reconciliation. |
| Resolving one | The Owner records what really arrived: the courier's collection, or the late advance payment for an advance order; then its settlement or deduction. The order stays closed. Same operations, limits, idempotency keys, ledger rows and history as any payment. Nothing is recorded by itself. |

## Not decided

- **Money that will never arrive** (lost by a courier, or an unpaid order whose goods all came back as a return). No write-off exists, so such an order stays open, or stays an exception, until the founder decides a rule. Choosing one would need a ledger entry of its own kind.
- Whether Orders Staff and the Store Manager should keep the "COD to collect" list. It is kept, without totals: they chase deliveries with it.
- Return shipping cost: whoever receives returned goods (`orders:write`) may still enter it; only the Owner reads it back.

## Consequences

- The Store Manager's dashboard keeps its layout and loses the money figures and the "Expected, not received" panel; its chart shows orders placed.
- API 1.8.0: without `finance:read` the money fields are absent and `paymentStatus` says `collected` for a paid order. The Owner's answers only gained `amountDuePaisa` and `dueStatus` (what is owed now and why; corrected before release on 2 Dec 2026, docs/api/README.md).
