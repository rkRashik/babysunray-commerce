import { describe, expect, it } from "vitest";
import {
  allowedActions,
  formatOrderNumber,
  maskName,
  maskPhone,
  normalizeBdPhone,
  type OrderState,
  owedNow,
  parseOrderNumber,
  paymentStatusFor,
  returnedInFull,
  returnWindowEnd,
  trackingLinkLive,
  validatePastDate,
  verificationOverdue,
} from "../../src/modules/orders/rules";

const NOW = new Date("2026-11-15T06:00:00Z");
const HOUR = 3_600_000;
const base: OrderState = {
  orderStatus: "pending_verification",
  fulfilmentStatus: "unfulfilled",
  verificationExpiresAt: new Date(NOW.getTime() + HOUR),
  deliveredAt: null,
  totalPaisa: 10_000,
  codCollectedPaisa: 0,
  codSettledPaisa: 0,
  codDeductedPaisa: 0,
  refundedPaisa: 0,
  paymentMethod: "cod",
  advanceReceivedPaisa: 0,
  advanceRefundedPaisa: 0,
  openCancellationRequest: false,
  openReturn: false,
  awaitingInspection: false,
};
const actions = (s: Partial<OrderState>) => [...allowedActions({ ...base, ...s }, NOW)].sort();

describe("allowedActions (the transition table in order-policy-decisions.md)", () => {
  it("pending and expired orders can be confirmed or cancelled; only pending ones by the customer", () => {
    expect(actions({})).toEqual(["cancel", "confirm", "customer_cancel"]);
    expect(actions({ orderStatus: "verification_expired" })).toEqual(["cancel", "confirm"]);
  });

  it("confirmed orders: pack, then dispatch; customers may only request cancellation before dispatch", () => {
    expect(actions({ orderStatus: "confirmed" })).toEqual(["cancel", "customer_request_cancellation", "pack"]);
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "packed" })).toEqual(["cancel", "customer_request_cancellation", "dispatch"]);
    // An open request blocks dispatch and a second request, and asks for the Owner's review.
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "packed", openCancellationRequest: true })).toEqual(["cancel", "review_cancellation"]);
  });

  it("dispatched orders cannot be cancelled by anyone; they are delivered or returned to sender", () => {
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "dispatched" })).toEqual(["deliver", "mark_rto", "record_collection"]);
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "rto" })).toEqual(["receive_rto", "record_rto_charge"]);
  });

  it("returns are possible for 7 × 24 hours after delivery; closing needs settlement and no open aftercare", () => {
    const deliveredAt = new Date(NOW.getTime() - 2 * HOUR);
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt })).toEqual(["create_return", "record_collection"]);
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt: new Date(NOW.getTime() - 7 * 24 * HOUR - 1) })).not.toContain("create_return");
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt, codCollectedPaisa: 10_000, codSettledPaisa: 5_000 })).toEqual(["create_return", "record_deduction", "record_settlement"]);
    // Settled plus the courier's recorded deduction accounts for everything collected: nothing more to record.
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt, codCollectedPaisa: 10_000, codSettledPaisa: 9_700, codDeductedPaisa: 300 })).toEqual(["create_return"]);
    const after = new Date(NOW.getTime() - 7 * 24 * HOUR - 1);
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt: after, codCollectedPaisa: 10_000, codSettledPaisa: 9_700, codDeductedPaisa: 300 })).toEqual(["close"]);
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt: after, codCollectedPaisa: 10_000, codSettledPaisa: 9_700 })).not.toContain("close");
    expect(paymentStatusFor(10_000, 10_000, 9_700, 300)).toBe("settled");
    expect(paymentStatusFor(10_000, 10_000, 9_700, 299)).toBe("collected");
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt, openReturn: true })).not.toContain("close");
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "rto_received", awaitingInspection: true })).toEqual(["record_rto_charge"]);
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "rto_received" })).toEqual(["close", "record_rto_charge"]);
  });

  it("a delivered order cannot be closed until its return window has ended, even when fully settled", () => {
    const settled = { orderStatus: "confirmed", fulfilmentStatus: "delivered", codCollectedPaisa: 10_000, codSettledPaisa: 10_000 } as const;
    const deliveredAgo = (ms: number) => actions({ ...settled, deliveredAt: new Date(NOW.getTime() - ms) });
    const WINDOW = 7 * 24 * HOUR;
    expect(returnWindowEnd(new Date("2026-11-01T10:00:00Z")).toISOString()).toBe("2026-11-08T10:00:00.000Z");
    // Delivered today, on day six, and at the exact last moment: returns allowed, closing not.
    for (const ago of [0, 6 * 24 * HOUR, WINDOW]) expect(deliveredAgo(ago)).toEqual(["create_return"]);
    // One millisecond later the window is over: closing is allowed and a return is not.
    expect(deliveredAgo(WINDOW + 1)).toEqual(["close"]);
    // An open return or goods awaiting inspection still block closing after the window.
    expect(actions({ ...settled, deliveredAt: new Date(NOW.getTime() - WINDOW - 1), openReturn: true })).toEqual([]);
    expect(actions({ ...settled, deliveredAt: new Date(NOW.getTime() - WINDOW - 1), awaitingInspection: true })).toEqual([]);
    // Without a recorded delivery time there is no window to wait for, so nothing can be closed.
    expect(actions({ ...settled, deliveredAt: null })).toEqual([]);
  });

  it("a delivered order with money still to collect cannot be closed; one closed before that rule still takes what really arrives", () => {
    const delivered = { orderStatus: "confirmed", fulfilmentStatus: "delivered", deliveredAt: new Date(NOW.getTime() - 8 * 24 * HOUR) } as const;
    expect(actions(delivered)).toEqual(["record_collection"]);
    // Partly collected and every collected taka settled: the rest is still due.
    expect(actions({ ...delivered, codCollectedPaisa: 9_999, codSettledPaisa: 9_999 })).toEqual(["record_collection"]);
    expect(actions({ ...delivered, codCollectedPaisa: 10_000, codSettledPaisa: 10_000 })).toEqual(["close"]);
    // Collected and not settled yet (a late courier payment): open until it is settled or deducted, as before.
    expect(actions({ ...delivered, codCollectedPaisa: 10_000 })).toEqual(["record_deduction", "record_settlement"]);
    const bkash = { ...delivered, paymentMethod: "bkash" } as const;
    expect(actions({ ...bkash, advanceReceivedPaisa: 6_000 })).not.toContain("close");
    expect(actions({ ...bkash, advanceReceivedPaisa: 10_000 })).toContain("close");
    expect(actions({ ...delivered, orderStatus: "closed" })).toEqual(["record_collection"]);
    expect(actions({ ...delivered, orderStatus: "closed", codCollectedPaisa: 10_000 })).toEqual(["record_deduction", "record_settlement"]);
    expect(actions({ ...bkash, orderStatus: "closed", advanceReceivedPaisa: 6_000 })).toEqual(["record_advance", "record_collection"]);
    expect(actions({ ...bkash, orderStatus: "closed", advanceReceivedPaisa: 10_000 })).toEqual([]);
  });

  it("cancelled and closed orders allow nothing", () => {
    expect(actions({ orderStatus: "cancelled" })).toEqual([]);
    expect(actions({ orderStatus: "closed", fulfilmentStatus: "delivered", codCollectedPaisa: 10_000, codSettledPaisa: 10_000 })).toEqual([]);
    expect(actions({ orderStatus: "closed", fulfilmentStatus: "rto_received" })).toEqual([]);
  });

  it("counts 24 elapsed hours, not calendar days", () => {
    expect(verificationOverdue({ orderStatus: "pending_verification", verificationExpiresAt: NOW }, NOW)).toBe(true);
    expect(verificationOverdue({ orderStatus: "pending_verification", verificationExpiresAt: new Date(NOW.getTime() + 1) }, NOW)).toBe(false);
    expect(verificationOverdue({ orderStatus: "confirmed", verificationExpiresAt: new Date(0) }, NOW)).toBe(false);
  });
});

describe("Bangladesh phone numbers", () => {
  it("normalises the accepted forms to 01XXXXXXXXX", () => {
    for (const raw of ["01711000001", "+8801711000001", "8801711000001", "0171-100-0001", " 0171 1000001 ", "1711000001", "০১৭১১০০০০০১", "+৮৮০ ১৭১১-০০০০০১"]) {
      expect(normalizeBdPhone(raw)).toBe("01711000001");
    }
  });
  it("refuses other numbers without echoing them", () => {
    for (const raw of ["01211000001", "0171100000", "017110000011", "+441711000001", "abc", ""]) {
      expect(() => normalizeBdPhone(raw)).toThrow("phone must be a Bangladesh mobile number");
    }
  });
});

describe("money, dates, references and masking", () => {
  it("derives payment status from the amounts", () => {
    expect([paymentStatusFor(100, 0, 0, 0), paymentStatusFor(100, 40, 40, 0), paymentStatusFor(100, 100, 40, 0), paymentStatusFor(100, 100, 100, 0)]).toEqual([
      "unpaid",
      "partially_collected",
      "collected",
      "settled",
    ]);
  });
  it("accepts only real, past or present calendar dates", () => {
    expect(validatePastDate("2026-11-15", "d", "2026-11-15")).toBe("2026-11-15");
    for (const bad of ["2026-11-16", "2026-02-30", "15/11/2026", "2026-1-1"]) expect(() => validatePastDate(bad, "d", "2026-11-15")).toThrow();
  });
  it("formats and parses order numbers, never treating anything else as one", () => {
    expect(formatOrderNumber(42)).toBe("ORD-000042");
    for (const raw of ["ORD-000042", "ord42", "#42", "42", " 000042 "]) expect(parseOrderNumber(raw)).toBe(42);
    for (const raw of ["ORD-", "abc", "01711000001x", "4 2"]) expect(parseOrderNumber(raw)).toBeNull();
  });
  it("masks customer details for the tracking page", () => {
    expect(maskName("রহিমা খাতুন")).toBe("র***");
    expect(maskPhone("01711000001")).toBe("017******01");
  });
  it("tracking links live until revoked, or 30 days after closing", () => {
    const closed = new Date(NOW.getTime() - 29 * 24 * HOUR);
    expect(trackingLinkLive(null, null, NOW)).toBe(true);
    expect(trackingLinkLive(closed, null, NOW)).toBe(true);
    expect(trackingLinkLive(new Date(NOW.getTime() - 30 * 24 * HOUR), null, NOW)).toBe(false);
    expect(trackingLinkLive(null, new Date(0), NOW)).toBe(false);
  });
});

describe("manual advance payments in the rules (ADR-0013)", () => {
  const prepaid: Partial<OrderState> = { paymentMethod: "bkash", advanceReceivedPaisa: 10_000, orderStatus: "confirmed" };
  it("the courier may collect only what was not paid in advance", () => {
    expect(actions({ ...prepaid, fulfilmentStatus: "delivered", deliveredAt: NOW })).not.toContain("record_collection");
    expect(actions({ ...prepaid, advanceReceivedPaisa: 4_000, fulfilmentStatus: "delivered", deliveredAt: NOW })).toContain("record_collection");
  });
  it("a returned parcel holding advance money is refunded before it can close; a COD one closes as before", () => {
    const back = { ...prepaid, fulfilmentStatus: "rto_received" as const };
    expect(actions(back)).toContain("refund_advance");
    expect(actions(back)).not.toContain("close");
    expect(actions({ ...back, advanceRefundedPaisa: 10_000 })).toContain("close");
    expect(actions({ orderStatus: "confirmed", fulfilmentStatus: "rto_received" })).toContain("close");
  });
  it("advance money is recorded only on a manual-payment order that still owes something", () => {
    expect(actions({ paymentMethod: "cod" })).not.toContain("record_advance");
    expect(actions({ paymentMethod: "nagad" })).toContain("record_advance");
    expect(actions(prepaid)).not.toContain("record_advance");
    expect(actions({ ...prepaid, orderStatus: "closed", fulfilmentStatus: "delivered" })).not.toContain("reverse_advance");
  });
  it("payment status counts verified advance money with COD", () => {
    expect(paymentStatusFor(10_000, 0, 0, 0, 10_000)).toBe("settled");
    expect(paymentStatusFor(10_000, 0, 0, 0, 4_000)).toBe("partially_collected");
    expect(paymentStatusFor(10_000, 6_000, 0, 0, 4_000)).toBe("collected");
  });
});

describe("dispatch of an advance-payment order (founder decision, 22 Nov 2026)", () => {
  const packed: Partial<OrderState> = { orderStatus: "confirmed", fulfilmentStatus: "packed", paymentMethod: "bkash" };
  it("waits until the whole amount is verified; cash on delivery is unchanged", () => {
    expect(actions(packed)).not.toContain("dispatch");
    expect(actions({ ...packed, advanceReceivedPaisa: 9_999 })).not.toContain("dispatch");
    expect(actions({ ...packed, advanceReceivedPaisa: 10_000 })).toContain("dispatch");
    expect(actions({ ...packed, paymentMethod: "cod" })).toContain("dispatch");
  });
});

describe("what an order owes now (Gate 3 correction)", () => {
  const order = (over: Partial<OrderState>) => ({ ...base, ...over });
  it("a cancelled order or a parcel that came back undelivered owes nothing, whatever was not paid", () => {
    expect(owedNow(order({ orderStatus: "cancelled" }), false)).toEqual({ amountDuePaisa: 0, dueStatus: "cancelled" });
    expect(owedNow(order({ orderStatus: "cancelled", advanceReceivedPaisa: 4_000 }), false)).toEqual({ amountDuePaisa: 0, dueStatus: "cancelled" });
    for (const fulfilmentStatus of ["rto", "rto_received"] as const) {
      expect(owedNow(order({ orderStatus: "confirmed", fulfilmentStatus }), false)).toEqual({ amountDuePaisa: 0, dueStatus: "returned_undelivered" });
      expect(owedNow(order({ orderStatus: "closed", fulfilmentStatus }), false)).toEqual({ amountDuePaisa: 0, dueStatus: "returned_undelivered" });
    }
  });
  it("an order going ahead or delivered owes its total less money received, never below zero", () => {
    expect(owedNow(order({}), false)).toEqual({ amountDuePaisa: 10_000, dueStatus: "due" });
    expect(owedNow(order({ orderStatus: "confirmed", fulfilmentStatus: "packed", advanceReceivedPaisa: 3_000 }), false)).toEqual({ amountDuePaisa: 7_000, dueStatus: "due" });
    expect(owedNow(order({ orderStatus: "confirmed", fulfilmentStatus: "delivered", codCollectedPaisa: 6_000, advanceReceivedPaisa: 4_000 }), false)).toEqual({ amountDuePaisa: 0, dueStatus: "paid" });
    expect(owedNow(order({ orderStatus: "closed", fulfilmentStatus: "delivered", codCollectedPaisa: 2_500 }), false)).toEqual({ amountDuePaisa: 7_500, dueStatus: "due" });
  });
  it("a delivered order whose every item came back is still due but marked as the unresolved exception", () => {
    expect(owedNow(order({ orderStatus: "confirmed", fulfilmentStatus: "delivered" }), true)).toEqual({ amountDuePaisa: 10_000, dueStatus: "returned_in_full" });
    // Fully paid: nothing unresolved, whatever came back (a refund is a separate obligation).
    expect(owedNow(order({ orderStatus: "confirmed", fulfilmentStatus: "delivered", codCollectedPaisa: 10_000 }), true)).toEqual({ amountDuePaisa: 0, dueStatus: "paid" });
  });
  it("counts an order as returned in full only when completed returns cover every unit of every item", () => {
    const items = [
      { id: "a", quantity: 2 },
      { id: "b", quantity: 1 },
    ];
    const ret = (status: string, kind: string, lines: [string, number][]) => ({ status, kind, items: lines.map(([orderItemId, quantity]) => ({ orderItemId, quantity })) });
    expect(returnedInFull(items, [])).toBe(false);
    expect(returnedInFull(items, [ret("completed", "return", [["a", 2], ["b", 1]])])).toBe(true);
    expect(returnedInFull(items, [ret("completed", "return", [["a", 1]]), ret("completed", "return", [["a", 1], ["b", 1]])])).toBe(true);
    expect(returnedInFull(items, [ret("completed", "return", [["a", 2]])])).toBe(false);
    expect(returnedInFull(items, [ret("approved", "return", [["a", 2], ["b", 1]])])).toBe(false);
    expect(returnedInFull(items, [ret("completed", "exchange", [["a", 2], ["b", 1]])])).toBe(false);
  });
});
