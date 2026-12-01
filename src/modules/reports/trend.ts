import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "@/db/database";
import { type DateRange, rangeInstants, TIME_ZONE } from "./dates";
import { exactInteger } from "./summary";

// Day-by-day figures for the dashboard's charts, one row per Dhaka calendar day of the range (days with nothing are
// zero, never missing). Each series is read from records that exist, by the same rule as the period report:
//   - orders placed: orders by submission time (created_at) on that Dhaka day, with their total (not a sale);
//   - money to the business: COD the courier settled to you (`settledPaisa`) plus manual advance payments you verified, minus
//     verifications you undid (`advancePaisa`, negative on a day that undid more), by the date recorded for each payment entry
//     (occurred_on). COD a courier collected but has not settled is not counted here: it is not yet the business's money.
//   - refunds paid (`refundsPaisa`: return and advance refunds), kept apart and never netted into what was received.

export type DailyOrders = { date: string; ordersPlaced: number; orderValuePaisa: number };
export type DailyMoney = { date: string; settledPaisa: number; advancePaisa: number; receivedPaisa: number; refundsPaisa: number };

const days = (range: DateRange) => sql`with days as (select generate_series(${range.from}::date, ${range.to}::date, interval '1 day')::date as day)`;

export async function getDailyOrders(db: Db, range: DateRange): Promise<DailyOrders[]> {
  const { start, end } = rangeInstants(range);
  const { rows } = await db.execute<{ day: string; orders: string; order_value: string }>(sql`
    ${days(range)},
    placed as (
      select (created_at at time zone ${TIME_ZONE})::date as day, count(*) as orders, coalesce(sum(total_paisa), 0) as order_value
        from orders where created_at >= ${start} and created_at < ${end} group by 1)
    select to_char(days.day, 'YYYY-MM-DD') as day, coalesce(placed.orders, 0) as orders, coalesce(placed.order_value, 0) as order_value
      from days left join placed using (day) order by days.day`);
  return rows.map((r) => ({ date: r.day, ordersPlaced: exactInteger(r.orders), orderValuePaisa: exactInteger(r.order_value) }));
}

/** Not permission-checked: part of a read that is (finance:read). */
export async function getDailyMoney(db: Db, range: DateRange): Promise<DailyMoney[]> {
  const { rows } = await db.execute<{ day: string; settled: string; advance: string; refunds: string }>(sql`
    ${days(range)},
    money as (
      select occurred_on as day,
             coalesce(sum(amount_paisa) filter (where kind = 'settled'), 0) as settled,
             coalesce(sum(amount_paisa) filter (where kind = 'advance_received'), 0) - coalesce(sum(amount_paisa) filter (where kind = 'advance_reversed'), 0) as advance,
             coalesce(sum(amount_paisa) filter (where kind in ('refunded', 'advance_refunded')), 0) as refunds
        from payment_entries where occurred_on between ${range.from}::date and ${range.to}::date group by 1)
    select to_char(days.day, 'YYYY-MM-DD') as day, coalesce(money.settled, 0) as settled, coalesce(money.advance, 0) as advance, coalesce(money.refunds, 0) as refunds
      from days left join money using (day) order by days.day`);
  return rows.map((r) => {
    const settledPaisa = exactInteger(r.settled);
    const advancePaisa = exactInteger(r.advance);
    return { date: r.day, settledPaisa, advancePaisa, receivedPaisa: settledPaisa + advancePaisa, refundsPaisa: exactInteger(r.refunds) };
  });
}
