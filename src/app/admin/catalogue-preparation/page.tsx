import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { getDb } from "@/db/client";
import { cn } from "@/lib/utils";
import { preparationOverview } from "@/modules/catalogue/preparation";
import { publicationRuleFor } from "@/modules/catalogue/publication";
import { READINESS_ITEMS } from "@/modules/catalogue/readiness";
import { readinessGroups } from "../_components/content";
import { AdminShell } from "../_components/shell";
import { Panel, plural, RowLink } from "../_components/work-panel";
import { requireAdmin } from "../_lib/session";

export const metadata = { title: "Catalogue checklist · Admin" };

// How many draft products still need each piece of content, from the database now, grouped the way the product page groups
// its checklist (what publishing needs under the rule in force, then optional improvements). Each missing piece is one row
// that opens exactly those drafts; what every draft already has is one line, not a list of ticks.
export default async function PreparationPage() {
  const principal = await requireAdmin("catalog:read");
  const db = getDb();
  const [{ drafts, unmet }, rule] = await Promise.all([preparationOverview(db, principal), publicationRuleFor(db)]);
  const groups = readinessGroups([...READINESS_ITEMS], rule).filter((g) => g.items.length);

  return (
    // Titled as the menu names it, so the page is found where the link said it would be.
    <AdminShell
      title="Catalogue checklist"
      current="preparation"
      design="new"
      description="What your draft products still need, counted across every draft. Products are published one by one from their own page, after a review."
    >
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-panel sm:max-w-xl">
        <div className="bg-card px-5 py-4">
          <dt className="text-xs text-muted-foreground">Draft products</dt>
          <dd className="text-[1.75rem] leading-tight font-semibold tabular-nums">{drafts}</dd>
        </div>
        <div className="bg-card px-5 py-4">
          <dt className="text-xs text-muted-foreground">Publication requirements</dt>
          <dd className="mt-1">
            {rule ? (
              <Badge tone="success">In force</Badge>
            ) : (
              <Link href="/admin/settings/publication" className="text-sm font-medium text-ring underline underline-offset-4">
                Not chosen yet
              </Link>
            )}
          </dd>
        </div>
      </dl>

      {drafts === 0 ? (
        <p role="status" className="rounded-xl border bg-card px-5 py-6 text-sm text-muted-foreground shadow-panel">
          No draft products. A new product starts as a draft, and what it still needs is counted here.
        </p>
      ) : null}
      <div className={cn("grid grid-cols-1 items-start gap-5 lg:grid-cols-2", drafts === 0 && "hidden")}>
        {groups.map((g) => {
          const open = g.items.filter((i) => unmet[i.id] > 0);
          const complete = g.items.filter((i) => unmet[i.id] === 0);
          return (
            <Panel key={g.key} id={`group-${g.key}`} title={g.title}>
              <p className="-mt-1 px-5 pb-3 text-xs text-muted-foreground">{g.note}</p>
              {open.length ? (
                <ul className="divide-y border-t" data-testid={`preparation-${g.key}`}>
                  {open.map((i) => (
                    <li key={i.id} data-testid={`preparation-${i.id}`}>
                      <RowLink href={`/admin?status=draft&missing=${i.id}`} aria-label={`${unmet[i.id]} ${plural(unmet[i.id], "draft")} without: ${i.label}`}>
                        <span className={cn("min-w-9 text-right text-lg leading-none font-semibold tabular-nums", g.key === "required" && "text-warning")}>{unmet[i.id]}</span>
                        <span className="min-w-0 flex-1 text-sm leading-snug">
                          <span className="font-medium">{i.label}</span>
                          <span className="block text-xs text-muted-foreground">{plural(unmet[i.id], "draft")} without it</span>
                        </span>
                      </RowLink>
                    </li>
                  ))}
                </ul>
              ) : null}
              {complete.length ? (
                <p className="flex items-start gap-2 border-t px-5 py-3 text-sm text-muted-foreground" data-testid={`preparation-${g.key}-complete`}>
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
                  <span>
                    {open.length ? "Every draft has: " : "Every draft has all of these: "}
                    {complete.map((i) => i.label).join(", ")}
                  </span>
                </p>
              ) : null}
            </Panel>
          );
        })}
      </div>
    </AdminShell>
  );
}
