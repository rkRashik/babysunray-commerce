import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "@/db/database";
import { type DateRange, rangeInstants, TIME_ZONE } from "./dates";
import { exactInteger } from "./summary";

// Day-by-day figures for the dashboard's charts, one row per Dhaka calendar day of the range (days with nothing are
// zero, never missing). Each series is read from records that exist, by the same rule as the period report:
//   - orders placed: orders by submission time (created_at) on that Dhaka day, with their total (not a sale);
//   - money to the business: COD the courier settled to you plus manual advance payments you verified, minus verifications
//     you undid, by the date you recorded for each payment entry (occurred_on). COD a courier collected but has not settled
//     is not counted here: it is not yet the business's money.

export type DailyActivity = { date: string; ordersPlaced: number; orderValuePaisa: number; receivedPaisa: number };

export async function getDailyActivity(db: Db, range: DateRange): Promise<DailyActivity[]> {
  const { start, end } = rangeInstants(range);
  const { rows } = await db.execute<{ day: string; orders: string; order_value: string; received: string }>(sql`
    with days as (select generate_series(${range.from}::date, ${range.to}::date, interval '1 day')::date as day),
    placed as (
      select (created_at at time zone ${TIME_ZONE})::date as day, count(*) as orders, coalesce(sum(total_paisa), 0) as order_value
        from orders where created_at >= ${start} and created_at < ${end} group by 1),
    money as (
      select occurred_on as day,
             coalesce(sum(amount_paisa) filter (where kind in ('settled', 'advance_received')), 0)
             - coalesce(sum(amount_paisa) filter (where kind = 'advance_reversed'), 0) as received
        from payment_entries where occurred_on between ${range.from}::date and ${range.to}::date group by 1)
    select to_char(days.day, 'YYYY-MM-DD') as day, coalesce(placed.orders, 0) as orders, coalesce(placed.order_value, 0) as order_value, coalesce(money.received, 0) as received
      from days left join placed using (day) left join money using (day)
     order by days.day`);
  return rows.map((r) => ({ date: r.day, ordersPlaced: exactInteger(r.orders), orderValuePaisa: exactInteger(r.order_value), receivedPaisa: exactInteger(r.received) }));
}
