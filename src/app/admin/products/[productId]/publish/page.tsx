import { randomUUID } from "node:crypto";
import { Check, ChevronDown, CircleDashed } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db/client";
import { roleHasPermission } from "@/modules/auth/permissions";
import { userNames } from "@/modules/auth/staff";
import { publicationHistory } from "@/modules/catalogue/publication";
import type { ReadinessItem } from "@/modules/catalogue/readiness";
import { reviewHistory } from "@/modules/catalogue/review";
import { publishProductAction, reviewProductAction, withdrawProductAction } from "../../../actions";
import { ActionForm } from "../../../_components/action-form";
import { formatTime, noticeFor } from "../../../_components/shell";
import { requireAdmin } from "../../../_lib/session";
import { bdt } from "../../../orders/_components/labels";
import { ProductWorkspace, SectionHeading, Surface, SurfaceHead } from "../../_components/product-workspace";
import { isRequired, levelOf, loadProduct, SECTIONS, sectionHref, stockTotals } from "../../_lib/workspace";

export const metadata = { title: "Review and publish · Product · Admin" };

type Props = { params: Promise<{ productId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const History = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <details className="text-sm">
    <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-muted-foreground hover:text-foreground lg:min-h-8">{label}</summary>
    <ul className="mt-1 space-y-1 border-l-2 pl-3">{children}</ul>
  </details>
);

/** Reviewing and publishing are two separate acts: each says where it stands and holds its own control. */
function Step({ title, done, children }: { title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid grid-cols-[1.125rem_minmax(0,1fr)] gap-x-3 border-t px-5 py-4">
      {done ? <Check aria-hidden="true" className="mt-0.5 size-4.5 text-success" strokeWidth={2.25} /> : <CircleDashed aria-hidden="true" className="mt-0.5 size-4.5 text-muted-foreground" />}
      <div className="min-w-0 space-y-1 text-sm text-muted-foreground">
        <h3 className="text-[0.9375rem] font-semibold text-foreground">
          {title}
          <span className="sr-only">{done ? " (done)" : " (not done)"}</span>
        </h3>
        {children}
      </div>
    </section>
  );
}

function Item({ item, href, note }: { item: ReadinessItem; href: string | null; note?: string }) {
  return (
    <li data-testid={`readiness-${item.id}`} data-met="false" className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-2.5 px-5 py-2.5 text-sm">
      <CircleDashed aria-hidden="true" className="mt-0.5 size-4 text-muted-foreground" />
      <span className="min-w-0">
        <span className={note ? "" : "font-medium"}>{item.label}</span>
        <span className="sr-only"> (not done)</span>
        <span className="block text-[0.8125rem] text-muted-foreground">
          {note ? `${note} ` : ""}
          {item.detail}
        </span>
      </span>
      {href ? (
        <Link href={href} className="-my-2 inline-flex min-h-11 items-center px-1 font-medium text-ring lg:my-0 lg:min-h-6">
          Fix<span className="sr-only">: {item.label}</span>
        </Link>
      ) : null}
    </li>
  );
}

// Review and publish: where it stands, what is still needed (once, each with where to fix it), and the content itself. The
// review is of the content exactly as it is now; publishing follows the rule in force. Publishing and withdrawing ask first.
export default async function PublishPage({ params, searchParams }: Props) {
  const principal = await requireAdmin("catalog:read", "stock:read");
  const { productId } = await params;
  const w = await loadProduct(productId);
  const { product, review, rule, publication } = w;
  const db = getDb();
  const [history, published, { done }] = await Promise.all([reviewHistory(db, product.id), publicationHistory(db, product.id), searchParams]);
  const reviewers = await userNames(db, history.map((h) => h.reviewedByUserId));
  const canWrite = roleHasPermission(principal.role, "catalog:write");
  const canReview = roleHasPermission(principal.role, "catalog:review");
  const canPublish = roleHasPermission(principal.role, "catalog:publish");
  const draft = product.status === "draft";
  const met = w.readiness.filter((i) => i.met);
  // Each item once: needed, or not required.
  const required = w.readiness.filter((i) => !i.met && isRequired(i, rule));
  const optional = w.readiness.filter((i) => !i.met && !isRequired(i, rule));
  const fixHref = (item: string) => {
    const section = SECTIONS.find((x) => x.items.includes(item));
    return section ? sectionHref(product.id, section.key) : null;
  };
  const active = product.variants.filter((v) => v.status === "active");
  const blocked = draft && publication.blockers.length > 0;
  const reviewable = draft && !review?.current && review && canReview;
  const totals = stockTotals(w);
  const itemBlockers = publication.blockers.filter((b) => b.startsWith("item:")).length;
  const needs = [itemBlockers ? `${itemBlockers} missing ${itemBlockers === 1 ? "item" : "items"}` : null, publication.blockers.includes("review_not_current") ? "a current review" : null].filter(Boolean);
  const texts: [string, string | null, string | null][] = [
    ["Name", product.nameEn, product.nameBn],
    ["Description", product.descriptionEn, product.descriptionBn],
    ["Fabric", product.fabricEn, product.fabricBn],
    ["Care", product.careEn, product.careBn],
    ["Size guidance", product.sizeGuidanceEn, product.sizeGuidanceBn],
  ];

  return (
    <ProductWorkspace w={w} section="publish" principal={principal} notice={noticeFor(done)}>
      <SectionHeading title="Review and publish" />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Surface aria-label="Publishing">
            <p className="px-5 pt-4 pb-3 font-semibold" data-testid="publication-state">
              {product.status === "published" ? "Published: customers who can open the shop see this product. Withdraw it to change it." : product.status === "archived" ? "Archived: never shown to customers." : "Draft: not shown to customers."}
            </p>
            <Step title="Review" done={Boolean(review?.current)}>
              <p data-testid="review-state">
                {!review?.reviewedAt
                  ? "Not reviewed yet."
                  : review.current
                    ? `Reviewed on ${formatTime(review.reviewedAt)}; the content has not changed since.`
                    : `Outdated: reviewed on ${formatTime(review.reviewedAt)}, and the content (text, claims, sizes, photos, SKUs or prices) has changed since.`}
              </p>
              {draft && !review?.current ? <p>{canReview ? "Records that you checked the content as it is now. It publishes nothing." : "The Owner or a Store Manager reviews it."}</p> : null}
              {reviewable ? (
                <ActionForm
                  action={reviewProductAction}
                  idempotencyKey={randomUUID()}
                  hidden={{ productId: product.id, contentSha256: review.contentSha256 }}
                  submitLabel="Mark the current content as reviewed"
                  variant={required.length ? "secondary" : "primary"}
                  className="pt-2"
                />
              ) : null}
            </Step>
            {product.status === "archived" ? null : (
              <Step title="Publish" done={product.status === "published"}>
                {blocked ? (
                  <p data-testid="publication-blockers" className="text-warning">
                    <span className="font-semibold">Not yet.</span>{" "}
                    {publication.blockers.includes("no_approved_rule") ? "Publishing is off until you approve your publication requirements. " : ""}
                    {needs.length ? `Needs ${needs.join(" and ")}.` : ""}
                  </p>
                ) : draft ? (
                  canPublish ? (
                    <p>Ready. Customers who can open the shop see it at once.</p>
                  ) : (
                    <p className="font-medium text-foreground" data-testid="publish-needs-owner">
                      Ready to publish. Publishing is for the Owner: ask them to publish it.
                    </p>
                  )
                ) : null}
                {rule ? <p data-testid="publication-rule">{rule.id === "i6-proposed-acceptance" ? "Test shop: a trial set of requirements applies, not your approved set." : "Your approved publication requirements apply."}</p> : null}
                {draft && !blocked && canPublish ? (
                  <ActionForm
                    action={publishProductAction}
                    idempotencyKey={randomUUID()}
                    hidden={{ productId: product.id, contentSha256: publication.contentSha256 }}
                    submitLabel="Publish to the shop"
                    confirm="Publish this product exactly as it is now? Customers who can open the shop will see it at once."
                    className="pt-2"
                  />
                ) : null}
                {product.status === "published" ? (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button asChild variant="outline">
                      <Link href={`/en/products/${product.slug}`}>Open in the shop</Link>
                    </Button>
                    {canPublish ? (
                      <ActionForm
                        action={withdrawProductAction}
                        idempotencyKey={randomUUID()}
                        hidden={{ productId: product.id, version: String(product.version) }}
                        submitLabel="Withdraw from the shop"
                        variant="secondary"
                        confirm="Withdraw this product? It leaves the shop at once and becomes an editable draft. Orders and stock are not changed."
                      />
                    ) : null}
                  </div>
                ) : null}
              </Step>
            )}
          </Surface>

          <div className="space-y-5" data-testid="readiness">
            {required.length ? (
              <Surface aria-labelledby="needed">
                <SurfaceHead id="needed" title={`Still needed (${required.length})`} />
                <ul className="divide-y border-t">
                  {required.map((i) => (
                    <Item key={i.id} item={i} href={draft && canWrite ? fixHref(i.id) : null} />
                  ))}
                </ul>
              </Surface>
            ) : null}
            <details className="group rounded-xl border bg-card">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                {required.length ? null : <Check aria-hidden="true" className="size-4 text-success" strokeWidth={2.25} />}
                {required.length ? `${met.length} done` : "Every requirement is met"}
                {optional.length ? `, ${optional.length} not required` : ""}
                <ChevronDown aria-hidden="true" className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <ul className="divide-y border-t">
                {optional.map((i) => (
                  <Item key={i.id} item={i} href={draft && canWrite ? fixHref(i.id) : null} note={i.basis === "pending" ? "Proposed, not required." : "Optional."} />
                ))}
                {met.map((i) => (
                  <li key={i.id} data-testid={`readiness-${i.id}`} data-met="true" className="flex gap-2.5 px-5 py-2.5 text-sm text-muted-foreground">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={2.25} />
                    {i.label}
                    <span className="sr-only"> (done)</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </div>

        <div className="min-w-0 space-y-5">
          <Surface aria-labelledby="sees">
            <SurfaceHead id="sees" title="Content" />
            <div className="px-5 pb-4">
              {product.media.length ? (
                <ul className="flex flex-wrap gap-2" aria-label="Photos">
                  {product.media.map((m, i) => (
                    <li key={m.id}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/admin/media/${m.id}?w=320`} alt={m.altEn ?? `Photo ${i + 1} (no English description yet)`} className="aspect-[4/5] w-16 rounded-md border bg-muted object-cover" />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No photos</p>
              )}
            </div>
            {active.length ? (
              <table className="w-full border-t text-sm">
                <caption className="sr-only">Active sizes with price and stock</caption>
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    {["Size", "Price", "On hand", "Available"].map((h, i) => (
                      <th key={h} scope="col" className={`px-2 py-2 font-medium first:pl-5 last:pr-5 ${i > 0 ? "text-right" : "text-left"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {active.map((v) => (
                    <tr key={v.id} className="border-t">
                      <td className="py-2 pr-2 pl-5 break-words">
                        <span className="font-medium">{v.size ?? "No size"}</span>
                        <span className="block text-xs text-muted-foreground">
                          {v.colour ?? "No colour"}
                          {w.neverStocked.has(v.id) ? ", never stocked" : ""}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">{bdt(v.pricePaisa)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{levelOf(w, v.id).onHand}</td>
                      <td className="py-2 pr-5 pl-2 text-right tabular-nums">{levelOf(w, v.id).available}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t font-semibold">
                    <th scope="row" colSpan={2} className="py-2 pr-2 pl-5 text-left">
                      Active sizes
                    </th>
                    <td className="px-2 py-2 text-right tabular-nums" data-testid="review-total">
                      {totals.activeOnHand}
                    </td>
                    <td className="py-2 pr-5 pl-2 text-right tabular-nums">{totals.available}</td>
                  </tr>
                </tfoot>
              </table>
            ) : (
              <p className="border-t px-5 py-4 text-sm text-muted-foreground">No active size{totals.onHand ? `; ${totals.onHand} on hand in deactivated sizes` : ""}</p>
            )}
            <details className="group border-t px-5 py-2">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground lg:min-h-8 [&::-webkit-details-marker]:hidden">
                <ChevronDown aria-hidden="true" className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
                Read the text, English and Bangla
              </summary>
              <dl className="divide-y pb-2" data-testid="product-text">
                {texts.map(([k, en, bn]) => (
                  <div key={k} className="space-y-1 py-3 text-sm">
                    <dt className="text-[0.8125rem] text-muted-foreground">{k}</dt>
                    <dd className="whitespace-pre-line break-words">{en ?? <span className="text-muted-foreground">No English text</span>}</dd>
                    <dd lang={bn ? "bn" : undefined} className="whitespace-pre-line break-words">
                      {bn ?? <span className="text-muted-foreground">No Bangla text</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          </Surface>
          {history.length || published.length ? (
            <Surface aria-label="History" className="px-5 py-2.5">
              {history.length ? (
                <History label={`Review history (${history.length})`}>
                  {history.map((h) => (
                    <li key={h.id}>
                      {formatTime(h.createdAt)} by {reviewers.get(h.reviewedByUserId) ?? "an Admin user"}
                      <span className="text-muted-foreground">{(h.openItems as string[]).length ? `, open then: ${(h.openItems as string[]).join(", ")}` : ", nothing open"}</span>
                    </li>
                  ))}
                </History>
              ) : null}
              {published.length ? (
                <History label={`Publication history (${published.length})`}>
                  {published.map((e) => (
                    <li key={e.id}>
                      {formatTime(e.createdAt)}: {e.event}
                      {e.ruleId ? ` under ${e.ruleId === "i6-proposed-acceptance" ? "the proposed rule (acceptance)" : e.ruleId}` : ""}
                    </li>
                  ))}
                </History>
              ) : null}
            </Surface>
          ) : null}
        </div>
      </div>
    </ProductWorkspace>
  );
}
