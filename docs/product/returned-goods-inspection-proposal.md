# Returned-goods inspection by Inventory Staff

Status: Draft — Founder Review. A proposal, not built; the permissions in force are unchanged (ADR-0013, ADR-0014).

Purpose: how Inventory Staff could record returned-goods inspections without reading orders, customers or money.

## Today

- A returned or refused parcel's pieces go into quarantine (`quarantine_items`, status `awaiting_inspection`). They are not on hand and cannot be sold. Passing an inspection (`restock`) adds them back to on hand once, through a `return_restock` ledger movement; failing (`reject`) keeps them out. Both are recorded with who and when, in the order's history (`inspection_restocked`, `inspection_rejected`) and on the quarantine row (`inspected_by_user_id`, `inspected_at`, `note`).
- The inspection is done from the order page. Inventory Staff hold `stock:receive` but not `orders:read`, so they cannot open the order and cannot inspect. Only the Owner and the Store Manager can. Inventory Staff see pieces awaiting inspection as a count per size on the Inventory page, without the order.
- The two ways in check differently: `POST /api/v1/orders/{id}/inspections/{item}` needs `stock:receive` and `orders:read` (it answers with the order); the order page's Server Action needs `stock:receive` only. Its answer contains no order data, and it needs the order and quarantine ids, which a stock-only role cannot see, so nothing is exposed today. They should still agree; aligning them is part of this proposal, not done here.

## Proposed workflow

An **inspection list** for whoever may receive stock: one row per quarantined piece awaiting inspection, with what is needed to judge the piece and nothing more.

| Shown | Not shown |
| --- | --- |
| Product name, size, colour, SKU, quantity | Customer name, phone, address, note |
| Why it came back: `return` or `rto`, and for a return its reason (size or preference, wrong or defective) | Order number and link (or a short reference that does not identify the customer) |
| When it was received | Any amount: price, totals, money received, refunds, return shipping cost, RTO charge |
| The return's own note only if it is about the goods (to decide) | The order's payment, fulfilment and history |

## Minimum permission

- A new permission `returns:inspect` (Owner, Store Manager, Inventory Staff), or `stock:receive` alone if the founder prefers not to add one. It allows reading the inspection list and recording an outcome, never reading the order.
- A new read in the inventory module (for example `readInspectionQueue(db, principal)`) that selects only the columns above, so the boundary is in the query and not in the page.
- The Server Action and the API route both check the same permission, and the API answers with the inspected piece, not the order.

## Implementable design (preferred separation, Gate 4)

| Step | Who | Permission | What changes |
| --- | --- | --- | --- |
| See the pieces waiting | Inventory Staff, Store Manager, Owner | `returns:inspect` (new) | Nothing: a read through the inventory module, columns above only |
| Record findings | Same | `returns:inspect` | The piece moves from `awaiting_inspection` to `findings_recorded`, with a finding (`resellable` or `not_resellable`), a note, who and when. No stock moves |
| Decide what happens to the stock | Store Manager or Owner | `stock:adjust` (existing) | `findings_recorded` to `restocked` (one `return_restock` movement, as today) or `rejected` |
| Decide the return and any refund | Owner | `returns:decide`, `payments:record` (existing) | Unchanged |

What it needs, and why it is not built: a new permission given to the Inventory role, a new state and three columns on `quarantine_items` (a reviewed migration), a new read and a second operation. Each changes the established access policy (ADR-0013, ADR-0014), so it waits for these founder decisions:

1. May Inventory Staff record inspection findings at all (a new permission for that role)?
2. Should putting pieces back on sale need a second person (the two-step version above), or may whoever inspects also restock (as the Owner and Store Manager do today)?
3. May the inspection list show a short order reference, or nothing that links a piece to an order?

## Audit and approval

- Recording stays as it is: one idempotent operation (`orders.inspect`), the version check on the order, who and when on the row and in the history, one ledger movement at most per piece.
- Open question for the founder: may Inventory Staff put pieces **back on sale** (`restock`) themselves, or only record findings, with the Owner or a Store Manager confirming the restock? A two-step version would add a `findings_recorded` state between `awaiting_inspection` and `restocked`/`rejected`, so stock is released only on the second, higher-permission step.
- Deciding a return (approve or reject) and refunds stay with `returns:decide` and `payments:record`. Inspection never moves money.

## Not changed by this proposal

Quarantine, the restock-once rule, the order-level version check and the Owner's view of the order.
