import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { listImports } from "@/modules/catalogue/import-service";
import { AdminShell, formatTime } from "../_components/shell";
import { Panel } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";
import { ImportWizard } from "./import-wizard";

export const metadata = { title: "Import products · Admin" };

// Bulk import of new draft products (docs/operations/catalogue-import.md): create-only and all or nothing.
export default async function ImportPage() {
  await requireAdmin("catalog:read", "catalog:write");
  const recent = await listImports(getDb());
  return (
    <AdminShell
      title="Import products"
      current="import"
      design="new"
      breadcrumbs={[{ href: "/admin", label: "Products" }]}
      description="Add many new draft products at once from a spreadsheet. Nothing is published, and nothing is saved until you confirm."
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <Panel id="template" title="1. Get the template">
            <div className="space-y-3 border-t px-5 py-4">
              <p className="max-w-[72ch] text-sm text-muted-foreground">
                One row per SKU. Rows with the same product_slug make one product; its name and other product columns are read from its first row. Prices in Taka (850 or 850.50), measurements in
                centimetres.
              </p>
              <div className="flex flex-wrap gap-2">
                {/* File downloads from a route handler, not pages (the rule mistakes them for the shop's /[lang] pages). */}
                <Button asChild variant="outline">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a href="/admin/import/template?format=xlsx">
                    <Download aria-hidden="true" />
                    Download the XLSX template
                  </a>
                </Button>
                <Button asChild variant="outline">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a href="/admin/import/template?format=csv">
                    <Download aria-hidden="true" />
                    Download the CSV template
                  </a>
                </Button>
              </div>
            </div>
          </Panel>
          <Panel id="check" title="2. Check and import a file">
            <div className="border-t px-5 py-4">
              <ImportWizard />
            </div>
          </Panel>
        </div>
        <div className="space-y-5">
          <Panel id="rules" title="What an import does">
            <ul className="list-disc space-y-1.5 border-t py-4 pr-5 pl-9 text-sm text-muted-foreground">
              <li>Creates new draft products and their SKUs, with zero stock.</li>
              <li>Never changes an existing product, receives stock, publishes or confirms a fabric statement.</li>
              <li>All or nothing: one problem in the file and nothing is created.</li>
            </ul>
          </Panel>
          <Panel id="recent" title="Recent imports">
            {recent.length === 0 ? (
              <p className="border-t px-5 py-4 text-sm text-muted-foreground">No imports yet.</p>
            ) : (
              <ul className="divide-y border-t text-sm">
                {recent.map((r) => (
                  <li key={r.id} className="px-5 py-2.5">
                    <p className="font-medium tabular-nums">
                      {r.productsCreated} product{r.productsCreated === 1 ? "" : "s"}, {r.variantsCreated} SKU{r.variantsCreated === 1 ? "" : "s"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatTime(r.createdAt)} · {r.format.toUpperCase()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
