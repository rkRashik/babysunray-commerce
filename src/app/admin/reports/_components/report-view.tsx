import Link from "next/link";
import { formatOrderNumber } from "@/modules/orders/rules";
import type { Bucket, CodRow, Outstanding, PeriodFinance, PeriodReport } from "@/modules/reports/summary";
import { bdt, label, tone } from "../../orders/_components/labels";
import { ScrollArea } from "../../_components/scroll-area";
import { Stat } from "../../_components/stat";
import { StackBar } from "./stack-bar";

// Report sections shared by the Reports page and its printed version. Each heading says what the figures are
// based on; amounts are BDT from integer paisa.

const CAPTION = "caption-top pb-2 text-left text-sm font-semibold text-gray-900";

function Rows({ rows, money = true }: { rows: [string, Bucket][]; money?: boolean }) {
  return (
    <tbody>
      {rows.length === 0 ? (
        <tr>
          <td colSpan={3} className="text-gray-600">
            None in this period.
          </td>
        </tr>
      ) : null}
      {rows.map(([name, b]) => (
        <tr key={name}>
          <th scope="row" className="font-normal">
            {name}
          </th>
          <td className="num">{b.count}</td>
          <td className="num">{money ? bdt(b.amountPaisa) : b.amountPaisa}</td>
        </tr>
      ))}
    </tbody>
  );
}

function Table({ caption, rows, amount = "Amount", money = true }: { caption: string; rows: [string, Bucket][]; amount?: string; money?: boolean }) {
  return (
    <table className="of-table">
      <caption className={CAPTION}>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span className="sr-only">Item</span>
          </th>
          <th scope="col" className="num w-14 sm:w-20">
            Count
          </th>
          <th scope="col" className="num w-24 sm:w-36">
            {amount}
          </th>
        </tr>
      </thead>
      <Rows rows={rows} money={money} />
    </table>
  );
}

const byKey = (record: Record<string, Bucket>) => Object.entries(record).map(([k, b]) => [label(k), b] as [string, Bucket]);

export function OutstandingView({ o, charts = false }: { o: Outstanding; charts?: boolean }) {
  return (
    <div className="space-y-2" data-testid="outstanding">
      <Table
        caption="Not received yet, as of now (every order, not limited to the dates above; less what is already collected or paid in advance)"
        rows={[
          ["Confirmed, not dispatched: cash expected if delivered", o.codBeforeDispatch],
          ["Confirmed, not dispatched: advance to be paid before dispatch", o.advanceBeforeDispatch],
          ["With the courier: to collect if delivered (it may come back)", o.inTransit],
          ["Delivered: collection not recorded yet", o.deliveredToCollect],
          ...(o.closedToCollect.count ? ([["of these, already closed: open each and record what really arrived", o.closedToCollect]] as [string, Bucket][]) : []),
          ...(o.returnedToCollect.count ? ([["of these, every item came back: unresolved, no rule yet on what is owed", o.returnedToCollect]] as [string, Bucket][]) : []),
          ["Collected by the courier, not settled to you or recorded as kept by it", o.heldByCourier],
        ]}
      />
      <p className="text-xs text-gray-600">Only the last line is money a customer has paid. The others are not income: an order can still be cancelled, refused or come back.</p>
      {charts ? (
        <StackBar
          title="Where the COD money collected so far is (every date)"
          segments={[
            { label: "Settled to you", value: o.ledger.settledPaisa, tone: "ok" },
            { label: "Kept by the courier", value: o.ledger.deductedPaisa, tone: "bad" },
            { label: "Still with the courier", value: o.ledger.collectedPaisa - o.ledger.settledPaisa - o.ledger.deductedPaisa, tone: "wait" },
          ]}
          format={bdt}
        />
      ) : null}
      <table className="of-table">
        <caption className={CAPTION}>All recorded COD entries (every date)</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Entry</span>
            </th>
            <th scope="col" className="num w-24 sm:w-36">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className="font-normal">
              Collected by the courier
            </th>
            <td className="num">{bdt(o.ledger.collectedPaisa)}</td>
          </tr>
          <tr>
            <th scope="row" className="font-normal">
              − Settled to you
            </th>
            <td className="num">{bdt(o.ledger.settledPaisa)}</td>
          </tr>
          <tr>
            <th scope="row" className="font-normal">
              − Kept by the courier (recorded deductions)
            </th>
            <td className="num">{bdt(o.ledger.deductedPaisa)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="text-left">
              = Held by the courier
            </th>
            <td className="num">{bdt(o.ledger.collectedPaisa - o.ledger.settledPaisa - o.ledger.deductedPaisa)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="text-xs text-gray-600">Refunds recorded: {bdt(o.ledger.refundedPaisa)}. Refunds are paid by you and are separate from collection and settlement.</p>
      <p className="text-xs text-gray-600" data-testid="advance-totals">
        Advance payments verified (bKash, Nagad, bank): {bdt(o.ledger.advanceReceivedPaisa)}, of which paid back for cancelled or returned orders: {bdt(o.ledger.advanceRefundedPaisa)}. Advance money
        reaches your own account, so the courier never holds it.
        {o.advanceRefundDue.count ? ` Refunds still due on ${o.advanceRefundDue.count} cancelled or returned order${o.advanceRefundDue.count === 1 ? "" : "s"}: ${bdt(o.advanceRefundDue.amountPaisa)}.` : ""}
      </p>
      <p className={`text-sm ${o.reconciled ? "text-green-900" : "font-semibold text-red-800"}`} data-testid="reconciled">
        {o.reconciled
          ? "Check passed: the payment entries agree with every order's running totals."
          : "Check failed: the payment entries and the orders' running totals disagree. Do not rely on these figures; report this."}
      </p>
    </div>
  );
}

/** The headline figures of the period: order activity and money recorded, kept apart so order value is never read as money. */
export function KpiTiles({ r, f }: { r: PeriodReport; f: PeriodFinance | null }) {
  return (
    // Both groups take the row's height and their cards stretch to it, so every card ends on one line whatever its note's length.
    <div className={`grid gap-x-5 gap-y-4 ${f ? "lg:grid-cols-[2fr_3fr]" : ""}`} data-testid="report-kpis">
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-bold">
          Orders placed <span className="font-normal text-gray-600">(activity, not money)</span>
        </h3>
        <dl className="grid flex-1 grid-cols-2 gap-3">
          <Stat term="Orders placed" value={r.received.total.count} note="Including cancelled and unverified orders." />
          <Stat term="Order value placed" value={bdt(r.received.total.amountPaisa)} note="What these orders are worth. Not sales or money received." />
        </dl>
      </div>
      {f ? <div className="flex flex-col gap-2">
        <h3 className="text-sm font-bold">
          Money recorded <span className="font-normal text-gray-600">(by the date you entered)</span>
        </h3>
        <dl className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat term="COD collected by courier" value={bdt(f.money.collected.amountPaisa)} note="Taken from customers by the courier." />
          <Stat term="Settled to you" value={bdt(f.money.settled.amountPaisa)} note="Paid to you by the courier." tone={f.money.settled.amountPaisa > 0 ? "ok" : undefined} />
          <Stat term="Refunded" value={bdt(f.money.refunded.amountPaisa + f.money.advanceRefunded.amountPaisa)} note="Paid back by you to customers (returns and cancelled advance payments)." />
          {f.money.advanceReceived.count ? (
            <Stat
              term="Advance payments verified"
              value={bdt(f.money.advanceReceived.amountPaisa - f.money.advanceReversed.amountPaisa)}
              note="bKash, Nagad and bank transfers you checked in your account, less undone verifications."
              tone="ok"
            />
          ) : null}
        </dl>
      </div> : null}
    </div>
  );
}

/** Orders placed in the period, by source and by their status now. `charts` adds the status bar (not in the printed copy). */
export function OrdersSection({ r, f, charts = false }: { r: PeriodReport; f: PeriodFinance | null; charts?: boolean }) {
  const tables = (
    <div className="grid items-start gap-x-6 gap-y-5 md:grid-cols-2">
      <Table caption="By source" rows={byKey(r.received.bySource)} amount="Order value" />
      <Table caption="By order status (now)" rows={byKey(r.received.byOrderStatus)} amount="Order value" />
      <Table caption="By fulfilment status (now)" rows={byKey(r.received.byFulfilmentStatus)} amount="Order value" />
      {f ? <Table caption="By payment status (now)" rows={byKey(f.byPaymentStatus)} amount="Order value" /> : null}
    </div>
  );
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-600">Orders by the time they were placed, with their status now. Order value includes cancelled and unverified orders; it is not sales, revenue or profit.</p>
      {charts ? (
        <StackBar
          title="Orders by status now"
          segments={Object.entries(r.received.byOrderStatus).map(([k, b]) => ({ label: label(k), value: b.count, tone: tone(k) }))}
          format={(n) => `${n} order${n === 1 ? "" : "s"}`}
        />
      ) : null}
      {charts ? (
        // On screen the bar gives the overview; the four tables wait behind one toggle. The printed copy shows them all.
        <details className="text-sm">
          <summary className="cursor-pointer py-3 font-semibold lg:py-1">Show the detail tables (by source, order{f ? ", fulfilment and payment status" : " and fulfilment status"})</summary>
          <div className="mt-3">{tables}</div>
        </details>
      ) : (
        tables
      )}
    </div>
  );
}

/** COD money entered in the period. */
export function CodMoneySection({ f }: { f: PeriodFinance }) {
  return (
    <div className="space-y-2">
      <Table
        caption="COD money recorded (by the date entered for each payment)"
        rows={[
          ["Collected by the courier", f.money.collected],
          ["Settled to you", f.money.settled],
          ["Kept by the courier (recorded deductions)", f.money.deducted],
          ["Refunded to customers", f.money.refunded],
        ]}
      />
      <Table
        caption="Advance payments recorded (bKash, Nagad, bank transfer; by the date the money arrived or was paid back)"
        rows={[
          ["Verified as received", f.money.advanceReceived],
          ["Verifications undone (mistakes)", f.money.advanceReversed],
          ["Paid back for cancelled or returned orders", f.money.advanceRefunded],
        ]}
      />
      <p className="text-xs text-gray-600">Courier fees appear only as the deductions you record from the courier&apos;s statements.</p>
    </div>
  );
}

/** Stock movements recorded in the period, and the costs beside them. */
export function CostsStockSection({ r, f }: { r: PeriodReport; f: PeriodFinance | null }) {
  return (
    <div className="grid items-start gap-x-6 gap-y-5 md:grid-cols-2">
      {f ? (
        <Table
          caption="Costs recorded"
          rows={[
            ["RTO charges (by when last recorded)", f.costs.rtoCharges],
            ["Return shipping paid by the business (by receipt)", f.costs.returnShippingBusiness],
            ["Return shipping paid by the customer (by receipt)", f.costs.returnShippingCustomer],
          ]}
        />
      ) : null}
      <Table
        caption="Stock movements (by time recorded)"
        amount="Units"
        money={false}
        rows={[
          ["Received", r.stock.receipts],
          ["Dispatched", r.stock.dispatches],
          ["Adjusted up", r.stock.adjustmentsIn],
          ["Adjusted down", r.stock.adjustmentsOut],
          ["Restocked after inspection", r.stock.returnRestocks],
        ]}
      />
    </div>
  );
}

/** Everything in the period, one after another: the printed copy. */
export function PeriodReportView({ r, f }: { r: PeriodReport; f: PeriodFinance }) {
  return (
    <div className="space-y-6">
      <KpiTiles r={r} f={f} />
      <OrdersSection r={r} f={f} />
      <CodMoneySection f={f} />
      <CostsStockSection r={r} f={f} />
    </div>
  );
}

/** A closed order keeps what is still open on it, and says so. */
const where = (r: CodRow) => `${label(r.fulfilmentStatus)}${r.returnedInFull ? ", every item returned (unresolved)" : ""}${r.orderStatus === "closed" ? ", closed" : ""}`;

export function CodTable({ rows, links = true }: { rows: CodRow[]; links?: boolean }) {
  const order = (r: CodRow) => (links ? <Link href={`/admin/orders/${r.id}`} className="inline-flex min-h-11 items-center font-bold underline">{formatOrderNumber(r.number)}</Link> : formatOrderNumber(r.number));
  return (
    <>
      {/* On a phone one card per order, with every amount the table has; the table from tablet width and in print. */}
      <div className="space-y-2 sm:hidden print:hidden">
        <p className="text-sm font-semibold">Orders with COD still open (oldest first)</p>
        <ul className="of-card divide-y divide-gray-200 overflow-hidden" aria-label="Orders with COD still open" data-testid="cod-cards">
          {rows.map((r) => (
            <li key={r.id} className="px-4 py-2.5">
              <div className="flex items-center justify-between gap-3">
                {order(r)}
                <span className="text-sm text-gray-700">{where(r)}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-0.5 pb-1 text-sm tabular-nums">
                {(
                  [
                    ["Total", r.totalPaisa],
                    ["Paid in advance", r.advancePaisa],
                    ["To collect", r.awaitingCollectionPaisa],
                    ["Collected", r.collectedPaisa],
                    ["Held by courier", r.heldByCourierPaisa],
                    ["Settled", r.settledPaisa],
                    ["Kept by courier", r.deductedPaisa],
                  ] as const
                ).map(([term, paisa]) => (
                  <div key={term} className="flex justify-between gap-2">
                    <dt className="text-gray-600">{term}</dt>
                    <dd className="font-medium">{bdt(paisa)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </div>
      <div className="hidden sm:block print:block">
    <ScrollArea label="Orders with COD still open" hint="Scroll sideways for more columns.">
      <table className="of-table" data-testid="cod-table">
        <caption className={CAPTION}>Orders with COD still open (oldest first)</caption>
        <thead>
          <tr>
            <th scope="col">Order</th>
            <th scope="col">Fulfilment</th>
            <th scope="col" className="num">
              Total
            </th>
            <th scope="col" className="num">
              Paid in advance
            </th>
            <th scope="col" className="num">
              Collected
            </th>
            <th scope="col" className="num">
              Settled
            </th>
            <th scope="col" className="num">
              Kept by courier
            </th>
            <th scope="col" className="num">
              To collect
            </th>
            <th scope="col" className="num">
              Held by courier
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{links ? <Link href={`/admin/orders/${r.id}`} className="underline">{formatOrderNumber(r.number)}</Link> : formatOrderNumber(r.number)}</td>
              <td>{where(r)}</td>
              <td className="num">{bdt(r.totalPaisa)}</td>
              <td className="num">{bdt(r.advancePaisa)}</td>
              <td className="num">{bdt(r.collectedPaisa)}</td>
              <td className="num">{bdt(r.settledPaisa)}</td>
              <td className="num">{bdt(r.deductedPaisa)}</td>
              <td className="num">{bdt(r.awaitingCollectionPaisa)}</td>
              <td className="num">{bdt(r.heldByCourierPaisa)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollArea>
      </div>
    </>
  );
}
