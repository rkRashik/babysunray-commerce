# Founder decision register (open decisions, 3 Dec 2026)

**Status:** Draft — Founder Review. **Purpose:** the decisions still open after the Admin rebuild (Gates 1 to 4) and the final audit, in one short list. Options are not recommendations unless marked, and nothing here is built until you decide it. The launch and staging decisions N1 to N4 and L1 to L9 stay in [storefront-launch-decisions.md](storefront-launch-decisions.md); the money rules already decided are in [order-policy-decisions.md](order-policy-decisions.md).

## 1. Money that may never arrive

Five amounts stay apart in every option. **Order value** is what the order was worth when placed (kept as history, never changed). **Customer debt** is what the customer still owes and could be collected. **Courier liability** is money a courier collected, lost or kept and owes you. **Delivery costs** are what you paid couriers (a business cost). **Unresolved** is anything not yet classed as one of these. Today the system holds an unpaid amount as due on the order until it is paid; nothing is reclassified or written off.

### 1.1 Delivered, every item returned, nothing (or not all) paid

Today: shown as *Returned, ৳ … unresolved* on the order, in **Needs attention** and as its own line in the COD reconciliation; the order cannot close.

| Option | Customer debt | Delivery cost | What it needs |
|---|---|---|---|
| A. Keep it open (today) | The full total stays due | Recorded as a cost only if you enter it | Nothing; the list grows |
| B. Nothing is owed: close it with a reason | None | Your cost | An Owner-only resolution record (reason, who, when); the order value is kept |
| C. Only the delivery charge is owed | The delivery charge | Your cost until paid | The returns policy must say so first (see 1.2), then a record for the reduced debt |
| D. It depends on the return reason | Per reason (size or preference vs wrong or defective) | Per reason | The policy wording per reason, then B or C per order |

### 1.2 Delivery charge and return shipping on returns

The application stores the delivery charge with each order and records return shipping as a cost. It **cannot charge a customer for either** until the published returns policy (L1) says when a customer pays it; without published wording, a charge would be a rule the customer never agreed to. Needed from you, in this order: the wording in the returns policy, then whether the charge is deducted from a refund, collected, or absorbed.

### 1.3 Courier losses

Keep courier claims out of customer COD. Today a courier keeping part of collected money is recorded as a deduction; a parcel the courier lost has no record type. A future *courier claim* would hold: courier, order, amount, state (claimed, paid, refused), dates and notes, and appear in Reports as courier money owed to you, never as a customer's debt. Needs: whether you claim, write off, or keep open, and who may record it.

### 1.4 Write-offs (future, not built)

If you approve one, the safe shape is: Owner only (a new permission no staff role holds); a reason chosen from a short list plus a note; an amount no larger than what is still owed; a new append-only money record (who, when, why) that never edits the order or earlier records and can be undone only by a reversing record; its own line in Reports, the dashboard and exports (*Written off*), apart from money received. It needs a reviewed database migration and your explicit authorisation. Decide: whether write-offs exist at all, the reasons, and any limit.

## 2. Returned-goods inspection

Today the Owner and Store Manager inspect returned pieces and decide restock or reject in one step; Inventory Staff cannot see or inspect them. The design in [returned-goods-inspection-proposal.md](returned-goods-inspection-proposal.md) is implementable. Recommended direction (from your brief, matching the proposal):

| Who | Does | Sees |
|---|---|---|
| Inventory Staff | Record physical findings: resellable or not, a note | Pieces waiting, SKU, size, quantity; no customer name, phone or address |
| Store Manager or Owner | Decide the stock: put back on sale or reject (one ledger movement) | As today |
| Owner | Decide the return and any refund | As today (money is Owner-only) |

Decisions needed: (1) give Inventory Staff the new inspect permission; (2) whether restocking always needs the second, higher-permission step; (3) whether the inspection list shows a short order reference or nothing that links a piece to an order. Not built; no permission was changed in the audit.

## 3. Decided during the audit (engineering, reported for your review)

| Item | What was done | Why it is not a business rule |
|---|---|---|
| Refused pages | A page a role may not open answers *This page is not part of your role* (status 403) with that role's menu; unexpected failures say *Something went wrong* with Try again | Wording and navigation only; who may open what is unchanged |
| Inventory list past 2,000 sizes | Counts and totals cover every size; the list says how many it shows of how many | A correctness fix; no paging was added |
| Next.js `forbidden()` | Uses the `experimental.authInterrupts` setting of Next.js 16 | An experimental framework setting; if it is ever removed, the fallback is the error page (still refused on the server) |
