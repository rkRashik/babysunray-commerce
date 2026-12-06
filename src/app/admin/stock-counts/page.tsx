import { randomUUID } from "node:crypto";
import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { formatCountNumber, listStockCounts, MAX_COUNT_LINES } from "@/modules/inventory/counts";
import { ActionForm, Choice, Field } from "../_components/action-form";
import { FormDialog } from "../_components/form-dialog";
import { AdminShell, formatTime } from "../_components/shell";
import { Panel } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";
import { startCountAction } from "./actions";
import { CountingConvention } from "./_components/convention";

export const metadata = { title: "Stock counts · Admin" };

const STATUS = { draft: { text: "In progress", tone: "warning" }, applied: { text: "Applied", tone: "success" }, discarded: { text: "Discarded", tone: "neutral" } } as const;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

// Physical stock counts: start one, resume one in progress, and the history. The rules are in src/modules/inventory/counts.ts;
// how often to count is the Owner's decision (none is set here). Nothing in stock changes until a count is applied.
export default async function StockCountsPage() {
  await requireAdmin("stock:read", "stock:count");
  const counts = await listStockCounts(getDb());
  const drafts = counts.filter((c) => c.status === "draft");
  const closed = counts.filter((c) => c.status !== "draft");

  return (
    <AdminShell
      title="Stock counts"
      current="counts"
      design="new"
      description="Count what is on the shelves and correct the records. Nothing in stock changes until a count is applied."
      actions={
        <FormDialog label="Start count" title="Start a stock count" variant="default" icon={<ClipboardList aria-hidden="true" />} description="The count records what the system holds now; you enter what you find on the shelves.">
          <ActionForm action={startCountAction} idempotencyKey={randomUUID()} submitLabel="Start count">
            <Choice
              name="scope"
              legend="What to count"
              defaultValue="all"
              options={[
                { value: "all", label: "Every SKU" },
                { value: "selected", label: "Only the SKUs listed below" },
              ]}
            />
            <Field name="skus" label="SKUs to count" multiline hint={`One per line (or separated by commas), at most ${MAX_COUNT_LINES}. Used only for "Only the SKUs listed below".`} />
          </ActionForm>
        </FormDialog>
      }
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          {drafts.length ? (
            <Panel id="in-progress" title={drafts.length === 1 ? "In progress" : `In progress (${drafts.length})`}>
              <ul className="divide-y border-t" aria-label="Counts in progress">
                {drafts.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{formatCountNumber(d.number)}</p>
                      <p className="text-xs text-muted-foreground">
                        Started {formatTime(d.createdAt)} · {d.countedLines} of {d.lines} counted{d.differingLines ? ` · ${d.differingLines} with a difference` : ""}
                      </p>
                      <div className="mt-2 h-1.5 max-w-80 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
                        <div className="h-full rounded-full bg-tape" style={{ width: `${d.lines ? Math.round((100 * d.countedLines) / d.lines) : 0}%` }} />
                      </div>
                    </div>
                    <Button asChild size="sm">
                      <Link href={`/admin/stock-counts/${d.id}`}>Resume {formatCountNumber(d.number)}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel id="history" title="History">
            {closed.length === 0 ? (
              <p className="border-t px-5 py-5 text-sm text-muted-foreground">No count has been applied or discarded yet.</p>
            ) : (
              <div className="overflow-x-auto border-t">
                <table className="w-full text-sm" data-testid="count-history">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pr-3 pl-5 font-semibold">
                        Count
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        Status
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold">
                        Started
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        SKUs
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-semibold">
                        Differences
                      </th>
                      <th scope="col" className="py-2 pr-5 pl-3 text-right font-semibold">
                        Net correction
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {closed.map((c) => (
                      <tr key={c.id} className="border-b last:border-0">
                        <td className="py-2.5 pr-3 pl-5">
                          <Link href={`/admin/stock-counts/${c.id}`} className="font-medium text-foreground underline-offset-4 hover:underline">
                            {formatCountNumber(c.number)}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].text}</Badge>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">{formatTime(c.createdAt)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{c.lines}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{c.differingLines}</td>
                        <td className="py-2.5 pr-5 pl-3 text-right font-medium tabular-nums">{c.status === "applied" ? signed(c.netDelta) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
        <Panel id="how" title="How to count">
          <div className="border-t px-5 py-4">
            <CountingConvention plain />
          </div>
        </Panel>
      </div>
    </AdminShell>
  );
}
