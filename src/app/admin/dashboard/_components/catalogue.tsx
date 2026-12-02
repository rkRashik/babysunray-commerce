import { ImageOff } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import type { DraftRow, PreparationOverview } from "@/modules/catalogue/preparation";
import { type PreparationItem, READINESS_ITEMS } from "@/modules/catalogue/readiness";
import { Panel, plural, RowLink } from "../../_components/work-panel";
import { placed } from "./work";

const LABEL = Object.fromEntries(READINESS_ITEMS.map((i) => [i.id, i.label])) as Record<PreparationItem, string>;

/** The drafts worked on last, each with the first thing it still needs: one press continues it. */
export function Drafts({ drafts, now, className }: { drafts: DraftRow[]; now: Date; className?: string }) {
  return (
    <Panel id="drafts" title="Continue a draft" link={drafts.length ? { href: "/admin?status=draft", label: "All drafts" } : undefined} className={className}>
      {drafts.length === 0 ? (
        <p className="border-t px-5 py-5 text-sm text-muted-foreground">
          No drafts.{" "}
          <Link href="/admin/products/new" className="font-semibold text-foreground underline">
            Add a product
          </Link>
        </p>
      ) : (
        <ul className="divide-y border-t">
          {drafts.map((p) => (
            <li key={p.id}>
              <RowLink href={`/admin/products/${p.id}`}>
                <span className="size-11 shrink-0 overflow-hidden rounded-lg border bg-muted">
                  {p.mediaId ? (
                    // Private photos come from the signed-in media route; Next.js image optimisation would fetch them without the session.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/admin/media/${p.mediaId}?w=320`} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center text-muted-foreground">
                      <ImageOff aria-hidden="true" className="size-4.5" />
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium break-words" lang={p.nameEn ? undefined : "bn"}>
                    {p.nameEn ?? p.nameBn ?? "Untitled product"}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {p.missing.length ? `Next: ${LABEL[p.missing[0]]}` : "Ready for review"}, changed {placed(p.updatedAt, now)}
                  </span>
                </span>
                {p.missing.length ? <Badge tone="warning">{p.missing.length} missing</Badge> : <Badge tone="success">Complete</Badge>}
              </RowLink>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** What the drafts need most, as a ranked list: each line opens the drafts that miss it. */
export function Missing({ overview, complete, limit, className }: { overview: PreparationOverview; complete: number | null; limit: number; className?: string }) {
  const rows = READINESS_ITEMS.filter((i) => overview.unmet[i.id] > 0)
    .sort((a, b) => overview.unmet[b.id] - overview.unmet[a.id])
    .slice(0, limit);
  return (
    <Panel id="catalogue" title="Catalogue" link={{ href: "/admin/catalogue-preparation", label: "Checklist" }} className={className}>
      <dl className="flex flex-wrap gap-x-8 gap-y-3 px-5 pb-4" data-testid="catalogue-summary">
        {(
          [
            ["Published", overview.published],
            ["Drafts", overview.drafts],
            ...(complete === null ? [] : [["Drafts complete", complete] as const]),
          ] as const
        ).map(([term, n]) => (
          <div key={term}>
            <dt className="text-xs text-muted-foreground">{term}</dt>
            <dd className="text-xl font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      {rows.length ? (
        <>
          <h3 className="border-t bg-muted/60 px-5 py-1.5 text-xs font-medium text-muted-foreground">Drafts still missing</h3>
          <ul className="divide-y border-t">
            {rows.map((i) => (
              <li key={i.id}>
                <RowLink href={`/admin?status=draft&missing=${i.id}`}>
                  <span className="min-w-0 flex-1 text-sm">
                    {i.label}
                    <span aria-hidden="true" className="mt-1.5 block h-1.5 rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-chart-2" style={{ width: `${(overview.unmet[i.id] / overview.drafts) * 100}%` }} />
                    </span>
                  </span>
                  <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                    {overview.unmet[i.id]} <span className="font-normal text-muted-foreground">of {overview.drafts}</span>
                  </span>
                </RowLink>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="border-t px-5 py-5 text-sm text-muted-foreground">{overview.drafts ? `Nothing missing in ${overview.drafts} ${plural(overview.drafts, "draft")}` : "No drafts waiting"}</p>
      )}
    </Panel>
  );
}
