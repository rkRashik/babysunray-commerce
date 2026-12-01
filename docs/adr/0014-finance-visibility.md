# ADR-0014: Who sees detailed money figures

**Status:** Draft — Founder Review
**Date:** 2026-12-01
**Deciders:** Founder
**Related:** [ADR-0013](0013-staff-access-and-manual-payments.md) (roles and permissions), [Launch decisions](../product/storefront-launch-decisions.md) (P2, P9), [Requirements](../product/requirements.md) (OF-2, OF-3, OF-8)

**In short:** A proposal to separate operational reporting (orders, fulfilment, stock) from detailed money reporting (COD settlement, advance payments, refunds), which would become Owner-only. **Nothing here is built.** It would change the founder's decision P2 of 22 Nov 2026 ("aggregate reports yes"), so it needs the founder's authorisation first.

## What each role can read today

Checked on the server in every case; links and direct addresses behave the same.

| Where | Permission | Owner | Store Manager | Orders Staff | Other staff |
|---|---|---|---|---|---|
| Dashboard: money received, refunds, chart, expected and held amounts, advance refunds owed | `reports:read` | Yes | **Yes** | No | No |
| Dashboard queues "COD to collect", "Not settled" | `payments:record` or `reports:read` | Yes | **Yes** | No | No |
| Dashboard queues "Payments to verify", "Refunds to pay" | `payments:verify`, `payments:record` | Yes | No | No | No |
| `/admin/reports`: order, stock and cost figures, **COD money, advances, refunds, per-order reconciliation** | `reports:read` | Yes | **Yes** | No | No |
| `/admin/print/cod` (the printed reconciliation) | `reports:read` | Yes | **Yes** | No | No |
| Order list: payment chips and counts, and `/admin/orders?queue=…` for every queue, "Refunds due" and "Not settled" included | `orders:read` | Yes | **Yes** | **Yes** | No |
| One order: COD card, advance payment references, payment records; quick view | `orders:read` | Yes | **Yes** | **Yes** | No |
| `GET /api/v1/orders` and `/{id}`: COD, advance and refund totals, payment records | `orders:read` | Yes | **Yes** | **Yes** | No |
| Packing and shipping document of one order: the amount to collect | `orders:read` | Yes | Yes | Yes | No |
| Exports, every dataset, page and direct download | `exports:create` | Yes | No | No | No |
| Recording collection, settlement, deductions, RTO charges, refunds; courier statement checks (API) | `payments:record` | Yes | No | No | No |
| Verifying, rejecting and undoing advance payments; cancelling an order that holds verified money | `payments:verify` | Yes | No | No | No |
| Deciding returns | `returns:decide` | Yes | No | No | No |

So writing money and exporting are already Owner-only. The open point is **reading**: the Store Manager reads every aggregate and per-order money figure, and `orders:read` reads the money of a single order.

## Proposal

One new permission, `finance:read`, held by the Owner only. `reports:read` stays and keeps its operational part, so the Store Manager loses no operational reporting.

| Part | With `reports:read` alone | Also needs `finance:read` |
|---|---|---|
| Dashboard | Orders placed (count and order value), orders per day, work queues, stock, catalogue | Money received, refunds, money per day, expected and held amounts, refunds owed, "Records agree" |
| Reports, Orders tab | Counts and order value by source, order status and fulfilment status | By payment status |
| Reports, COD tab and reconciliation | Not shown and not read | All of it |
| Reports, Inventory & costs tab | Stock movements | RTO charges, return shipping costs |
| `/admin/print/cod` | Refused | All of it (asks for `finance:read` instead of `reports:read`) |
| Queues "Not settled", "Refunds due", "Payments to verify" (list, counts, dashboard) | Refused and not counted | `finance:read` (or the permission that handles them) |
| Queue "COD to collect" | **Founder's choice, see below** | |

### How it would be enforced

- The data read decides, never the page. `readDashboard` reads `getOutstanding` and payment entries only for `finance:read`; the order counts per day come from a separate read that holds no money. `getPeriodReport` is split into an operational and a financial read, each with its own `assertPermission`, as is `getCodReconciliation`. Today these two take no principal and rely on the page's check.
- `orderQueueCounts` and `listOrders` take the principal, so a money queue asked for directly (`/admin/orders?queue=unsettled`) is refused, not only left without a chip.
- Nothing changes in payment accounting, idempotency, audit or stock code. No migration: permissions are code, roles stay as they are.
- Tests: every role against every page, queue, printed page and API route, by direct address; the text sent to a Store Manager holds no settlement, advance or refund figure; every operational figure still there.

### Left as it is

`orders:write` work needs what one order still owes: the amount on the parcel, whether an advance is verified (dispatch depends on it), and whether an order holds money before it is cancelled. The proposal therefore does **not** remove the single order's amount due and payment state from `orders:read`. Hiding that order's payment records, references, settlement and deduction figures (page, quick view and the API) is an optional further step: it changes the `/api/v1` contract, which would need its own version note.

## Questions for the founder

| # | Question | Recommended |
|---|---|---|
| 1 | Replace P2: may the Store Manager no longer see aggregate money figures (settlement, advances, refunds, reconciliation)? | Yes, with `finance:read` for the Owner only |
| 2 | Should the Store Manager still see order **value** (what orders are worth, not money received)? | Yes: it is order volume, and each order shows its total anyway |
| 3 | Should the Store Manager and Orders Staff keep the "COD to collect" list (which deliveries have no collection recorded)? | Yes as a list of orders to chase; no total |
| 4 | Should RTO and return shipping costs stay with the Store Manager? | No, with the other money |
| 5 | In a single order, hide settlement, deductions and payment records from staff (the optional further step)? | Not now |

Until these are answered the roles stay exactly as decided on 22 Nov 2026.

## Consequences if accepted

- `src/modules/auth/permissions.ts`, the report and dashboard reads, the Reports and print pages, order queues, and the Staff & access page's wording ("See the dashboard and reports") change together, with their tests.
- The Store Manager's dashboard, whose design the founder approved, loses its money parts and keeps the rest.
- Without it, a Store Manager account that is misused exposes the shop's whole cash position, read only.
