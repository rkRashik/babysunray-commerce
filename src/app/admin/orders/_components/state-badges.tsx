import type { OrderRow } from "@/modules/orders/access";
import { METHOD_LABELS } from "@/modules/settings/payments";
import { bdt, OrderBadge } from "./labels";

type BadgeOrder = Pick<OrderRow, "orderStatus" | "fulfilmentStatus" | "paymentStatus" | "returnStatus" | "paymentMethod" | "advance" | "toCollectPaisa" | "advanceRefundDue" | "dueStatus">;

/**
 * An order's states in one line, each still its own word and named for screen readers (order, fulfilment, payment, return). A
 * state that the next one already implies is left out: a packed order was confirmed; a pending or cancelled one was not packed.
 */
export function StateBadges({ order: o }: { order: BadgeOrder }) {
  const badges: React.ReactNode[] = [];
  if (o.orderStatus !== "confirmed") badges.push(<OrderBadge key="o" value={o.orderStatus} dimension="Order" />);
  if (o.orderStatus === "confirmed" || (o.orderStatus === "closed" && o.fulfilmentStatus !== "delivered")) badges.push(<OrderBadge key="f" value={o.fulfilmentStatus} dimension="Fulfilment" />);
  // A manual advance payment is never "paid" until the Owner verified the money (ADR-0013).
  if (o.paymentMethod !== "cod") {
    const name = METHOD_LABELS[o.paymentMethod].en;
    if (o.orderStatus === "cancelled") {
      if (o.advanceRefundDue) badges.push(<OrderBadge key="p" value="cancelled" dimension="Payment" text="Refund due" />);
    } else
      badges.push(
        <OrderBadge key="p" value={o.advance === "full" ? "paid" : "partially_collected"} dimension="Payment" text={o.advance === "full" ? `${name} verified` : o.advance === "part" ? `${name} part paid` : `${name} not verified`} testId="advance-pill" />,
      );
  } else if (o.orderStatus !== "cancelled") {
    // Every item came back and money is still unpaid: an exception with no rule yet, not ordinary COD to collect.
    if (o.dueStatus === "returned_in_full") badges.push(<OrderBadge key="p" value="cancelled" dimension="Payment" text={`Returned, ${bdt(o.toCollectPaisa)} unresolved`} />);
    else if (o.toCollectPaisa > 0) badges.push(<OrderBadge key="p" value={o.orderStatus === "closed" ? "cancelled" : "partially_collected"} dimension="Payment" text={`${bdt(o.toCollectPaisa)} to collect`} />);
    else if (o.paymentStatus !== "unpaid") badges.push(<OrderBadge key="p" value={o.paymentStatus} dimension="Payment" />);
  }
  if (o.returnStatus !== "none") badges.push(<OrderBadge key="r" value={o.returnStatus} dimension="Return" />);
  return <span className="flex flex-wrap items-center gap-1">{badges}</span>;
}
