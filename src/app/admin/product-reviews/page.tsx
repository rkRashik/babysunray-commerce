import { Eye, Search } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { getDb } from "@/db/client";
import { roleHasPermission } from "@/modules/auth/permissions";
import { readinessFlags } from "@/modules/catalogue/preparation";
import { publicationRuleFor } from "@/modules/catalogue/publication";
import { type PreparationItem, READINESS_ITEMS } from "@/modules/catalogue/readiness";
import { reviewStates } from "@/modules/catalogue/review";
import { listProducts } from "@/modules/catalogue/service";
import { DomainError } from "@/modules/domain-error";
import { AdminShell, formatTime, productTitle } from "../_components/shell";
import { requireAdmin } from "../_lib/session";
import { SECTIONS, sectionHref } from "../products/_lib/workspace";

export const metadata = { title: "Product reviews · Admin" };

// The internal review queue: every draft product, what it still lacks and whether its current content has been reviewed.
// Reviewing happens on the product's Review and publish page, after looking at it; the customer preview shows how it would
// appear. Reviewing, editing and publishing stay three things: a review publishes nothing, and this page publishes nothing.

const PAGE = 50;
const SHORT: Record<PreparationItem, string> = {
  name: "Names",
  description: "Descriptions",
  variant: "Active SKU",
  measurements: "Measurements",
  fabric: "Fabric",
  care: "Care",
  sizes: "Sizes",
  category: "Category",
  photo: "Photo",
  alt: "Photo descriptions",
};
/** The product workspace section that fixes a checklist item. */
const sectionOf = (id: PreparationItem) => SECTIONS.find((s) => s.items.includes(id))?.key ?? "overview";

export default async function ProductReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const principal = await requireAdmin("catalog:read");
  const canReview = roleHasPermission(principal.role, "catalog:review");
  const canPreview = roleHasPermission(principal.role, "storefront:preview");
  const { after, afterId, q } = await searchParams;
  const term = typeof q === "string" && q.trim() !== "" ? q.trim().slice(0, 100) : undefined;
  const db = getDb();
  const cursor = typeof after === "string" && typeof afterId === "string" && /^[0-9T:.\-Z]{20,40}$/.test(after) && /^[0-9a-f-]{36}$/.test(afterId) ? { createdAt: after, id: afterId } : undefined;
  const page = await listProducts(db, { limit: PAGE, status: "draft", after: cursor, q: term }).catch((error: unknown) => {
    // A search term the catalogue search refuses (control characters): no results instead of an error page.
    if (error instanceof DomainError && error.code === "INVALID_INPUT") return { items: [], hasMore: false };
    throw error;
  });
  const ids = page.items.map((p) => p.id);
  const [flags, states, rule] = await Promise.all([readinessFlags(db, ids), reviewStates(db, ids), publicationRuleFor(db)]);
  // Needed to publish: the founder-approved items and those of the publication requirements in force (as on the product page).
  const required = (i: { id: string; basis: string }) => i.basis === "approved" || Boolean((rule?.items as readonly string[] | undefined)?.includes(i.id));
  const rows = page.items.map((p) => {
    const state = states.get(p.id);
    const review = !state?.reviewedAt ? ("none" as const) : state.current ? ("current" as const) : ("outdated" as const);
    const missing = READINESS_ITEMS.filter((i) => flags.get(p.id)?.[i.id] === false);
    return { p, ...productTitle(p), state, review, needed: missing.filter(required), optional: missing.filter((i) => !required(i)) };
  });
  const tally = { none: rows.filter((r) => r.review === "none").length, outdated: rows.filter((r) => r.review === "outdated").length, current: rows.filter((r) => r.review === "current").length };
  const last = page.items.at(-1);

  return (
    <AdminShell
      title="Product reviews"
      current="reviews"
      design="new"
      description={`Your own check of each draft's content before it is published. Any later change to its text, claims, sizes, photos, SKUs or prices makes a review outdated.${canReview ? "" : " Reviews are recorded by the Owner or a Store Manager."}`}
    >
      <section aria-label="Review queue" className="min-w-0 rounded-xl border bg-card shadow-panel">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b px-4 py-4 sm:px-5">
          <form method="get" action="/admin/product-reviews" role="search" className="flex min-w-0 flex-1 basis-72 items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="review-q">Search by name, web address or SKU</Label>
              <div className="relative">
                <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="review-q" type="search" name="q" maxLength={100} defaultValue={term ?? ""} className="pl-9" />
              </div>
            </div>
            <Button type="submit" variant="outline">
              Search
            </Button>
          </form>
          {rows.length ? (
            <p className="text-sm text-muted-foreground tabular-nums" role="status">
              {tally.none} not reviewed · {tally.outdated} outdated · {tally.current} current{page.hasMore ? " (this page)" : ""}
            </p>
          ) : null}
        </div>
        {rows.length === 0 ? (
          <p role="status" className="px-5 py-12 text-center text-sm text-muted-foreground">
            {term ? "No draft product matches." : "No draft products. Every product is published or archived."}
          </p>
        ) : (
          <ul className="divide-y" data-testid="review-queue">
            {rows.map(({ p, title, lang, state, review, needed, optional }) => (
              <li key={p.id} className="grid gap-x-5 gap-y-2 px-5 py-3.5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_auto] md:items-center" data-testid={`review-row-${p.slug}`}>
                <div className="min-w-0">
                  <Link href={`/admin/products/${p.id}`} lang={lang} className="font-medium text-foreground underline-offset-4 hover:underline">
                    {title}
                  </Link>
                  <p className="mt-1">
                    <Badge tone={review === "current" ? "success" : review === "outdated" ? "warning" : "neutral"} data-testid={`review-status-${p.slug}`}>
                      {review === "none" ? "Not reviewed" : review === "current" ? `Current (${formatTime(state!.reviewedAt!)})` : "Outdated: changed since review"}
                    </Badge>
                  </p>
                </div>
                <div className="min-w-0 text-sm">
                  {needed.length + optional.length === 0 ? (
                    <span className="text-muted-foreground">Nothing missing from the checklist</span>
                  ) : (
                    <div className="space-y-1">
                      {(
                        [
                          ["Needed to publish", needed, "bg-warning-soft font-semibold text-[#5c3a14]"],
                          ["Optional", optional, "bg-secondary text-muted-foreground"],
                        ] as const
                      )
                        .filter(([, list]) => list.length)
                        .map(([heading, list, tone]) => (
                          <div key={heading} className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs text-muted-foreground">{heading}:</span>
                            <ul className="contents" aria-label={`${heading} for ${title}`}>
                              {list.map((i) => (
                                <li key={i.id}>
                                  <Link href={sectionHref(p.id, sectionOf(i.id))} className={`inline-flex min-h-11 items-center rounded-md px-2 text-xs lg:min-h-7 no-underline hover:underline ${tone}`}>
                                    {SHORT[i.id]}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 md:justify-end">
                  {canPreview ? (
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/admin/storefront-preview/en/products/${p.slug}`}>
                        <Eye aria-hidden="true" />
                        Customer preview
                      </Link>
                    </Button>
                  ) : null}
                  <Button asChild variant={review === "current" ? "outline" : "default"} size="sm">
                    <Link href={sectionHref(p.id, "publish")}>
                      {review === "current" ? "Open review" : "Review"}
                      <span className="sr-only"> {title}</span>
                    </Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {page.hasMore && last ? (
          <nav aria-label="Pages" className="border-t px-5 py-3">
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/product-reviews?after=${encodeURIComponent(last.key.createdAt)}&afterId=${last.id}${term ? `&q=${encodeURIComponent(term)}` : ""}`}>Next {PAGE}</Link>
            </Button>
          </nav>
        ) : null}
      </section>
    </AdminShell>
  );
}
