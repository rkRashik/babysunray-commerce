import { getDb } from "@/db/client";
import { DATASETS, listRecentExports, MAX_EXPORT_ROWS } from "@/modules/exports/service";
import { MAX_RANGE_DAYS } from "@/modules/reports/dates";
import { AdminShell, formatTime } from "../_components/shell";
import { Panel } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";
import { label } from "../orders/_components/labels";
import { ExportForm } from "./export-form";

export const metadata = { title: "Exports · Admin" };

const ERRORS: Record<string, string> = {
  invalid: "That export could not be made: check the dataset, format and filters. A filter that does not apply to a dataset is refused.",
  too_large: `That export has more than ${MAX_EXPORT_ROWS} rows. Choose a shorter date range or more filters.`,
  failed: "Something went wrong and no file was made. Please try again.",
};

const SELECTS = {
  source: { label: "Order source", values: ["website", "messenger", "whatsapp", "other"] },
  orderStatus: { label: "Order status", values: ["pending_verification", "verification_expired", "confirmed", "cancelled", "closed"] },
  fulfilmentStatus: { label: "Fulfilment status", values: ["unfulfilled", "packed", "dispatched", "delivered", "rto", "rto_received"] },
  paymentStatus: { label: "Payment status", values: ["unpaid", "partially_collected", "collected", "settled"] },
} as const;
const FILTER_WORDS: Record<string, string> = { from: "from", to: "to", source: "source", orderStatus: "order", fulfilmentStatus: "fulfilment", paymentStatus: "payment" };

/** An audit row's filters in words ("from 1 Dec 2026 to 2 Dec 2026, source WhatsApp"), never raw JSON. */
function filterText(filters: unknown): string {
  if (!filters || typeof filters !== "object") return "None";
  const parts = Object.entries(filters as Record<string, unknown>)
    .filter(([, v]) => typeof v === "string" && v !== "")
    .map(([k, v]) => `${FILTER_WORDS[k] ?? k} ${k === "from" || k === "to" ? v : label(String(v))}`);
  return parts.length ? parts.join(", ") : "None";
}

// Export form and the export audit list. The form posts to /admin/exports/download (a route handler that streams the file and
// accepts only this site's own form); every request is recorded before any data is read. Owner only (exports:create).
export default async function ExportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("exports:create");
  const { error } = await searchParams;
  const recent = await listRecentExports(getDb(), principal);
  const titles = new Map(DATASETS.map((d) => [d.name, d.title]));

  return (
    <AdminShell
      title="Exports"
      current="exports"
      design="new"
      description="Your records as a spreadsheet or file, for keeping and reading. Every export is recorded with who made it and when."
    >
      {typeof error === "string" && Object.hasOwn(ERRORS, error) ? (
        <p role="alert" className="rounded-lg bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive">
          {ERRORS[error]}
        </p>
      ) : null}
      <ExportForm
        datasets={DATASETS.map((d) => ({ name: d.name, title: d.title, personalData: Boolean(d.personalData), dateFilter: d.dateColumn?.description ?? null, orderFilters: Boolean(d.orderFilters) }))}
        choices={Object.entries(SELECTS).map(([name, c]) => ({ name, label: c.label, options: c.values.map((v) => ({ value: v, label: label(v) })) }))}
        maxRangeDays={MAX_RANGE_DAYS}
        maxRows={MAX_EXPORT_ROWS}
      />
      <Panel id="audit" title="Recent exports" aside={<span className="text-xs text-muted-foreground">The last {recent.length || 20}, newest first</span>}>
        {recent.length === 0 ? (
          <p className="border-t px-5 py-5 text-sm text-muted-foreground">No exports yet. Each one you download is listed here.</p>
        ) : (
          <div role="region" aria-label="Recent exports, table" tabIndex={0} className="overflow-x-auto border-t">
            <table className="w-full text-sm" data-testid="export-audit">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 pl-5 font-semibold">
                    When
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Dataset
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Format
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Scope
                  </th>
                  <th scope="col" className="py-2 pr-5 pl-3 font-semibold">
                    Filters
                  </th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="py-2.5 pr-3 pl-5 whitespace-nowrap text-muted-foreground">{formatTime(r.createdAt)}</td>
                    <td className="px-3 py-2.5">
                      {titles.get(r.dataset) ?? r.dataset}
                      <span className="block font-mono text-xs text-muted-foreground">{r.dataset}</span>
                    </td>
                    <td className="px-3 py-2.5 uppercase">{r.format}</td>
                    <td className="px-3 py-2.5">{r.scope}</td>
                    <td className="py-2.5 pr-5 pl-3">{filterText(r.filters)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </AdminShell>
  );
}
